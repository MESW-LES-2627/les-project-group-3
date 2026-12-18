import asyncio
import logging
import time
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager

from alembic.config import Config
from fastapi import FastAPI
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from alembic import command
from patas_backend.auth.api import router as auth_router
from patas_backend.auth.keys import JwksKeyProvider, RemoteJwksKeyProvider
from patas_backend.auth.verifier import JwtVerifier
from patas_backend.config import Settings
from patas_backend.routers import (
    adoption,
    animals,
    compatibility,
    conversation,
    conversation_log,
    health,
    internal_emails,
    matchmaker_profile,
    matchmaker_swipes,
    notifications,
    reports,
)
from patas_backend.services.adoption_handlers import register_adoption_handlers
from patas_backend.services.email import EmailSender, build_email_sender
from patas_backend.services.email_queue import BackgroundEmailQueue, EmailQueue
from patas_backend.services.events import EventDispatcher
from patas_backend.services.file_store import FileStore, build_file_store
from patas_backend.services.live import (
    AblyPublisher,
    LiveAnnouncer,
    LivePublisher,
    NullPublisher,
    register_live_handlers,
)
from patas_backend.services.notification_emails import (
    NotificationEmailer,
    register_email_handlers,
)
from patas_backend.services.notification_handlers import (
    register_notification_handlers,
)
from patas_backend.services.rate_limit import RateLimiter
from patas_backend.services.timeline_handlers import register_timeline_handlers

logger = logging.getLogger(__name__)


def create_app(
    settings: Settings | None = None,
    key_provider: JwksKeyProvider | None = None,
    publisher: LivePublisher | None = None,
    email_sender: EmailSender | None = None,
    file_store: FileStore | None = None,
    email_queue: EmailQueue | None = None,
    clock: Callable[[], float] | None = None,
) -> FastAPI:
    """Build the app. `key_provider`, `publisher`, `email_sender`, and
    `email_queue` are seams for tests."""
    settings = settings or Settings()
    engine = create_async_engine(settings.database_url)
    live: LivePublisher = publisher or (
        AblyPublisher(settings.ably_api_key)
        if settings.ably_api_key
        else NullPublisher()
    )

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        try:
            logger.info("Running database migrations automatically...")
            alembic_cfg = Config("alembic.ini")
            alembic_cfg.set_main_option("sqlalchemy.url", settings.database_url)
            await asyncio.to_thread(command.upgrade, alembic_cfg, "head")
            logger.info("Database migrations completed successfully.")
        except Exception as e:
            logger.error(f"Failed to run database migrations automatically: {e}")
            raise e

        yield
        # First, so emails still being sent can finish.
        await queue.close()
        await live.close()
        await engine.dispose()

    app = FastAPI(title="Patas", lifespan=lifespan)
    app.state.settings = settings
    app.state.rate_limiter = RateLimiter(clock=clock or time.monotonic)
    app.state.engine = engine
    app.state.session_factory = async_sessionmaker(engine, expire_on_commit=False)
    app.state.email_sender = email_sender or build_email_sender(settings)
    queue: EmailQueue = email_queue or BackgroundEmailQueue(app.state.email_sender)
    app.state.file_store = file_store or build_file_store(settings)
    # The one place that decides who reacts to which domain event. A new feature
    # (chat, notifications) registers its handlers here, not in the adoption code.
    dispatcher = EventDispatcher()
    register_adoption_handlers(dispatcher)
    # After the consistency handlers only to save work: a refused change rolls back
    # its timeline entry and notification anyway.
    register_timeline_handlers(dispatcher)
    register_notification_handlers(dispatcher)
    register_live_handlers(dispatcher, LiveAnnouncer(live, app.state.session_factory))
    register_email_handlers(
        dispatcher,
        NotificationEmailer(queue, app.state.session_factory, settings.site_url),
    )
    app.state.dispatcher = dispatcher
    app.state.verifier = JwtVerifier(
        key_provider or RemoteJwksKeyProvider(settings.jwks_url),
        issuer=settings.jwt_issuer,
        audience=settings.jwt_audience,
    )

    app.include_router(auth_router)
    app.include_router(animals.router)
    app.include_router(adoption.router)
    app.include_router(conversation.router)
    app.include_router(conversation_log.router)
    app.include_router(notifications.router)
    app.include_router(reports.router)
    app.include_router(matchmaker_profile.router)
    app.include_router(matchmaker_swipes.router)
    app.include_router(compatibility.router)
    app.include_router(internal_emails.router)
    app.include_router(health.router)

    return app


app = create_app()
