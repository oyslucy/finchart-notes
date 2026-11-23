from collections.abc import Callable
from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field

from finchart_api.domain.article_chat import AppliedFix, ArticleMessage, Role
from finchart_api.domain.articles import (
    Article,
    ArticleParagraph,
    ArticleStatus,
    FailureCode,
)
from finchart_api.domain.models import Card


class BoardIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)


class BoardOut(BaseModel):
    id: UUID
    title: str
    created_at: datetime


class CardOut(BaseModel):
    id: UUID
    board_id: UUID
    position: int
    title: str
    chart_type: str
    period: str | None
    takeaways: list[str]
    interpretation: str
    caveats: list[str]
    user_note: str | None
    model: str
    created_at: datetime
    pinned: bool
    image_url: str
    thumb_url: str

    @classmethod
    def from_card(cls, card: Card, url: Callable[[str], str]) -> "CardOut":
        return cls(
            **card.model_dump(include=set(cls.model_fields) - {"image_url", "thumb_url", "pinned"}),
            pinned=card.pinned_at is not None,
            image_url=url(card.image_path),
            thumb_url=url(card.thumb_path),
        )


class RecentCardOut(CardOut):
    board_title: str


class CardCreateOut(BaseModel):
    card: CardOut
    duplicate: bool


class MoveIn(BaseModel):
    board_id: UUID


class OrderIn(BaseModel):
    card_ids: list[UUID]


class QuotaOut(BaseModel):
    limit: int
    used: int
    remaining: int
    resets_at: datetime


class ArticleSummaryOut(BaseModel):
    id: UUID
    filename: str
    page_count: int
    status: ArticleStatus
    error: FailureCode | None
    language: str | None
    title: str | None
    title_ko: str | None
    source: str | None
    published: str | None
    summary: list[str]
    created_at: datetime
    pinned: bool
    category_id: UUID | None

    @classmethod
    def from_article(cls, article: Article) -> "ArticleSummaryOut":
        fields = set(cls.model_fields) - {"pinned"}
        return cls.model_validate(
            {**article.model_dump(include=fields), "pinned": article.pinned_at is not None}
        )


class ArticleOut(ArticleSummaryOut):
    paragraphs: list[ArticleParagraph]
    notes: list[str]
    pdf_url: str

    @classmethod
    def from_article(cls, article: Article) -> "ArticleOut":
        summary = ArticleSummaryOut.from_article(article)
        return cls.model_validate(
            {
                **summary.model_dump(),
                "paragraphs": article.paragraphs,
                "notes": article.notes,
                "pdf_url": f"/api/articles/{article.id}/pdf",
            }
        )


class ArticlePatch(BaseModel):
    """Only the fields sent are changed; category_id null means uncategorized."""

    pinned: bool | None = None
    category_id: UUID | None = None


class CategoryIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)


class CategoryOut(BaseModel):
    id: UUID
    title: str
    created_at: datetime


class ArticleSubmitOut(BaseModel):
    article: ArticleOut
    duplicate: bool


class ChatIn(BaseModel):
    content: str = Field(min_length=1, max_length=2000)
    paragraphs: list[int] = Field(default_factory=list, max_length=30)


class ArticleMessageOut(BaseModel):
    id: UUID
    role: Role
    content: str
    paragraphs: list[int]
    fixes: list[AppliedFix]
    reverted: bool
    created_at: datetime

    @classmethod
    def from_message(cls, message: ArticleMessage) -> "ArticleMessageOut":
        return cls.model_validate(message.model_dump(exclude={"article_id"}))


class ChatExchangeOut(BaseModel):
    messages: list[ArticleMessageOut]
    article: ArticleOut
