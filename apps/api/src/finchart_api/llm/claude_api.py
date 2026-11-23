"""News PDF translation through the Claude API (paid; enabled by ANTHROPIC_API_KEY).

A PDF is translated one page per request. Sending the whole document at once let the
model stop after the first page while still reporting a normal finish, and nothing in
the response showed the rest was missing; a request per page makes every page answer
for itself. Page 1 comes first because it carries the headline the later pages need.
"""

import asyncio
import base64
import json
import logging
from typing import TypeVar

import anthropic
from anthropic import transform_schema
from anthropic.types import (
    ContentBlockParam,
    DocumentBlockParam,
    MessageParam,
    TextBlockParam,
)
from pydantic import BaseModel, ValidationError

from finchart_api.domain.article_chat import (
    ArticleChatError,
    ChatAnswer,
    ChatQuestion,
    ChatResult,
)
from finchart_api.domain.articles import (
    ArticleTranslation,
    KeyPoints,
    PageContinuation,
    TranslationResult,
    TranslatorError,
    merge_pages,
)
from finchart_api.pdf import InvalidPdfError, PdfPages

log = logging.getLogger("finchart.translate")

# One page of original plus Korean stays far below this; streaming keeps it safe.
MAX_OUTPUT_TOKENS = 32_000
SUMMARY_MAX_TOKENS = 2_000
# Pages translated at once after page 1: faster than one by one, gentle on rate limits.
PAGE_CONCURRENCY = 4

SYSTEM = """You turn one page of a news article PDF into a bilingual reading copy for a \
Korean investor.

Rules:
- Rebuild the article body on the page in reading order. Join lines broken by the page \
layout and undo hyphenation, but do not reword, shorten or summarise the original.
- Include every paragraph of the article on the page, from the top of the page to the \
bottom, even when it begins or ends mid-sentence. The other pages are translated \
separately, so never stop early.
- Leave out page furniture: running headers and footers, page numbers, navigation, ads, \
subscription prompts, share buttons, related-article lists, image credits, and other \
articles printed beside this one.
- Keep the article's own paragraphs; use kind "heading" for section headings inside it.
- Translate each paragraph into natural, fluent Korean as a financial journalist would \
write it. Keep numbers, units, dates, tickers and percentages exact. For companies and \
people use the common Korean name, adding the original in parentheses the first time \
when it is not obvious.
- If the article is already in Korean, copy it into original and leave translated empty.
- summary: at most three Korean sentences with the points an investor needs."""

SUMMARY_SYSTEM = """You write the key points of a translated news article for a Korean \
investor: at most three Korean sentences, each one point an investor needs."""

Parsed = TypeVar("Parsed", bound=BaseModel)


def _text(text: str) -> TextBlockParam:
    return {"type": "text", "text": text}


def _document(pdf: bytes) -> DocumentBlockParam:
    data = base64.standard_b64encode(pdf).decode()
    return {
        "type": "document",
        "source": {"type": "base64", "media_type": "application/pdf", "data": data},
    }


def _first_page_instruction(pages: int) -> str:
    if pages == 1:
        return "This PDF is the whole article. Return it as JSON in the given schema."
    return (
        f"This is page 1 of {pages} of the article. Return the article's details and the "
        "body text on this page as JSON in the given schema."
    )


def _later_page_instruction(page: int, pages: int, headline: str) -> str:
    return (
        f'This is page {page} of {pages} of the article headlined "{headline}". Return '
        "every paragraph of that article on this page as JSON in the given schema."
    )


def _korean_text(translation: ArticleTranslation) -> str:
    return "\n\n".join(p.translated or p.original for p in translation.paragraphs)


class _StructuredClaude:
    """One streamed request whose answer must match a Pydantic schema."""

    def __init__(
        self, api_key: str, model: str, client: anthropic.AsyncAnthropic | None = None
    ) -> None:
        # The SDK retries rate limits, overloads and 5xx responses itself.
        self._client = client or anthropic.AsyncAnthropic(api_key=api_key, max_retries=3)
        self._model = model

    async def _ask(
        self,
        schema: type[Parsed],
        system: str,
        content: list[ContentBlockParam],
        max_tokens: int,
    ) -> tuple[Parsed, str]:
        messages: list[MessageParam] = [{"role": "user", "content": content}]
        try:
            # Streamed because a long page can take minutes to write out.
            async with self._client.messages.stream(
                model=self._model,
                max_tokens=max_tokens,
                system=system,
                messages=messages,
                output_config={
                    "format": {"type": "json_schema", "schema": transform_schema(schema)}
                },
            ) as stream:
                message = await stream.get_final_message()
        except anthropic.BadRequestError as exc:
            # Malformed, protected or oversized PDFs are rejected up front.
            raise TranslatorError("unreadable") from exc
        except anthropic.APIError as exc:
            raise TranslatorError("failed") from exc

        log.info(
            "%s with %s: %s in, %s out",
            schema.__name__,
            message.model,
            message.usage.input_tokens,
            message.usage.output_tokens,
        )
        if message.stop_reason == "max_tokens":
            raise TranslatorError("too_long")
        if message.stop_reason == "refusal":
            raise TranslatorError("failed")
        text = "".join(block.text for block in message.content if block.type == "text")
        try:
            return schema.model_validate(json.loads(text)), message.model
        except (json.JSONDecodeError, ValidationError) as exc:
            raise TranslatorError("failed") from exc


class ClaudeTranslator(_StructuredClaude):
    async def translate(self, pdf: bytes) -> TranslationResult:
        try:
            pages = PdfPages(pdf)
        except InvalidPdfError as exc:
            raise TranslatorError("unreadable") from exc
        first, model = await self._ask(
            ArticleTranslation,
            SYSTEM,
            [_document(pages.page(0)), _text(_first_page_instruction(pages.count))],
            MAX_OUTPUT_TOKENS,
        )
        if pages.count == 1:
            return TranslationResult(translation=first, model=model)
        rest = await self._later_pages(pages, first.title)
        draft, _ = merge_pages(first, rest)
        merged, numbers = merge_pages(first, rest, await self._summarize(draft))
        return TranslationResult(translation=merged, model=model, pages=numbers)

    async def _later_pages(self, pages: PdfPages, headline: str) -> list[PageContinuation]:
        gate = asyncio.Semaphore(PAGE_CONCURRENCY)

        async def one(index: int) -> PageContinuation:
            async with gate:
                instruction = _later_page_instruction(index + 1, pages.count, headline)
                page, _ = await self._ask(
                    PageContinuation,
                    SYSTEM,
                    [_document(pages.page(index)), _text(instruction)],
                    MAX_OUTPUT_TOKENS,
                )
                return page

        # gather keeps page order; the first failure fails the whole article.
        return list(await asyncio.gather(*(one(i) for i in range(1, pages.count))))

    async def _summarize(self, translation: ArticleTranslation) -> list[str]:
        points, _ = await self._ask(
            KeyPoints, SUMMARY_SYSTEM, [_text(_korean_text(translation))], SUMMARY_MAX_TOKENS
        )
        return points.summary[:3]


CHAT_SYSTEM = """You help a Korean investor check and fix the Korean translation of a news \
article they uploaded as a PDF. The input gives the article as numbered paragraphs \
(index, kind, page, original, translated), problems noted while reading the PDF, the \
conversation so far, the paragraphs the user selected, and the question. PDF pages the \
selected paragraphs start on may be attached so you can read them again.

- Answer in Korean, briefly and plainly.
- When the user asks to fix or retranslate something, return fixes with the paragraph \
index and the full corrected original and translated text. Change only the paragraphs \
the request is about; with paragraphs selected, that means those.
- Correct original only when an attached page shows it was misread; otherwise copy it \
exactly. Never fill in text you cannot read: say which part is illegible instead, and \
suggest uploading a sharper PDF (a text PDF rather than a scan or screenshot) when that \
is the cause.
- When asked about the file's quality, judge from the attached pages and the noted \
problems, and say what you could and could not read.
- Keep numbers, units, dates, tickers and percentages exact."""

CHAT_MAX_TOKENS = 16_000


def _chat_payload(question: ChatQuestion) -> str:
    article = question.article
    return json.dumps(
        {
            "title": article.title,
            "language": article.language,
            "paragraphs": [
                {
                    "index": i,
                    "kind": p.kind,
                    "page": p.page,
                    "original": p.original,
                    "translated": p.translated,
                }
                for i, p in enumerate(article.paragraphs)
            ],
            "reading_issues": article.notes,
            "conversation": [
                {"role": m.role, "text": m.content, "selected": m.paragraphs}
                for m in question.history
            ],
            "selected_paragraphs": list(question.selected),
            "attached_pages": sorted(question.pages),
            "question": question.text,
        },
        ensure_ascii=False,
    )


class ClaudeArticleChat(_StructuredClaude):
    async def answer(self, question: ChatQuestion) -> ChatResult:
        content: list[ContentBlockParam] = []
        for number, page in sorted(question.pages.items()):
            content += [_text(f"PDF page {number}:"), _document(page)]
        content.append(_text(_chat_payload(question)))
        try:
            answer, model = await self._ask(ChatAnswer, CHAT_SYSTEM, content, CHAT_MAX_TOKENS)
        except TranslatorError as exc:
            raise ArticleChatError(exc.code) from exc
        return ChatResult(answer=answer, model=model)
