import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from finchart_api.config import Settings
from finchart_api.domain.article_chat import (
    ArticleChatError,
    ChatAnswer,
    ChatQuestion,
    ParagraphFix,
)
from finchart_api.domain.articles import Article, ArticleParagraph
from finchart_api.llm.claude_api import ClaudeArticleChat
from finchart_api.main import create_app

from .conftest import FakeArticleChat, FakeProvider, FakeTranslator, make_pdf
from .test_articles import _message, _routing_client

PASSWORD = "correct-horse-1"


class App:
    def __init__(self, data_dir: Path, **overrides: Any) -> None:
        options: dict[str, Any] = {
            "default_boards": "",
            "default_article_categories": "",
            **overrides,
        }
        settings = Settings(_env_file=None, data_dir=data_dir, **options)
        self.translator = FakeTranslator()
        self.translator.pages = [1, 2, 2]
        self.chat = FakeArticleChat()
        self.app = create_app(
            settings, provider=FakeProvider(), translator=self.translator, article_chat=self.chat
        )

    def user(self, username: str) -> TestClient:
        client = TestClient(self.app)
        r = client.post("/api/auth/signup", json={"username": username, "password": PASSWORD})
        assert r.status_code == 201, r.text
        return client


def _article(client: TestClient, pages: int = 2) -> str:
    r = client.post("/api/articles", files={"pdf": ("a.pdf", make_pdf(pages), "application/pdf")})
    article_id: str = r.json()["article"]["id"]
    return article_id


@pytest.fixture
def app(tmp_path: Path) -> App:
    return App(tmp_path)


def test_answer_fixes_selected_paragraph_and_reads_its_page(app: App) -> None:
    alice = app.user("alice")
    article = _article(alice)
    app.chat.answer_value = ChatAnswer(
        reply="1번 문단을 다시 번역했습니다.",
        fixes=[ParagraphFix(index=1, original="Outlook", translated="향후 전망")],
    )

    r = alice.post(
        f"/api/articles/{article}/messages", json={"content": "여기 다시 번역해", "paragraphs": [1]}
    )

    assert r.status_code == 200, r.text
    user, answer = r.json()["messages"]
    assert user["role"] == "user" and user["paragraphs"] == [1]
    assert answer["fixes"][0]["before"]["translated"] == "전망"
    paragraphs = r.json()["article"]["paragraphs"]
    assert paragraphs[1]["translated"] == "향후 전망" and paragraphs[1]["page"] == 2
    [question] = app.chat.questions
    assert list(question.pages) == [2] and question.selected == [1]
    assert len(alice.get(f"/api/articles/{article}/messages").json()) == 2
    assert alice.get("/api/article-chat/quota").json()["used"] == 1


def test_history_is_sent_with_the_next_question(app: App) -> None:
    alice = app.user("alice")
    article = _article(alice)
    alice.post(f"/api/articles/{article}/messages", json={"content": "첫 질문"})

    alice.post(f"/api/articles/{article}/messages", json={"content": "두 번째"})

    second = app.chat.questions[1]
    assert [m.content for m in second.history] == ["첫 질문", "확인했습니다."]
    assert second.pages == {}


def test_revert_puts_paragraph_back_once(app: App) -> None:
    alice = app.user("alice")
    article = _article(alice)
    app.chat.answer_value = ChatAnswer(
        reply="고쳤습니다.",
        fixes=[ParagraphFix(index=0, original="The Fed held rates.", translated="X")],
    )
    answer = alice.post(f"/api/articles/{article}/messages", json={"content": "고쳐"}).json()
    message_id = answer["messages"][1]["id"]

    r = alice.post(f"/api/articles/{article}/messages/{message_id}/revert")

    assert r.status_code == 200 and r.json()["messages"][0]["reverted"] is True
    assert r.json()["article"]["paragraphs"][0]["translated"] == "연준이 금리를 동결했다."
    again = alice.post(f"/api/articles/{article}/messages/{message_id}/revert")
    assert again.status_code == 404


def test_fixes_for_unknown_paragraphs_are_ignored(app: App) -> None:
    alice = app.user("alice")
    article = _article(alice)
    app.chat.answer_value = ChatAnswer(
        reply="?", fixes=[ParagraphFix(index=99, original="x", translated="y")]
    )

    r = alice.post(f"/api/articles/{article}/messages", json={"content": "고쳐"})

    assert r.json()["messages"][1]["fixes"] == []


def test_other_users_and_limits(tmp_path: Path) -> None:
    app = App(tmp_path, daily_article_chats_per_user=1)
    alice, bob = app.user("alice"), app.user("bob")
    article = _article(alice)

    assert bob.post(f"/api/articles/{article}/messages", json={"content": "x"}).status_code == 404
    assert bob.get(f"/api/articles/{article}/messages").status_code == 404
    assert alice.post(f"/api/articles/{article}/messages", json={"content": "x"}).status_code == 200
    limited = alice.post(f"/api/articles/{article}/messages", json={"content": "x"})
    assert limited.status_code == 429 and limited.json()["detail"] == "daily_quota"


def test_model_failure_saves_nothing(app: App) -> None:
    alice = app.user("alice")
    article = _article(alice)
    app.chat.error = ArticleChatError("failed")

    r = alice.post(f"/api/articles/{article}/messages", json={"content": "x"})

    assert r.status_code == 502
    assert alice.get(f"/api/articles/{article}/messages").json() == []


def test_reading_issues_are_kept_as_notes(app: App) -> None:
    alice = app.user("alice")
    app.translator.translation = app.translator.translation.model_copy(
        update={"reading_issues": ["2쪽: 글씨가 작아 표를 읽기 어려움"]}
    )

    article = _article(alice)

    notes = alice.get(f"/api/articles/{article}").json()["notes"]
    assert notes == ["2쪽: 글씨가 작아 표를 읽기 어려움"]


async def test_claude_chat_sends_pages_and_numbered_paragraphs() -> None:
    reply = ChatAnswer(reply="네", fixes=[ParagraphFix(index=0, original="A", translated="가")])
    client = _routing_client(lambda _call: _message(reply.model_dump_json()))
    chat = ClaudeArticleChat(api_key="k", model="m", client=client)
    article = Article.model_validate(
        {
            "id": "00000000-0000-0000-0000-000000000001",
            "owner_id": "00000000-0000-0000-0000-000000000002",
            "filename": "a.pdf",
            "pdf_path": "x",
            "pdf_sha256": "s",
            "page_count": 1,
            "status": "done",
            "error": None,
            "language": "en",
            "title": "T",
            "title_ko": "티",
            "source": None,
            "published": None,
            "summary": [],
            "paragraphs": [
                ArticleParagraph(kind="paragraph", original="A", translated="에이", page=1)
            ],
            "model": "m",
            "created_at": "2026-11-01T00:00:00+00:00",
        }
    )

    result = await chat.answer(
        ChatQuestion(article=article, history=[], text="고쳐", selected=[0], pages={1: make_pdf()})
    )

    assert result.answer.fixes[0].translated == "가"
    [call] = client.calls
    blocks = call["messages"][0]["content"]
    assert [b["type"] for b in blocks] == ["text", "document", "text"]
    payload = json.loads(blocks[-1]["text"])
    assert payload["paragraphs"][0] == {
        "index": 0,
        "kind": "paragraph",
        "page": 1,
        "original": "A",
        "translated": "에이",
    }
    assert payload["selected_paragraphs"] == [0] and payload["attached_pages"] == [1]
