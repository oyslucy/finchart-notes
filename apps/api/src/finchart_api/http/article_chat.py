from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status

from finchart_api.domain.article_chat import (
    ArticleChat,
    ArticleChatError,
    ArticleNotReadyError,
    ChatData,
    MessageNotFoundError,
    ask_about_article,
    chat_usage,
    revert_fixes,
)
from finchart_api.domain.articles import ArticleNotFoundError
from finchart_api.domain.cards import DailyQuotaExceededError
from finchart_api.http.deps import CurrentAccount, ServicesDep
from finchart_api.http.schemas import (
    ArticleMessageOut,
    ArticleOut,
    ChatExchangeOut,
    ChatIn,
    QuotaOut,
)
from finchart_api.infra.sqlite import sqlite_chat_data

router = APIRouter(tags=["article chat"])


def get_chat(services: ServicesDep) -> ArticleChat:
    if services.article_chat is None:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "translation_disabled")
    return services.article_chat


def get_chat_data(services: ServicesDep, account: CurrentAccount) -> ChatData:
    return sqlite_chat_data(services.db, account.id)


ChatDep = Annotated[ArticleChat, Depends(get_chat)]
ChatDataDep = Annotated[ChatData, Depends(get_chat_data)]


async def _article_out(data: ChatData, article_id: UUID) -> ArticleOut:
    article = await data.articles.articles.get(article_id)
    if article is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "article not found")
    return ArticleOut.from_article(article)


@router.get("/article-chat/quota")
async def get_chat_quota(services: ServicesDep, data: ChatDataDep) -> QuotaOut:
    usage = await chat_usage(data, services.settings.daily_article_chats_per_user)
    return QuotaOut(
        limit=usage.limit, used=usage.used, remaining=usage.remaining, resets_at=usage.resets_at
    )


@router.get("/articles/{article_id}/messages")
async def list_messages(article_id: UUID, data: ChatDataDep) -> list[ArticleMessageOut]:
    await _article_out(data, article_id)
    return [ArticleMessageOut.from_message(m) for m in await data.messages.list_for(article_id)]


@router.post("/articles/{article_id}/messages")
async def ask(
    article_id: UUID,
    body: ChatIn,
    account: CurrentAccount,
    services: ServicesDep,
    chat: ChatDep,
    data: ChatDataDep,
) -> ChatExchangeOut:
    if not services.upload_limiter.allow(str(account.id)):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "too many requests, retry shortly")
    try:
        messages = await ask_about_article(
            data,
            chat,
            article_id,
            body.content,
            body.paragraphs,
            services.settings.daily_article_chats_per_user,
        )
    except ArticleNotFoundError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "article not found") from exc
    except ArticleNotReadyError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, "article_not_ready") from exc
    except DailyQuotaExceededError as exc:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "daily_quota") from exc
    except ArticleChatError as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "chat_failed") from exc
    return ChatExchangeOut(
        messages=[ArticleMessageOut.from_message(m) for m in messages],
        article=await _article_out(data, article_id),
    )


@router.post("/articles/{article_id}/messages/{message_id}/revert")
async def revert(article_id: UUID, message_id: UUID, data: ChatDataDep) -> ChatExchangeOut:
    try:
        message = await revert_fixes(data, article_id, message_id)
    except (ArticleNotFoundError, MessageNotFoundError) as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "message not found") from exc
    except ArticleNotReadyError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, "article_not_ready") from exc
    return ChatExchangeOut(
        messages=[ArticleMessageOut.from_message(message)],
        article=await _article_out(data, article_id),
    )
