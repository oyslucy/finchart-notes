from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Annotated

from fastapi import Depends, HTTPException, Request, status

from finchart_api.config import Settings
from finchart_api.domain.article_chat import ArticleChat
from finchart_api.domain.articles import Translator
from finchart_api.domain.ports import UserData
from finchart_api.http.ratelimit import RateLimiter
from finchart_api.infra.accounts import Account, Accounts
from finchart_api.infra.sqlite import Database, sqlite_user_data
from finchart_api.infra.telegram_store import TelegramStore
from finchart_api.llm.base import VisionProvider

SESSION_COOKIE = "finchart_session"

if TYPE_CHECKING:
    from finchart_api.telegram.bot import TelegramBot


@dataclass
class Services:
    settings: Settings
    db: Database
    accounts: Accounts
    provider: VisionProvider
    upload_limiter: RateLimiter
    login_limiter: RateLimiter
    signup_limiter: RateLimiter
    telegram_store: TelegramStore
    # None when the bot token/username are not configured.
    telegram: "TelegramBot | None" = field(default=None)
    # None when ANTHROPIC_API_KEY is empty: news translation is turned off.
    translator: Translator | None = field(default=None)
    # Same key as the translator; None when translation is turned off.
    article_chat: ArticleChat | None = field(default=None)


def get_services(request: Request) -> Services:
    services: Services = request.app.state.services
    return services


ServicesDep = Annotated[Services, Depends(get_services)]


async def get_current_account(request: Request, services: ServicesDep) -> Account:
    token = request.cookies.get(SESSION_COOKIE)
    account = await services.accounts.account_for_session(token) if token else None
    if account is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "not signed in")
    if not services.settings.is_username_allowed(account.username):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "account not allowed")
    return account


CurrentAccount = Annotated[Account, Depends(get_current_account)]


def get_user_data(services: ServicesDep, account: CurrentAccount) -> UserData:
    return sqlite_user_data(services.db, account.id)


UserDataDep = Annotated[UserData, Depends(get_user_data)]
