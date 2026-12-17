from dataclasses import replace
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from patas_backend.models.adoption import (
    AdoptionApplication,
    AdoptionApplicationRepository,
    AlreadyRequested,
    HandoverItem,
    MatchmakerProfileRequired,
    OwnerCannotApply,
    ProfileSnapshot,
    ReceivedRequest,
    SentRequest,
    TimelineEntry,
    TimelineRepository,
)
from patas_backend.models.animal import Animal, AnimalRepository
from patas_backend.models.compatibility import (
    CompatibilityMode,
    ReasonKind,
    strategy_for,
)
from patas_backend.models.matchmaker_profile import (
    MatchmakerProfile,
    MatchmakerProfileRepository,
)
from patas_backend.models.user import AccountSuspended, User, UserRepository
from patas_backend.services.events import EventDispatcher
from patas_backend.services.locking import lock_animal_and_application


class AdoptionService:
    """Adoption use cases. Each one owns its transaction."""

    def __init__(
        self,
        session_factory: async_sessionmaker[AsyncSession],
        dispatcher: EventDispatcher,
    ) -> None:
        self._session_factory = session_factory
        self._dispatcher = dispatcher

    async def request_to_adopt(
        self, applicant: User, animal_id: UUID, note: str
    ) -> AdoptionApplication | None:
        """US-14: the applicant asks to adopt an animal. None if there is no animal.

        Raises OwnerCannotApply, AnimalNotAvailable, AlreadyRequested,
        MatchmakerProfileRequired, or InvalidApplication for a bad note, in that
        order: what is wrong with the animal comes before what is missing from the
        applicant.
        """
        async with self._session_factory.begin() as session:
            # Lock order: users (FOR SHARE, by id) -> animal (FOR UPDATE OF a).
            # Locking both owner and applicant before checking availability closes
            # the race with a concurrent suspension without risking a deadlock with
            # suspend_user, which also locks users before animals.
            animals = AnimalRepository(session)
            owner_id = await animals.get_owner_id(animal_id)
            if owner_id is None:
                return None
            locked_users = await UserRepository(session).lock_many_for_share(
                [owner_id, applicant.id]
            )
            locked_applicant = locked_users.get(applicant.id)
            if locked_applicant is not None and locked_applicant.is_suspended:
                raise AccountSuspended("Account suspended")

            # The animal is locked before anything about it is checked (ADR 0017,
            # decision 8): otherwise a request could slip in beside an unpublish and
            # stay open on an animal nobody can see. The lock also puts two requests
            # from the same person in line, so the duplicate check below is safe.
            animal = await animals.get_for_update(animal_id)
            if animal is None:
                return None
            if animal.is_owned_by(applicant.id):
                raise OwnerCannotApply("an owner cannot apply for their own animal")
            animal.ensure_open_to_requests()

            applications = AdoptionApplicationRepository(session)
            if await applications.get_active(animal.id, applicant.id) is not None:
                raise AlreadyRequested("you already have a request for this animal")

            profile = await MatchmakerProfileRepository(session).get(applicant.id)
            if profile is None:
                raise MatchmakerProfileRequired("No Matchmaker profile yet")

            application = AdoptionApplication.request(
                animal_id=animal.id,
                owner_id=animal.owner_id,
                applicant_id=applicant.id,
                applicant_note=note,
                applicant_profile=ProfileSnapshot.of(profile),
            )
            await applications.add(application)
            events = await self._dispatcher.dispatch(application.pull_events(), session)
        await self._dispatcher.publish(events)
        return application

    async def get_active_request(
        self, applicant: User, animal_id: UUID
    ) -> AdoptionApplication | None:
        """The caller's open or accepted request for this animal, or None."""
        async with self._session_factory() as session:
            return await AdoptionApplicationRepository(session).get_active(
                animal_id, applicant.id
            )

    async def list_my_requests(self, applicant: User) -> list[SentRequest]:
        """US-17: every request the caller sent, in any status, newest first."""
        async with self._session_factory() as session:
            return await AdoptionApplicationRepository(session).list_sent_by(
                applicant.id
            )

    async def list_received_requests(self, owner: User) -> list[ReceivedRequest]:
        """US-15: requests for the owner's animals, with profile compatibility notes."""
        async with self._session_factory() as session:
            requests = await AdoptionApplicationRepository(session).list_received_by(
                owner.id
            )
            animals = {
                animal.id: animal
                for animal in await AnimalRepository(session).list_by_owner(owner.id)
            }

        return [
            _with_concerns(request, animals[request.animal_id]) for request in requests
        ]

    async def get_request(
        self, actor: User, application_id: UUID
    ) -> SentRequest | ReceivedRequest | None:
        """One request seen from the caller's side, for its page (US-43).

        None to anyone else, so someone else's request looks like one that does not
        exist (ADR 0020).
        """
        async with self._session_factory() as session:
            requests = AdoptionApplicationRepository(session)
            sent = await requests.get_sent(application_id, actor.id)
            if sent is not None:
                return sent
            received = await requests.get_received(application_id, actor.id)
            if received is None:
                return None
            animal = await AnimalRepository(session).get_by_id(received.animal_id)
        if animal is None:
            # A request keeps its animal: animals are never deleted.
            raise RuntimeError(f"request {application_id} has no animal")
        return _with_concerns(received, animal)

    async def get_timeline(
        self, actor: User, application_id: UUID
    ) -> list[TimelineEntry] | None:
        """US-26: chronological timeline of one request. None to anyone else."""
        async with self._session_factory() as session:
            application = await AdoptionApplicationRepository(session).get_by_id(
                application_id
            )
            if application is None or not application.is_participant(actor.id):
                return None
            return await TimelineRepository(session).list_for_application(
                application_id
            )

    async def accept(
        self, owner: User, application_id: UUID, note: str | None
    ) -> AdoptionApplication | None:
        """US-16: the owner accepts an open request, with an optional note, and the
        animal is reserved for the applicant.

        None if there is no such request or it is not for one of the caller's
        animals: to anyone else it does not exist. Raises InvalidTransition if it is
        not open, AnimalNotAvailable if the animal is already reserved (the whole
        change is rolled back), or InvalidApplication for a note that is too long.
        """
        async with self._session_factory.begin() as session:
            # The animal first (ADR 0017, decision 8): whether it is still available
            # is read under the lock, so two accepts for one animal take turns and
            # the second one finds it reserved.
            application = await lock_animal_and_application(session, application_id)
            if application is None or application.owner_id != owner.id:
                return None
            application.accept(owner.id, note, at=datetime.now(UTC))
            events = await self._dispatcher.dispatch(application.pull_events(), session)
            await AdoptionApplicationRepository(session).update(application)
        await self._dispatcher.publish(events)
        return application

    async def decline(
        self, owner: User, application_id: UUID, note: str | None
    ) -> AdoptionApplication | None:
        """US-16: the owner declines an open or accepted request, with an optional note.

        None if there is no such request or it is not for one of the caller's
        animals: to anyone else it does not exist. Raises InvalidTransition if it
        already ended, or InvalidApplication for a note that is too long.
        """
        async with self._session_factory.begin() as session:
            # The animal first (ADR 0017, decision 8): whether this request had
            # reserved the animal, and so whether it is freed, is read under the lock.
            application = await lock_animal_and_application(session, application_id)
            if application is None or application.owner_id != owner.id:
                return None
            application.decline(owner.id, note)
            events = await self._dispatcher.dispatch(application.pull_events(), session)
            await AdoptionApplicationRepository(session).update(application)
        await self._dispatcher.publish(events)
        return application

    async def withdraw(
        self, applicant: User, application_id: UUID
    ) -> AdoptionApplication | None:
        """US-17: the applicant withdraws an open or accepted request.

        None if there is no such request or it is not the caller's: to anyone else
        it does not exist. Raises InvalidTransition if it already ended.
        """
        async with self._session_factory.begin() as session:
            # The animal first (ADR 0017, decision 8). Whether the request was
            # accepted, and so whether the animal must be freed, is read under the
            # lock: a withdrawal queued behind an accept sees it accepted.
            application = await lock_animal_and_application(session, application_id)
            if application is None or application.applicant_id != applicant.id:
                return None
            application.withdraw(applicant.id)
            events = await self._dispatcher.dispatch(application.pull_events(), session)
            await AdoptionApplicationRepository(session).update(application)
        await self._dispatcher.publish(events)
        return application

    async def confirm_handover(
        self, actor: User, application_id: UUID
    ) -> AdoptionApplication | None:
        """US-18: the owner or applicant confirms the animal was handed over.

        None if there is no such request or the caller is neither side: to anyone
        else it does not exist. Raises InvalidTransition if the request is not
        accepted or the caller already confirmed.
        """
        async with self._session_factory.begin() as session:
            # The animal first (ADR 0017, decision 8). The second confirmation
            # adopts, and the handler then marks the animal adopted under its lock.
            application = await lock_animal_and_application(session, application_id)
            if application is None or actor.id not in (
                application.owner_id,
                application.applicant_id,
            ):
                return None

            application.confirm_handover(actor.id, datetime.now(UTC))
            events = await self._dispatcher.dispatch(application.pull_events(), session)
            await AdoptionApplicationRepository(session).update(application)

        await self._dispatcher.publish(events)
        return application

    async def set_handover_item(
        self, actor: User, application_id: UUID, item: HandoverItem, checked: bool
    ) -> AdoptionApplication | None:
        """US-25: the owner or applicant ticks or unticks a handover checklist item.

        None if there is no such request or the caller is neither side: to anyone
        else it does not exist. Raises InvalidTransition if it is not accepted.
        """
        async with self._session_factory.begin() as session:
            # The same lock order as every use case (ADR 0017, decision 8). Holding
            # the application also means a tick queued behind the confirmation that
            # adopts sees "adopted" and is refused, and two ticks at once both stay.
            application = await lock_animal_and_application(session, application_id)
            if application is None or actor.id not in (
                application.owner_id,
                application.applicant_id,
            ):
                return None
            application.set_handover_item(actor.id, item, checked)
            await AdoptionApplicationRepository(session).update(application)
        return application


def _with_concerns(request: ReceivedRequest, animal: Animal) -> ReceivedRequest:
    """The owner's view adds what in the applicant's saved profile may not suit the
    animal (US-15), judged by the loose strategy."""
    profile = request.applicant_profile
    applicant_profile = MatchmakerProfile(
        user_id=request.applicant_id,
        housing=profile.housing,
        activity=profile.activity,
        time_away=profile.time_away,
        experience=profile.experience,
        has_children=profile.has_children,
        has_dogs=profile.has_dogs,
        has_cats=profile.has_cats,
    )
    fit = strategy_for(CompatibilityMode.LOOSE).evaluate(
        applicant_profile, animal.match_profile()
    )
    concerns = tuple(
        reason.text for reason in fit.reasons if reason.kind is ReasonKind.CONCERN
    )
    return replace(request, compatibility_concerns=concerns)
