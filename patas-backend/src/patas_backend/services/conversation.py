import asyncio
from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from patas_backend.models.adoption import AdoptionApplicationRepository
from patas_backend.models.conversation import (
    ChatFile,
    ConversationSummary,
    ConversationSummaryRepository,
    FilesClosed,
    MessageRepository,
    MessageView,
)
from patas_backend.models.conversation.quick_request import QuickRequestKind
from patas_backend.models.user import User
from patas_backend.services.events import EventDispatcher
from patas_backend.services.file_store import FileStore
from patas_backend.services.locking import lock_animal_and_application


@dataclass(frozen=True)
class FileDownload:
    data: bytes
    content_type: str
    name: str


@dataclass(frozen=True)
class ConversationView:
    """The conversation as one side sees it: the messages, and whether its files
    open now (the request's state decides, so the page never repeats the rule)."""

    messages: list[MessageView]
    files_open: bool


class ConversationService:
    """Conversation use cases (US-21). Each one owns its transaction."""

    def __init__(
        self,
        session_factory: async_sessionmaker[AsyncSession],
        dispatcher: EventDispatcher,
        files: FileStore,
    ) -> None:
        self._session_factory = session_factory
        self._dispatcher = dispatcher
        self._files = files

    async def list_conversations(self, actor: User) -> list[ConversationSummary]:
        """US-43: every conversation the caller is part of, active or ended."""
        async with self._session_factory() as session:
            return await ConversationSummaryRepository(session).list_for(actor.id)

    async def post(
        self, actor: User, application_id: UUID, body: str
    ) -> MessageView | None:
        """One side writes in the conversation.

        None if there is no such request or the caller is neither side: to anyone
        else it does not exist. Raises InvalidTransition if the request is not
        accepted, or InvalidMessage for a blank or too long message.
        """
        async with self._session_factory.begin() as session:
            # The same lock order as every adoption use case (ADR 0017, decision 8):
            # a decline and a message take turns, so no message lands after a decline.
            application = await lock_animal_and_application(session, application_id)
            if application is None or not application.is_participant(actor.id):
                return None
            message = application.post_message(actor.id, body, datetime.now(UTC))
            messages = MessageRepository(session)
            await messages.add(message)
            # Writing does not change the request, so there is nothing to update.
            events = await self._dispatcher.dispatch(application.pull_events(), session)
            view = await messages.get_view(message.id)
        await self._dispatcher.publish(events)
        return view

    async def send_quick_request(
        self, actor: User, application_id: UUID, kind: QuickRequestKind
    ) -> MessageView | None:
        """US-23: the owner sends a one-tap prompt in an accepted conversation.

        None if there is no such request or the caller is neither side. Raises
        ApplicationUnauthorized if the caller is the applicant, or
        InvalidTransition if the request is not accepted.
        """
        async with self._session_factory.begin() as session:
            application = await lock_animal_and_application(session, application_id)
            if application is None or not application.is_participant(actor.id):
                return None
            message = application.send_quick_request(actor.id, kind, datetime.now(UTC))
            messages = MessageRepository(session)
            await messages.add(message)
            events = await self._dispatcher.dispatch(application.pull_events(), session)
            view = await messages.get_view(message.id)
        await self._dispatcher.publish(events)
        return view

    async def share(
        self, actor: User, application_id: UUID, data: bytes, name: str
    ) -> MessageView | None:
        """One side sends a photo or a PDF.

        None if there is no such request or the caller is neither side. Raises
        InvalidFile for a file that cannot be sent, InvalidTransition if the request
        is not accepted, and FilesUnavailable if storage fails; nothing is saved then.
        """
        # Checking and redrawing a photo is CPU work: before the lock, off the loop.
        chat_file = await asyncio.to_thread(ChatFile.from_upload, data, name)
        async with self._session_factory.begin() as session:
            application = await lock_animal_and_application(session, application_id)
            if application is None or not application.is_participant(actor.id):
                return None
            attachment = chat_file.attachment_for(application_id)
            message = application.share_file(actor.id, attachment, datetime.now(UTC))
            # Kept before the commit: if storage fails, the message rolls back too.
            await self._files.put(
                attachment.key, chat_file.data, attachment.content_type
            )
            messages = MessageRepository(session)
            await messages.add(message)
            events = await self._dispatcher.dispatch(application.pull_events(), session)
            view = await messages.get_view(message.id)
        await self._dispatcher.publish(events)
        return view

    async def read(
        self, actor: User, application_id: UUID, after: UUID | None
    ) -> ConversationView | None:
        """The conversation, oldest first; with `after`, only the newer messages.

        None unless the caller is a side of a request that was accepted at some point.
        """
        async with self._session_factory() as session:
            application = await AdoptionApplicationRepository(session).get_by_id(
                application_id
            )
            if (
                application is None
                or not application.is_participant(actor.id)
                or not application.has_conversation
            ):
                return None
            messages = await MessageRepository(session).list_for(application_id, after)
            return ConversationView(
                messages=messages, files_open=application.files_open
            )

    async def open_file(
        self, actor: User, application_id: UUID, message_id: UUID
    ) -> FileDownload | None:
        """A file of the conversation, for one of its two sides.

        None unless the caller is a side of a request with a conversation and the
        message is a file of that same conversation, still in storage. Raises
        FilesClosed when the request ended without an adoption, and
        FilesUnavailable when storage fails.
        """
        async with self._session_factory() as session:
            application = await AdoptionApplicationRepository(session).get_by_id(
                application_id
            )
            if (
                application is None
                or not application.is_participant(actor.id)
                or not application.has_conversation
            ):
                return None
            view = await MessageRepository(session).get_view(message_id)
        if (
            view is None
            or view.application_id != application_id
            or view.file_key is None
            or view.content_type is None
            or view.file_name is None
        ):
            return None
        if not application.files_open:
            raise FilesClosed("the request ended: its files no longer open")
        data = await self._files.get(view.file_key)
        if data is None:
            return None
        return FileDownload(
            data=data, content_type=view.content_type, name=view.file_name
        )
