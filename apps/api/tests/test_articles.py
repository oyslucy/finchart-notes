import base64
import io
import json
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfReader

from finchart_api.config import Settings
from finchart_api.domain.articles import (
    ArticleTranslation,
    PageContinuation,
    Paragraph,
    TranslatorError,
    merge_pages,
)
from finchart_api.infra.sqlite import Database, SqliteArticles
from finchart_api.llm.claude_api import ClaudeTranslator
from finchart_api.main import create_app

from .conftest import FakeProvider, FakeTranslator, make_pdf, make_translation

PASSWORD = "correct-horse-1"


class News:
    def __init__(self, data_dir: Path, translator: FakeTranslator | None = None, **overrides: Any):
        options: dict[str, Any] = {
            "default_boards": "",
            "default_article_categories": "",
            **overrides,
        }
        settings = Settings(_env_file=None, data_dir=data_dir, **options)
        self.translator = translator if translator is not None else FakeTranslator()
        self.app = create_app(settings, provider=FakeProvider(), translator=self.translator)
        self.data_dir = data_dir

    def user(self, username: str) -> TestClient:
        client = TestClient(self.app)
        r = client.post("/api/auth/signup", json={"username": username, "password": PASSWORD})
        assert r.status_code == 201, r.text
        return client


def upload(client: TestClient, data: bytes, name: str = "fed.pdf", mime: str = "application/pdf"):  # type: ignore[no-untyped-def]
    return client.post("/api/articles", files={"pdf": (name, data, mime)})


@pytest.fixture
def news(tmp_path: Path) -> News:
    return News(tmp_path)


def test_upload_translates_in_background(news: News) -> None:
    alice = news.user("alice")

    r = upload(alice, make_pdf(2))

    assert r.status_code == 202
    submitted = r.json()["article"]
    assert submitted["status"] == "pending" and submitted["page_count"] == 2
    # TestClient runs background tasks before returning, so the article is done now
    article = alice.get(f"/api/articles/{submitted['id']}").json()
    assert article["status"] == "done"
    assert article["title_ko"] == "연준, 금리 동결" and article["source"] == "Reuters"
    assert [p["original"] for p in article["paragraphs"]] == ["The Fed held rates.", "Outlook"]
    assert article["paragraphs"][1]["kind"] == "heading"


def test_same_pdf_reuses_translation(news: News) -> None:
    alice = news.user("alice")
    pdf = make_pdf()
    first = upload(alice, pdf).json()["article"]

    again = upload(alice, pdf)

    assert again.status_code == 200 and again.json()["duplicate"] is True
    assert again.json()["article"]["id"] == first["id"]
    assert news.translator.calls == 1


def test_translation_disabled_without_key(tmp_path: Path) -> None:
    settings = Settings(_env_file=None, data_dir=tmp_path, default_boards="")
    app = create_app(settings, provider=FakeProvider())
    alice = TestClient(app)
    alice.post("/api/auth/signup", json={"username": "alice", "password": PASSWORD})

    r = upload(alice, make_pdf())

    assert r.status_code == 503 and r.json()["detail"] == "translation_disabled"


def test_rejects_non_pdf_and_spoofed_pdf(news: News) -> None:
    alice = news.user("alice")
    assert upload(alice, b"hello", mime="text/plain").status_code == 415
    spoofed = upload(alice, b"not really a pdf")
    assert spoofed.status_code == 415 and spoofed.json()["detail"] == "unreadable_pdf"


def test_rejects_too_many_pages(tmp_path: Path) -> None:
    news = News(tmp_path, max_pdf_pages=2)
    r = upload(news.user("alice"), make_pdf(3))
    assert r.status_code == 422 and r.json()["detail"] == "too_many_pages"


def test_daily_translation_quota(tmp_path: Path) -> None:
    news = News(tmp_path, daily_translations_per_user=1)
    alice = news.user("alice")
    assert alice.get("/api/articles/quota").json()["remaining"] == 1
    first = upload(alice, make_pdf(1)).json()["article"]["id"]
    alice.delete(f"/api/articles/{first}")

    blocked = upload(alice, make_pdf(2))

    assert blocked.status_code == 429 and blocked.json()["detail"] == "daily_quota"
    assert alice.get("/api/articles/quota").json()["remaining"] == 0
    # Chart analyses keep their own quota
    assert alice.get("/api/quota").json()["used"] == 0


def test_failure_is_recorded_and_retry_translates(news: News) -> None:
    alice = news.user("alice")
    news.translator.error = TranslatorError("too_long")
    article_id = upload(alice, make_pdf()).json()["article"]["id"]
    failed = alice.get(f"/api/articles/{article_id}").json()
    assert failed["status"] == "failed" and failed["error"] == "too_long"

    news.translator.error = None
    r = alice.post(f"/api/articles/{article_id}/retry")

    assert r.status_code == 202
    assert alice.get(f"/api/articles/{article_id}").json()["status"] == "done"
    assert alice.get("/api/articles/quota").json()["used"] == 2


def test_retry_of_finished_article_does_nothing(news: News) -> None:
    alice = news.user("alice")
    article_id = upload(alice, make_pdf()).json()["article"]["id"]

    alice.post(f"/api/articles/{article_id}/retry")

    assert news.translator.calls == 1


def test_other_users_cannot_read_article_or_pdf(news: News) -> None:
    alice, bob = news.user("alice"), news.user("bob")
    article_id = upload(alice, make_pdf()).json()["article"]["id"]

    assert bob.get(f"/api/articles/{article_id}").status_code == 404
    assert bob.get(f"/api/articles/{article_id}/pdf").status_code == 404
    assert bob.delete(f"/api/articles/{article_id}").status_code == 404
    assert bob.get("/api/articles").json() == []


def test_pdf_is_served_inline(news: News) -> None:
    alice = news.user("alice")
    pdf = make_pdf()
    article = upload(alice, pdf, name="fed minutes.pdf").json()["article"]

    r = alice.get(article["pdf_url"])

    assert r.status_code == 200 and r.content == pdf
    assert r.headers["content-type"] == "application/pdf"
    assert r.headers["content-disposition"].startswith("inline")


def test_delete_removes_pdf_file(news: News) -> None:
    alice = news.user("alice")
    article_id = upload(alice, make_pdf()).json()["article"]["id"]
    assert list(news.data_dir.rglob("*.pdf"))

    assert alice.delete(f"/api/articles/{article_id}").status_code == 204

    assert not list(news.data_dir.rglob("*.pdf"))
    assert alice.get(f"/api/articles/{article_id}").status_code == 404


def test_list_is_newest_first_and_searchable(news: News) -> None:
    alice = news.user("alice")
    upload(alice, make_pdf(1), name="first.pdf")
    news.translator.translation = make_translation("Oil jumps").model_copy(
        update={"title_ko": "유가 급등"}
    )
    upload(alice, make_pdf(2), name="second.pdf")

    listed = alice.get("/api/articles").json()
    found = alice.get("/api/articles", params={"q": "유가"}).json()

    assert [a["filename"] for a in listed] == ["second.pdf", "first.pdf"]
    assert "paragraphs" not in listed[0]
    assert [a["title_ko"] for a in found] == ["유가 급등"]


def test_pinned_articles_come_first(news: News) -> None:
    alice, bob = news.user("alice"), news.user("bob")
    older = upload(alice, make_pdf(1), name="older.pdf").json()["article"]["id"]
    upload(alice, make_pdf(2), name="newer.pdf")

    r = alice.patch(f"/api/articles/{older}", json={"pinned": True})

    assert r.status_code == 200 and r.json()["pinned"] is True
    assert [a["filename"] for a in alice.get("/api/articles").json()] == ["older.pdf", "newer.pdf"]
    assert bob.patch(f"/api/articles/{older}", json={"pinned": True}).status_code == 404

    alice.patch(f"/api/articles/{older}", json={"pinned": False})
    assert [a["filename"] for a in alice.get("/api/articles").json()] == ["newer.pdf", "older.pdf"]


def test_categories_crud_and_owner_scope(news: News) -> None:
    alice, bob = news.user("alice"), news.user("bob")

    macro = alice.post("/api/article-categories", json={"title": "매크로"}).json()
    alice.post("/api/article-categories", json={"title": "반도체"})
    renamed = alice.patch(f"/api/article-categories/{macro['id']}", json={"title": "거시"})

    assert renamed.status_code == 200 and renamed.json()["title"] == "거시"
    titles = [c["title"] for c in alice.get("/api/article-categories").json()]
    assert titles == ["거시", "반도체"]
    assert bob.get("/api/article-categories").json() == []
    assert (
        bob.patch(f"/api/article-categories/{macro['id']}", json={"title": "x"}).status_code == 404
    )
    assert bob.delete(f"/api/article-categories/{macro['id']}").status_code == 404
    assert alice.post("/api/article-categories", json={"title": ""}).status_code == 422


def test_upload_into_category_and_filter(news: News) -> None:
    alice = news.user("alice")
    cat = alice.post("/api/article-categories", json={"title": "매크로"}).json()["id"]

    r = alice.post(
        "/api/articles",
        files={"pdf": ("in.pdf", make_pdf(1), "application/pdf")},
        data={"category_id": cat},
    )
    upload(alice, make_pdf(2), name="out.pdf")

    assert r.status_code == 202 and r.json()["article"]["category_id"] == cat
    listed = alice.get("/api/articles", params={"category_id": cat}).json()
    assert [a["filename"] for a in listed] == ["in.pdf"]
    assert len(alice.get("/api/articles").json()) == 2


def test_upload_rejects_foreign_category(news: News) -> None:
    alice, bob = news.user("alice"), news.user("bob")
    cat = alice.post("/api/article-categories", json={"title": "매크로"}).json()["id"]

    r = bob.post(
        "/api/articles",
        files={"pdf": ("x.pdf", make_pdf(), "application/pdf")},
        data={"category_id": cat},
    )

    assert r.status_code == 404
    assert news.translator.calls == 0


def test_move_article_between_categories(news: News) -> None:
    alice, bob = news.user("alice"), news.user("bob")
    cat = alice.post("/api/article-categories", json={"title": "매크로"}).json()["id"]
    bob_cat = bob.post("/api/article-categories", json={"title": "b"}).json()["id"]
    article = upload(alice, make_pdf()).json()["article"]["id"]

    moved = alice.patch(f"/api/articles/{article}", json={"category_id": cat})
    pinned = alice.patch(f"/api/articles/{article}", json={"pinned": True})

    assert moved.status_code == 200 and moved.json()["category_id"] == cat
    assert pinned.json()["category_id"] == cat and pinned.json()["pinned"] is True
    assert alice.patch(f"/api/articles/{article}", json={"category_id": bob_cat}).status_code == 404
    cleared = alice.patch(f"/api/articles/{article}", json={"category_id": None})
    assert cleared.json()["category_id"] is None


def test_deleting_category_keeps_its_articles(news: News) -> None:
    alice = news.user("alice")
    cat = alice.post("/api/article-categories", json={"title": "매크로"}).json()["id"]
    article = upload(alice, make_pdf()).json()["article"]["id"]
    alice.patch(f"/api/articles/{article}", json={"category_id": cat})

    assert alice.delete(f"/api/article-categories/{cat}").status_code == 204

    kept = alice.get(f"/api/articles/{article}")
    assert kept.status_code == 200 and kept.json()["category_id"] is None


async def test_restart_marks_unfinished_translations_interrupted(tmp_path: Path) -> None:
    news = News(tmp_path)
    alice = news.user("alice")
    me = alice.get("/api/auth/me").json()
    db = Database(tmp_path)
    with db.connect() as conn:
        owner = UUID(conn.execute("select id from users").fetchone()[0])

    await SqliteArticles(db, owner).insert_pending("a.pdf", "x/a.pdf", "abc", 1, None)

    restarted = News(tmp_path)
    alice = TestClient(restarted.app)
    alice.post("/api/auth/login", json={"username": me["username"], "password": PASSWORD})
    [article] = alice.get("/api/articles").json()
    assert article["status"] == "failed" and article["error"] == "interrupted"


# --- the Claude client, with the SDK stubbed out ---


class _Stream:
    def __init__(self, message: Any) -> None:
        self.message = message

    async def __aenter__(self) -> "_Stream":
        return self

    async def __aexit__(self, *_: object) -> None:
        return None

    async def get_final_message(self) -> Any:
        return self.message


def _message(text: str, stop_reason: str = "end_turn") -> Any:
    return SimpleNamespace(
        model="claude-haiku-4-5-20251001",
        stop_reason=stop_reason,
        content=[SimpleNamespace(type="text", text=text)],
        usage=SimpleNamespace(input_tokens=1000, output_tokens=500),
    )


def _client(text: str, stop_reason: str = "end_turn") -> Any:
    return _routing_client(lambda _call: _message(text, stop_reason))


def _routing_client(answer: Any) -> Any:
    """A stub whose reply depends on the request, e.g. which schema it asks for."""
    calls: list[dict[str, Any]] = []

    def stream(**kwargs: Any) -> _Stream:
        calls.append(kwargs)
        return _Stream(answer(kwargs))

    return SimpleNamespace(messages=SimpleNamespace(stream=stream), calls=calls)


def _schema_keys(call: dict[str, Any]) -> set[str]:
    return set(call["output_config"]["format"]["schema"]["properties"])


def _pages_in(call: dict[str, Any]) -> int:
    block = call["messages"][0]["content"][0]
    return len(PdfReader(io.BytesIO(base64.b64decode(block["source"]["data"]))).pages)


async def test_claude_translator_sends_pdf_and_parses_json() -> None:
    client = _client(make_translation().model_dump_json())
    translator = ClaudeTranslator(api_key="k", model="claude-haiku-4-5-20251001", client=client)

    result = await translator.translate(make_pdf())

    assert result.translation.title_ko == "연준, 금리 동결"
    [call] = client.calls
    document = call["messages"][0]["content"][0]
    assert document["type"] == "document"
    assert document["source"]["media_type"] == "application/pdf"
    assert call["output_config"]["format"]["type"] == "json_schema"


async def test_claude_translator_reports_truncation_and_bad_json() -> None:
    truncated = ClaudeTranslator(api_key="k", model="m", client=_client('{"title":', "max_tokens"))
    garbled = ClaudeTranslator(api_key="k", model="m", client=_client(json.dumps({"x": 1})))

    with pytest.raises(TranslatorError) as too_long:
        await truncated.translate(make_pdf())
    with pytest.raises(TranslatorError) as failed:
        await garbled.translate(make_pdf())

    assert too_long.value.code == "too_long"
    assert failed.value.code == "failed"


def _para(original: str, translated: str = "", kind: str = "paragraph") -> Paragraph:
    return Paragraph.model_validate({"kind": kind, "original": original, "translated": translated})


async def test_claude_translator_translates_every_page_and_summarises() -> None:
    first = make_translation().model_copy(
        update={"paragraphs": [_para("The Fed held rates and sig-", "연준은 금리를 동결하고")]}
    )
    page2 = PageContinuation(
        reading_issues=["글씨가 작아 표 숫자가 흐릿함"],
        continues_previous=True,
        paragraphs=[
            _para("naled patience.", "인내를 시사했다."),
            _para("Outlook", "전망", "heading"),
        ],
    )
    page3 = PageContinuation(
        continues_previous=False,
        paragraphs=[_para("Markets rose.", "증시는 올랐다.")],
        reading_issues=[],
    )

    def answer(call: dict[str, Any]) -> Any:
        keys = _schema_keys(call)
        if keys == {"summary"}:
            return _message(json.dumps({"summary": ["전체 요약"]}))
        if "title" in keys:
            return _message(first.model_dump_json())
        page = page2 if "page 2 of 3" in call["messages"][0]["content"][1]["text"] else page3
        return _message(page.model_dump_json())

    client = _routing_client(answer)
    translator = ClaudeTranslator(api_key="k", model="m", client=client)

    result = await translator.translate(make_pdf(3))

    t = result.translation
    assert [p.original for p in t.paragraphs] == [
        "The Fed held rates and signaled patience.",
        "Outlook",
        "Markets rose.",
    ]
    assert t.paragraphs[0].translated == "연준은 금리를 동결하고 인내를 시사했다."
    assert t.summary == ["전체 요약"] and t.title_ko == "연준, 금리 동결"
    assert result.pages == [1, 2, 3]
    assert t.reading_issues == ["2쪽: 글씨가 작아 표 숫자가 흐릿함"]
    page_calls = [c for c in client.calls if _schema_keys(c) != {"summary"}]
    assert len(page_calls) == 3 and all(_pages_in(c) == 1 for c in page_calls)
    assert any(
        'headlined "Fed holds rates"' in c["messages"][0]["content"][1]["text"] for c in page_calls
    )


async def test_claude_translator_fails_when_any_page_fails() -> None:
    def answer(call: dict[str, Any]) -> Any:
        if "title" in _schema_keys(call):
            return _message(make_translation().model_dump_json())
        return _message('{"paragraphs":', "max_tokens")

    translator = ClaudeTranslator(api_key="k", model="m", client=_routing_client(answer))

    with pytest.raises(TranslatorError) as error:
        await translator.translate(make_pdf(2))

    assert error.value.code == "too_long"


async def test_single_page_pdf_makes_one_request() -> None:
    client = _client(make_translation().model_dump_json())
    translator = ClaudeTranslator(api_key="k", model="m", client=client)

    await translator.translate(make_pdf(1))

    assert len(client.calls) == 1


def test_merge_keeps_page_breaks_that_start_new_paragraphs() -> None:
    first = ArticleTranslation.model_validate(
        {**make_translation().model_dump(), "paragraphs": [_para("A.", "가.").model_dump()]}
    )
    rest = [
        PageContinuation(
            continues_previous=False, paragraphs=[_para("B.", "나.")], reading_issues=[]
        )
    ]

    merged, pages = merge_pages(first, rest)

    assert [p.original for p in merged.paragraphs] == ["A.", "B."]
    assert pages == [1, 2]
    assert merged.summary == first.summary


def test_new_accounts_get_default_categories_once(tmp_path: Path) -> None:
    news = News(tmp_path, default_article_categories="거시경제,반도체")
    alice = news.user("alice")

    first = [c["title"] for c in alice.get("/api/article-categories").json()]
    macro = alice.get("/api/article-categories").json()[0]["id"]
    alice.delete(f"/api/article-categories/{macro}")
    News(tmp_path, default_article_categories="거시경제,반도체")  # restart

    assert first == ["거시경제", "반도체"]
    assert [c["title"] for c in alice.get("/api/article-categories").json()] == ["반도체"]


def test_existing_accounts_get_default_categories_at_startup(tmp_path: Path) -> None:
    before = News(tmp_path)
    alice = before.user("alice")
    alice.post("/api/article-categories", json={"title": "반도체"})

    after = News(tmp_path, default_article_categories="거시경제,반도체")
    alice = TestClient(after.app)
    alice.post("/api/auth/login", json={"username": "alice", "password": PASSWORD})

    titles = [c["title"] for c in alice.get("/api/article-categories").json()]
    assert titles == ["반도체", "거시경제"]
