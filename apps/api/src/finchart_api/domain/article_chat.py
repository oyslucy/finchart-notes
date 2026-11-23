"""Talking with the model about one translated article: questions, fixes, re-reads."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Literal, Protocol
from uuid import UUID

from pydantic import BaseModel, Field

from finchart_api.domain.articles import (
    Article,
    ArticleData,
    ArticleNotFoundError,
    ArticleParagraph,
    Paragraph,
)
from finchart_api.domain.cards import DailyQuotaExceededError, DailyUsage, start_of_day
from finchart_api.pdf import InvalidPdfError, PdfPages

# Pages sent along with a question, so a misread passage can be read again.
MAX_PAGES_PER_QUESTION = 3
MAX_SELECTED = 30
MAX_QUESTION_CHARS = 2000
# Earlier messages the model sees; older ones only stay on screen.
HISTORY_LIMIT = 12


class ParagraphFix(BaseModel):
    """One paragraph the model rewrites (part of its reply schema)."""

    index: int = Field(description="Index of the paragraph to replace, as numbered in the input")
    original: str = Field(
        description="The paragraph's original text, corrected only if the PDF page shows it"
        " was misread; otherwise exactly as given"
    )
    translated: str = Field(description="The full corrected Korean translation")


class ChatAnswer(BaseModel):
    """What the model returns for one question."""

    reply: str = Field(description="Short answer to the user, in Korean")
    fixes: list[ParagraphFix] = Field(
        description="Paragraphs to replace; empty when nothing should change"
    )


class AppliedFix(BaseModel):
    index: int
    before: Paragraph
    after: Paragraph


Role = Literal["user", "assistant"]


class ArticleMessage(BaseModel):
    id: UUID
    article_id: UUID
    role: Role
    content: str
    paragraphs: list[int]
    fixes: list[AppliedFix]
    reverted: bool
    created_at: datetime


@dataclass(frozen=True)
class ChatQuestion:
    article: Article
    history: Sequence[ArticleMessage]
    text: str
    selected: Sequence[int]
    pages: dict[int, bytes]


@dataclass(frozen=True)
class ChatResult:
    answer: ChatAnswer
    model: str


class ArticleChat(Protocol):
    async def answer(self, question: ChatQuestion) -> ChatResult: ...


class ArticleChatError(Exception):
    pass


class ArticleNotReadyError(Exception):
    """Only finished translations can be discussed."""


class MessageNotFoundError(LookupError):
    pass


class ArticleMessageRepository(Protocol):
    async def list_for(self, article_id: UUID) -> list[ArticleMessage]: ...
    async def save_exchange(
        self,
        article_id: UUID,
        question: str,
        selected: Sequence[int],
        reply: str,
        fixes: Sequence[AppliedFix],
        paragraphs: Sequence[ArticleParagraph],
    ) -> list[ArticleMessage]: ...
    async def revert(
        self, article_id: UUID, message_id: UUID, paragraphs: Sequence[ArticleParagraph]
    ) -> ArticleMessage | None: ...
    async def chats_since(self, since: datetime) -> int: ...


@dataclass(frozen=True)
class ChatData:
    articles: ArticleData
    messages: ArticleMessageRepository


async def chat_usage(data: ChatData, daily_quota: int) -> DailyUsage:
    start = start_of_day()
    used = await data.messages.chats_since(start)
    return DailyUsage(limit=daily_quota, used=used, resets_at=start + timedelta(days=1))


async def _ready_article(data: ChatData, article_id: UUID) -> Article:
    article = await data.articles.articles.get(article_id)
    if article is None:
        raise ArticleNotFoundError(article_id)
    if article.status != "done":
        raise ArticleNotReadyError(article_id)
    return article


def _selection(article: Article, selected: Sequence[int]) -> list[int]:
    count = len(article.paragraphs)
    return sorted({i for i in selected if 0 <= i < count})[:MAX_SELECTED]


async def _pages_for(data: ChatData, article: Article, selected: Sequence[int]) -> dict[int, bytes]:
    """The PDF pages the selected paragraphs start on, cut out of the stored PDF."""
    numbers = sorted({p for i in selected if (p := article.paragraphs[i].page) is not None})
    numbers = numbers[:MAX_PAGES_PER_QUESTION]
    if not numbers:
        return {}
    pdf = await data.articles.files.read(article.pdf_path)
    if pdf is None:
        return {}
    try:
        pages = PdfPages(pdf)
    except InvalidPdfError:
        return {}
    return {n: pages.page(n - 1) for n in numbers if n <= pages.count}


def apply_fixes(
    paragraphs: Sequence[ArticleParagraph], fixes: Sequence[ParagraphFix]
) -> tuple[list[ArticleParagraph], list[AppliedFix]]:
    """Replaces text of existing paragraphs only; kind and page stay. Fixes for unknown
    indexes, or that change nothing, are dropped."""
    updated = list(paragraphs)
    applied: dict[int, AppliedFix] = {}
    for fix in fixes:
        if not 0 <= fix.index < len(updated) or not fix.original.strip():
            continue
        current = updated[fix.index]
        after = current.model_copy(
            update={"original": fix.original.strip(), "translated": fix.translated.strip()}
        )
        if after == current:
            continue
        before = applied[fix.index].before if fix.index in applied else _plain(current)
        applied[fix.index] = AppliedFix(index=fix.index, before=before, after=_plain(after))
        updated[fix.index] = after
    return updated, sorted(applied.values(), key=lambda f: f.index)


def _plain(p: ArticleParagraph) -> Paragraph:
    return Paragraph(kind=p.kind, original=p.original, translated=p.translated)


async def ask_about_article(
    data: ChatData,
    chat: ArticleChat,
    article_id: UUID,
    text: str,
    selected: Sequence[int],
    daily_quota: int,
) -> list[ArticleMessage]:
    """Sends one question; returns the stored question and answer."""
    article = await _ready_article(data, article_id)
    if (await chat_usage(data, daily_quota)).remaining <= 0:
        raise DailyQuotaExceededError(daily_quota)
    chosen = _selection(article, selected)
    history = (await data.messages.list_for(article_id))[-HISTORY_LIMIT:]
    question = ChatQuestion(
        article=article,
        history=history,
        text=text.strip()[:MAX_QUESTION_CHARS],
        selected=chosen,
        pages=await _pages_for(data, article, chosen),
    )
    result = await chat.answer(question)
    paragraphs, applied = apply_fixes(article.paragraphs, result.answer.fixes)
    return await data.messages.save_exchange(
        article_id, question.text, chosen, result.answer.reply.strip(), applied, paragraphs
    )


async def revert_fixes(data: ChatData, article_id: UUID, message_id: UUID) -> ArticleMessage:
    """Puts back what an answer changed, for each paragraph still as the answer left it."""
    article = await _ready_article(data, article_id)
    message = next(
        (m for m in await data.messages.list_for(article_id) if m.id == message_id), None
    )
    if message is None or not message.fixes or message.reverted:
        raise MessageNotFoundError(message_id)
    paragraphs = list(article.paragraphs)
    for fix in message.fixes:
        current = paragraphs[fix.index] if fix.index < len(paragraphs) else None
        if current is not None and _plain(current) == fix.after:
            paragraphs[fix.index] = current.model_copy(
                update={"original": fix.before.original, "translated": fix.before.translated}
            )
    reverted = await data.messages.revert(article_id, message_id, paragraphs)
    if reverted is None:
        raise MessageNotFoundError(message_id)
    return reverted
