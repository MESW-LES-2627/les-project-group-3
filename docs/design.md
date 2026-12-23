# Design Report - Patas

## 1. Project overview

Patas is a **peer-to-peer animal adoption platform** that connects people looking to adopt an animal with individuals giving one for adoption. Informal adoptions often fail due to mismatched expectations about an animal's needs and lack of structured follow-up. Patas addresses this by guiding both sides through the full journey: browsing a public catalog, checking household compatibility with the **Matchmaker** lifestyle quiz, submitting and reviewing adoption applications, communicating in private conversations, and confirming the final handover.

**Principal stakeholders:**
- **Visitors (unauthenticated guests):** browse and filter the public animal catalog and preview the Matchmaker quiz without saving a profile.
- **Registered users:** act as **animal owners** (publishing and managing listings, reviewing applications) and/or **adopters** (saving a Matchmaker profile, swiping/saving matches, applying to adopt, and participating in conversations and handover confirmation).
- **Platform administrators:** review user reports, inspect reported listings or conversations, remove violating listings or applications, and suspend accounts.

**Central responsibilities:** maintaining a public, filterable animal catalog; computing and explaining compatibility scores between animals and household lifestyles; orchestrating the adoption application lifecycle through a formal state machine; providing private, participant-only conversations with file attachments, private logs, and adoption guidelines; tracking every status change through an Adoption Tracker with in-app, real-time, and email notifications; and supporting moderation workflows.

**Scope boundaries and assumptions:** The MVP is strictly peer-to-peer between individuals. Institutional shelters, foster care, food donations, monetary transactions, and legal adoption contracts are out of scope. Instead, the private conversation acts as the primary screening mechanism, and adoption rules are enforced through platform guidelines and moderation.

**Technical constraints and external integrations:** Several architectural choices are shaped by how the platform splits responsibilities and integrates external services:
- **Split authentication:** The Next.js frontend hosts **Better Auth** to manage sessions and issue JWTs, while the FastAPI backend remains session-stateless and verifies JWTs via the frontend's JWKS endpoint.
- **Database schema isolation:** Both services share a single PostgreSQL instance separated into two schemas: `patas` for domain tables and `patas_auth` for authentication tables (with a targeted suspension check against `patas.users`).
- **Object storage:** Animal photos and private conversation attachments are stored outside PostgreSQL in **Cloudflare R2** (S3-compatible object storage, replaced by local `s3mock` in development).
- **Real-time updates and email:** **Ably** delivers live event notices (chat messages, request updates, notifications) to subscribed clients, and an external **SMTP** relay (Mailpit in development) delivers transactional emails such as password resets and adoption notifications.

## 2. Domain discovery and modeling

### 2.1. EventStorming results

[![Event Storming](design/OOD_deliverables/EventStorming.svg)](design/OOD_deliverables/EventStorming.svg)

The EventStorming workshop helped establish the core processes, aggregates, and boundaries of the application. The main notes were:

- **Core processes and aggregates:** The board maps three main MVP flows around four aggregates: account registration and login (`User`), lifestyle matching (`MatchmakerProfile`), animal catalog publishing and unpublishing (`Animal`), and reviewing adoption requests (`AdoptionRequest`, renamed to `AdoptionApplication` in Iteration 2).
- **Overlapping roles:** A single user can publish animals as an `animal owner` and also apply to adopt other users' animals as a `logged user`.
- **Matchmaker as a core differentiator:** Matching household preferences to animals is the main distinctive feature of Patas, so it was prioritized for the MVP alongside the adoption lifecycle.
- **Out-of-scope vision lanes:** The board also includes foster homes (`FosterAdoption`) and food donations (`FoodDonation`) from the long-term product vision. Because both were ruled out of MVP scope during discovery, those lanes were intentionally left at a high-level command/event granularity without aggregates or policies.

Key business rules discovered during EventStorming:
- **Decision authority:** Only the animal's owner may accept or reject (decline) an adoption request for that animal. Only the applicant may withdraw their own request.
- **Single active acceptance:** Multiple open adoption applications can exist for the same animal simultaneously, but at most one can be accepted at a time.
- **Reservation behavior:** When an application is accepted, the animal becomes `Reserved`; other open applications remain open but cannot be accepted unless the animal becomes `Available` again.
- **Mutual handover confirmation:** The adoption is finalized only when both the owner and the applicant confirm the handover.
- **Finality of adoption:** The animal's `Adopted` status is final in the MVP: an adopted animal cannot return to the same listing.

Key assumptions about the product:
- The platform operates as a peer-to-peer marketplace without shelter or institutional accounts in the MVP.
- The conversation between owner and applicant is the primary screening mechanism, replacing formal interview processes found in shelter adoptions.
- Adoption is not a sale: the platform enforces this rule through guidelines and moderation, not through legal contracts.
- **Open questions:** Can an adopted animal ever be re-listed if an adoption fails later? Should institutional shelters be supported in future iterations? How should screening work without formal shelter interviews, and what constitutes a valid handover confirmation?

**How EventStorming shaped the domain model:** The workshop directly established the main entities and boundaries in Section 2.2:
- Seeing the same person act as both `logged user` and `animal owner` led to modeling a single `User` entity with role-based relationships rather than separate `Owner` and `Adopter` subclasses.
- Separating `Save Matchmaker preferences` from `Publish animal` and `Unpublish animal` showed that household preferences evolve independently of account data and listings, leading to a dedicated optional `MatchmakerProfile` (`0..1` per `User`) alongside `Animal`.
- Tracing `Accept adoption request` and `Reject adoption request` against the single-acceptance rule showed that a request has its own lifecycle, which became the `AdoptionRequest` (later `AdoptionApplication`) entity with `ApplicationStatus`, separate from `Animal`'s listing status (`AdoptionStatus`).
- The policies triggering the `Notification system` when a request is submitted, accepted, or rejected laid the foundation for the `Notification` concept (added in Iteration 3) and the event-driven notification flow in the architecture.

### 2.2. Domain model

[![Domain Model](design/OOD_deliverables/ClassDiagram.png)](design/OOD_deliverables/ClassDiagram.png)

The domain model captures the core MVP entities, their attributes, and their relationships. To keep the diagram readable, `Animal` shows its main identity and compatibility attributes, and only the six core enumerations are drawn as separate boxes (smaller or longer enumerations appear directly as attribute types).

Core concepts:

- **User** is the central actor (`name`, `email`, `username`, `bio`, `photoUrl`, `isPlatformAdmin`, `isSuspended`). A single `User` participates in different roles across the platform: `owner` of animals, `applicant` on adoption requests, `sender` of messages, `author` of private log entries, `recipient` of notifications, and `reporter` of moderation reports.
- **Animal** represents a published animal listing. It holds core identity and location fields (`name`, `species`, `ageInMonths`, `size`, `sex`, `isNeutered`, `district`, `photoUrls`), compatibility attributes (`activityLevel`, `shedding`, `groomingNeeds`, `toleranceForTimeAlone`, `suitableForFirstTimeOwners`), moderation state (`isRemovedByAdmin`, `adminRemovalReason`), and its listing availability (`status: AdoptionStatus`).
- **MatchmakerProfile** and **MatchmakerSwipe** support lifestyle matching. `MatchmakerProfile` (`0..1` per `User`) stores the adopter's saved quiz answers (`housing: HousingType`, `activity: EnergyLevel`, `timeAway`, `experience`, `hasChildren`, `hasDogs`, `hasCats`) and an optional private `district`. `MatchmakerSwipe` records a user's swipe decision (`disposition: SwipeDisposition`, `createdAt`) on a specific animal.
- **AdoptionApplication** (renamed from `AdoptionRequest` in Iteration 2) represents one user's request to adopt one animal. It stores `createdAt`, `applicantNote`, optional `ownerNote`, `acceptedAt` (which determines whether a private conversation exists), `handoverChecked` (checklist items ticked by either side), both `ownerConfirmedHandover` and `applicantConfirmedHandover` timestamps, admin moderation state (`isRemovedByAdmin`, `adminRemovalReason`), and `status: ApplicationStatus`. Multiple `OPEN` applications can exist for the same animal, but at most one can be `ACCEPTED` at a time.
- **ProfileSnapshot** and **TimelineEntry** are composed parts of `AdoptionApplication`. `ProfileSnapshot` (`1` per application) freezes the applicant's seven Matchmaker answers at submission time (excluding private `district`) so later profile edits do not change submitted applications. `TimelineEntry` (`0..*`) records the append-only Adoption Tracker history (`kind`, `actorRole`, `note`, `createdAt`).
- **Message** and **LogEntry** are also composed parts of `AdoptionApplication` that support private collaboration on an accepted application. `Message` stores `kind`, `sentAt`, and either a text `body` or a file `attachment: Attachment` (mutually exclusive: text messages carry `body` only, while photo/document messages carry `attachment` only), sent by a single `User` (`sender`). `LogEntry` stores private dated notes (`entryDate: Date`, `body`, `createdAt: DateTime`, `updatedAt: DateTime`) written by one participant (`author`).
- **Notification** alerts a `User` (`recipient`) about activity on exactly one target: an `AdoptionApplication`, an `Animal`, or a `Report` (enforced by the `{xor}` constraint with `1` multiplicity on each target end). It stores `kind`, `createdAt`, and `isRead` rather than static text so displayed names always stay up to date.
- **Report** supports moderation (`reason`, `status: ReportStatus`, `createdAt`). A `User` (`reporter`) files a report targeting exactly one `Animal` or `AdoptionApplication` (enforced by the `{xor}` constraint with `1` multiplicity on each target end). In the implementation, `Report` distinguishes between reporting an application and reporting its conversation (`reported_request_id` vs. `reported_conversation_id`), and both reference an `AdoptionApplication` because conversations belong 1:1 to accepted applications.
- **Core enumerations** shown as boxes capture key lifecycle states and domain vocabularies: `ApplicationStatus` (`OPEN`, `ACCEPTED`, `DECLINED`, `WITHDRAWN`, `CLOSED`, `ADOPTED`), `AdoptionStatus` (`AVAILABLE`, `RESERVED`, `ADOPTED`, `UNAVAILABLE`), `ReportStatus` (`PENDING`, `UNDER_REVIEW`, `RESOLVED`, `DISMISSED`), `Species` (`DOG`, `CAT`, `OTHER`), `HousingType` (`APARTMENT`, `HOUSE_NO_YARD`, `HOUSE_WITH_YARD`), and `EnergyLevel` (`LOW`, `MODERATE`, `HIGH`).

Key modeling choices:

- **Single `User` entity with role-based associations:** The same person can publish animals and apply to adopt others, so roles (`owner`, `applicant`, `sender`, `author`, `recipient`, `reporter`) are modeled on associations instead of creating `Owner` and `Adopter` subclasses.
- **`AdoptionApplication` as an entity rather than an association class:** An association class would tie identity strictly to a single `(User, Animal)` pair. Modeling `AdoptionApplication` as a first-class entity allows the same user to apply again if a previous request was declined or withdrawn, and lets it own its own lifecycle (`ApplicationStatus`), `ProfileSnapshot`, `TimelineEntry` history, `Message` thread, and `LogEntry` notes.
- **`AdoptionStatus` vs. `ApplicationStatus`:** `AdoptionStatus` on `Animal` tracks the listing's overall availability (`AVAILABLE`, `RESERVED`, `ADOPTED`, `UNAVAILABLE`), whereas `ApplicationStatus` on `AdoptionApplication` tracks the workflow state of one specific request (`OPEN`, `ACCEPTED`, `DECLINED`, `WITHDRAWN`, `CLOSED`, `ADOPTED`). For example, when one application is `ACCEPTED`, the animal becomes `RESERVED` while other applications for that animal remain `OPEN`.
- **Separate `MatchmakerProfile` and immutable `ProfileSnapshot`:** Keeping `MatchmakerProfile` separate from `User` lets matching preferences stay optional (`0..1`) and evolve independently, while `ProfileSnapshot` preserves what the applicant declared when submitting an application.
- **MVP scope alignment:** Out-of-scope concepts from EventStorming (`FosterAdoption`, `FoodDonation`) are excluded from the MVP domain model, and animal photos are modeled as an ordered `photoUrls` list on `Animal` (where the first URL is the cover photo) to match the implementation. 

## 3. High-level architecture

[![Component Diagram](design/OOD_deliverables/ComponentDiagram.png)](design/OOD_deliverables/ComponentDiagram.png)

The Patas system is organized into runtime containers inside the system boundary, accessed by users through a web browser and backed by PostgreSQL and three external services (see the legend in the diagram for notation):

- **Web Browser (Client):** Users interact with the platform through a browser. All application and API traffic goes to the Next.js server over HTTPS (the browser never calls FastAPI directly). Two flows connect directly from the browser to external services: uploading animal and profile photos to **Cloudflare R2** via presigned HTTPS URLs, and subscribing to **Ably** for live notices using a subscribe-only token fetched from `/api/ably/token`.
- **Next.js Frontend (Server):** Renders the web interface, proxies backend calls, and hosts authentication. *Web Pages & Route Handlers* serve pages, Server Actions, and server-side routes (such as upload URL requests and private attachment downloads). *Ably Token Route* (`/api/ably/token`) verifies the user's *Better Auth* session and locally signs subscribe-only Ably token requests using `ABLY_API_KEY` (so the API key never leaves the server). *Backend API Client* sends server-side REST/JSON requests over HTTPS to the FastAPI backend. *Better Auth* manages accounts, session cookies, and JWT signing, connects to PostgreSQL (`patas_auth` schema, plus a read check on `patas.users.is_suspended`), and relays password-reset and email-confirmation messages to FastAPI's `/internal/emails` endpoint.
- **FastAPI Backend:** Exposes the REST/JSON API and implements all domain logic. Requests enter *Routers*, where *Auth / JWT Verifier* validates Bearer JWTs using public keys fetched from *Better Auth* over JWKS (HTTP). *Routers* delegate use cases to *Services*, call *PhotoStorage* to sign presigned R2 upload URLs locally (without making a runtime HTTP request to R2), and call *EmailSender* directly for `/internal/emails` (bypassing *EmailQueue*). *Services* operate on *Models*, persist domain data through *Repositories* (SQL via `asyncpg`), proxy private conversation attachments through *FileStore* (*R2FileStore*) over the S3 API, and emit domain events to *EventDispatcher*. *EventDispatcher* runs in-transaction *Event Handlers* (`adoption`, `timeline`, `notifications`) that update *Models* and *Repositories* atomically inside the same database transaction, and after-commit observers: *LiveAnnouncer / AblyPublisher* pushes live notices to Ably, while *NotificationEmailer / EmailQueue* formats and schedules notification emails through *EmailSender* (*SmtpEmailSender*) over SMTP. *Alembic* runs automatically inside FastAPI's startup lifespan to migrate the `patas` schema.
- **Migration Job (`frontend-migrate`):** Runs *Better Auth Migrator* as a separate deployment job to create and update the `patas_auth` schema in PostgreSQL.
- **PostgreSQL Database:** Stores all persistent data in two isolated schemas: `patas` (domain entities) and `patas_auth` (authentication records).
- **External Services:** Keep binary files, real-time delivery, and email transport out of the database: **Cloudflare R2** (S3-compatible object storage, `s3mock` in local dev) stores photos and private conversation files; **Ably** pushes subscribe-only live notices for chat, application updates, and notifications; and an **External SMTP Provider** (`Mailpit` in local dev) delivers transactional emails.

**Key interfaces and architectural boundaries:** Cross-container and external interactions rely on explicit interfaces: the backend **REST/JSON API**, **JWKS** for JWT verification, `/api/ably/token` for scoped Ably tokens, `/internal/emails` for auth email relay, and backend abstractions `FileStore`, `EmailSender`, and `LivePublisher`. Hosting *Better Auth* and `/api/ably/token` in the Next.js server integrates cleanly with Next.js cookies and keeps secrets off the browser, while *FastAPI Backend* stays session-stateless. Inside the backend, *Routers* -> *Services* -> *Repositories* separates HTTP handling, business rules, and persistence, and *EventDispatcher* separates atomic in-transaction updates from best-effort live push and email delivery.

## 4. Future change scenarios: coupling, cohesion, and design decisions

### 4.1. Scenario 1: Shelter Support (Iteration 1)

**Date:** 2026-11-03

#### Change scenario and design context

Patas will support animal shelters as separate entities that can publish animals and manage adoption requests under their own name. Shelter staff log in with individual user accounts and act on behalf of their shelter, while `MatchmakerProfile` stays tied to individual adopters rather than shelters.

This change is plausible because shelters and rescue associations list a large share of adoptable animals in real life. Supporting them brings higher listing volume and gives adopters institutional trust beyond peer-to-peer listings.

In the current design, ownership assumes a single [`User`](../patas-backend/src/patas_backend/models/user/user.py) everywhere:

- [`Animal`](../patas-backend/src/patas_backend/models/animal/animal.py#L76-L83) stores `owner_id: UUID` and checks ownership with [`is_owned_by()`](../patas-backend/src/patas_backend/models/animal/animal.py#L200-L201) inside `edit()`, `unpublish()`, and `republish()`.
- [`AnimalService`](../patas-backend/src/patas_backend/services/animals.py) takes `owner: User` across `publish()`, `list_by_owner()`, `edit()`, `get_owned()`, `unpublish()`, and `republish()`.
- [`AdoptionApplication`](../patas-backend/src/patas_backend/models/adoption/application.py#L60) copies `owner_id` from the animal and checks it in `accept()`, `decline()`, `confirm_handover()`, and `is_participant()`.
- [`AdoptionService`](../patas-backend/src/patas_backend/services/adoption.py) and routers ([`routers/animals.py`](../patas-backend/src/patas_backend/routers/animals.py), [`routers/adoption.py`](../patas-backend/src/patas_backend/routers/adoption.py)) pass the authenticated `User` directly as the owner.

#### Coupling and cohesion analysis

- **Strength (model coupling):** `Animal`, `AdoptionApplication`, `AnimalService`, `AdoptionService`, and both routers all depend on the shared model assumption that an owner is a single `User` identified by `owner_id`. Extending ownership to shelters requires changing that shared domain concept across all of them.
- **Distance:** Between `models/user/`, `models/animal/`, and `models/adoption/`, the distance is **moderate** because they are sibling subpackages in the same backend. The **wider distance** is across system layers: domain models, repositories and PostgreSQL migrations (`owner_id` foreign keys and shelter membership tables), services, routers, and frontend owner views.
- **Volatility:** Ownership and authorization rules would have **high volatility** while shelter roles, multi-staff permissions, and audit trails are designed, then become **stable** once settled. `MatchmakerProfile` and compatibility scoring stay **low volatility** and unaffected because they only model individual adopters.
- **Cohesion and new costs:** Centralizing ownership checks behind a clear abstraction improves cohesion by keeping shelter role checks out of `Animal` and router endpoints. The new costs are a `Shelter` entity, a `Shelter`-`User` membership table (with roles/permissions), database migrations on `animals` and `adoption_applications`, updated authorization checks in services and routers, and tracking which staff member acted on the shelter's behalf.

#### Alternatives, decision, and consequences

- **Option A - Add a shelter flag or role on `User`:** Reuses `owner_id` with minimal code and schema changes. However, it mixes individual accounts with organizations (lowering cohesion in `User`) and breaks when multiple employees need separate logins to manage the same shelter.
- **Option B - Introduce a separate `Shelter` entity and an `Owner` abstraction:** Both `User` and `Shelter` can own animals, and a `Shelter`-`User` membership association grants staff permission to act on behalf of a shelter (while recording the acting `user_id`). This keeps domain boundaries clean and supports multi-employee shelters, but carries high upfront cost across models, migrations, services, routers, and UI.
- **Option C - Keep the current peer-to-peer design for the MVP:** Leave ownership tied to `User` for now.

**Decision:** We choose **Option C** for the current release. As the coupling analysis shows, shelter support has wide cross-layer distance and high initial volatility, whereas the current peer-to-peer model is simple and cohesive for individual users, and for an MVP serves its function well. Deferring avoids premature migrations and authorization complexity. If shelter support is implemented later, we would rather implement **Option B** over Option A so `User` stays focused on personal accounts and multi-employee permissions remain clean.

### 4.2. Scenario 2: Adoption Trial Week (Iteration 2)

**Date:** 2026-11-15

#### Change scenario and design context

The adoption flow will be extended with a trial week: after the owner accepts an application, the adopter hosts the animal for a week before finalizing the adoption. If the trial goes well, both parties confirm the adoption; if either party cancels early, the animal becomes `AVAILABLE` again. `MatchmakerProfile` and compatibility scoring remain unaffected.

This change is plausible because failed adoptions are common when real-life compatibility differs from expectations, and returning a pet is stressful for the animal. A short trial period is a standard way to reduce failed adoptions.

In the current design, the application lifecycle is driven by a State pattern and domain events:

- [`ApplicationStatus`](../patas-backend/src/patas_backend/models/adoption/status.py) defines `OPEN`, `ACCEPTED`, `DECLINED`, `WITHDRAWN`, `CLOSED`, and `ADOPTED`.
- [`ApplicationState`](../patas-backend/src/patas_backend/models/adoption/state.py) (`_ActiveState`, `OpenState`, `AcceptedState`, `AdoptedState`, `STATES`) controls allowed transitions and conversation/handover actions for [`AdoptionApplication`](../patas-backend/src/patas_backend/models/adoption/application.py).
- [`Animal.adoption_status`](../patas-backend/src/patas_backend/models/animal/animal.py#L85) stays `RESERVED` while an application is accepted.
- [`AdoptionService`](../patas-backend/src/patas_backend/services/adoption.py), [`routers/adoption.py`](../patas-backend/src/patas_backend/routers/adoption.py), [`timeline_handlers.py`](../patas-backend/src/patas_backend/services/timeline_handlers.py), and [`notification_handlers.py`](../patas-backend/src/patas_backend/services/notification_handlers.py) expose transitions and react to emitted events.

#### Coupling and cohesion analysis

- **Strength:** Inside `models/adoption/`, `AdoptionApplication` and its `ApplicationState` subclasses have **intrusive coupling** (states directly mutate `AdoptionApplication` fields and call its internal `_become()` and `_record()` helpers, which is acceptable here because distance is minimal inside the same package). There is **model and contract coupling** via domain events (`ApplicationDeclined`, `ApplicationWithdrawn`, `was_accepted`) and `ApplicationStatus`.
- **Distance (by boundary):**
  - **Short distance** inside `models/adoption/` (`status.py`, `state.py`, `application.py`, `events.py`), where the state machine lives.
  - **Moderate distance** to `services/adoption.py`, `services/adoption_handlers.py`, `services/timeline_handlers.py`, `services/notification_handlers.py`, and `routers/adoption.py`.
  - **Longer distance** across persistence and frontend: PostgreSQL enum migration for `ApplicationStatus`, API schemas, and frontend adoption tracker UI.
  - `Animal` itself remains decoupled because `RESERVED` can cover both pre-trial and trial without adding a new animal status.
- **Volatility:** **Moderate volatility** while trial rules are defined (who starts the trial, whether it auto-expires, etc.), then **low volatility** once settled.
- **Cohesion and new costs:** Keeping trial transitions inside the State pattern preserves high cohesion and avoids scattering status checks across services. New costs include a database migration for the new status (or trial end date), new domain events with timeline/notification handlers, a new endpoint to start the trial, and a background job or check if automatic trial expiration is required.

#### Alternatives, decision, and consequences

- **Option A - Add `TRIAL` to `ApplicationStatus` and a `TrialState` subclass:** Extends the State pattern cleanly so `TrialState` explicitly defines what is allowed during the trial (messaging, logging, early cancellation, and final handover confirmation) without adding conditionals to `AcceptedState`. Drawback: requires a PostgreSQL enum migration, updating `was_accepted` / `release_animal()` handling, new events, and frontend status updates.
- **Option B - Keep `ACCEPTED` and store a `trial_ends_at` date on `AdoptionApplication`:** Avoids a database enum migration and keeps the existing status set. Drawback: mixes two distinct phases inside `AcceptedState` using conditional checks (`if app.trial_ends_at is not None`), reducing cohesion and making transition rules harder to follow.
- **Option C - Defer and keep the current handover flow for the MVP:** Keep `OPEN -> ACCEPTED -> ADOPTED` with dual handover confirmation.

**Decision:** We choose **Option C** for the current release. Even though the State pattern keeps the core domain change local (short distance), delivering the feature still involves changes to many parts of the system. Keeping the current design avoids that added complexity while the core handover flow is still settling. If a trial week is added later, we recommend **Option A** (`TRIAL` + `TrialState`) over Option B because it preserves the State pattern's cohesion and keeps transition rules explicit.


## 5. Existing design pattern instances

### 5.1. Shared compatibility-scoring algorithm - Template Method

#### Problem in context

When scoring how well an animal fits an adopter, Patas supports two modes: loose scoring ([`LooseFitStrategy`](../patas-backend/src/patas_backend/models/compatibility/loose_fit_strategy.py#L9-L20)) and strict scoring ([`StrictFitStrategy`](../patas-backend/src/patas_backend/models/compatibility/strict_fit_strategy.py#L11-L30)). Both modes run the same `FitGraph` evaluation pipeline: assess each dimension, assign a value to blank answers, exclude unsafe animals, compute interaction edge penalties, and return a `CompatibilityResult`. They differ only in how blank answers and edge penalties are weighted, which dimensions exclude an animal, and how the final score is computed.

#### The pattern: selection and implementation

**Pattern and rationale.** We use the **Template Method** pattern (GoF) so [`FitGraphStrategy.evaluate()`](../patas-backend/src/patas_backend/models/compatibility/fit_graph_strategy.py#L32-L45) defines the fixed scoring pipeline once, while concrete subclasses customize specific steps through class variables (`missing_fit`, `edge_strength`), an abstract primitive operation (`_score()`), and optional hooks (`_value()`, `_hides()`).

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| Interface | [`CompatibilityStrategy`](../patas-backend/src/patas_backend/models/compatibility/strategy.py#L8-L18) | Declares the public `evaluate(adopter, animal)` contract used by callers. |
| AbstractClass / Template method | [`FitGraphStrategy.evaluate()`](../patas-backend/src/patas_backend/models/compatibility/fit_graph_strategy.py#L32-L45) | Runs the shared 5-step pipeline: assesses dimensions via `FitGraph`, values blanks via `_value()`, checks exclusions via `_hides()`, scales edge penalties by `edge_strength`, and computes the score via `_score()`. |
| Primitive operation & hooks | [`_score()`](../patas-backend/src/patas_backend/models/compatibility/fit_graph_strategy.py#L62-L64), [`_hides()`](../patas-backend/src/patas_backend/models/compatibility/fit_graph_strategy.py#L50-L53), [`_value()`](../patas-backend/src/patas_backend/models/compatibility/fit_graph_strategy.py#L47-L48) | `_score()` is abstract and required from every subclass. `_hides()` defaults to excluding animals unsafe with household members (`safety` dimensions at `0.0`), and `_value()` defaults to substituting `missing_fit` for blank answers. |
| ConcreteClass (loose) | [`LooseFitStrategy`](../patas-backend/src/patas_backend/models/compatibility/loose_fit_strategy.py#L9-L20) | Treats blank answers as neutral (`missing_fit = 0.5`), applies half of edge penalties (`edge_strength = 0.5`), inherits the default safety-only `_hides()` hook, and implements `_score()` as `100 * base`. |
| ConcreteClass (strict) | [`StrictFitStrategy`](../patas-backend/src/patas_backend/models/compatibility/strict_fit_strategy.py#L11-L30) | Penalizes blank answers (`missing_fit = 0.25`), applies full edge penalties (`edge_strength = 1.0`), overrides `_hides()` to also exclude animals with `0.0` fit on any `critical` dimension, and overrides `_score()` to scale `100 * base` down by the weakest known critical fit (`WEAKEST_LINK_STRENGTH`). |

**Illustration:**

[![Compatibility Strategy Template Method](design/other_diagrams/5_1.png)](design/other_diagrams/5_1.png)

#### Consequences and alternatives

Template Method keeps the `FitGraph` scoring pipeline in one place, so changes to dimension assessment, edge penalty aggregation, or `CompatibilityResult` construction apply automatically to both modes. The main cost is inheritance coupling: subclasses rely on protected hooks and class attributes in `FitGraphStrategy`, so any new mode must fit the existing step order.

Two alternatives were considered:

- **Independent `CompatibilityStrategy` classes (pure Strategy without `FitGraphStrategy`):** Gives each mode complete freedom over its flow, but duplicates the `FitGraph` assessment, exclusion check, and penalty calculation across `LooseFitStrategy` and `StrictFitStrategy`.
- **Single parameterized class (passing config flags):** Avoids subclassing for `missing_fit` and `edge_strength`, but turns `_hides()` and `_score()` into conditional branches (`if strict: ...`), mixing mode-specific rules in one class.

### 5.2. Application state-dependent behavior - State

#### Problem in context

An [`AdoptionApplication`](../patas-backend/src/patas_backend/models/adoption/application.py#L48-L261) moves through six statuses (`OPEN`, `ACCEPTED`, `DECLINED`, `WITHDRAWN`, `CLOSED`, `ADOPTED`). What is allowed depends directly on the current status:

- Only an `OPEN` request can be accepted.
- Only an `ACCEPTED` request supports messaging, file sharing, handover checklist updates, dual handover confirmation, and private log entries.
- Both `OPEN` and `ACCEPTED` requests can be declined, withdrawn, closed by the system, or closed via admin removal.
- Conversation files (`files_open`) stay readable only while `ACCEPTED` or after `ADOPTED`, so cancelled requests do not leave personal documents accessible.
- Completed `ADOPTED` requests cannot be removed by an administrator, whereas `DECLINED`, `WITHDRAWN`, and `CLOSED` requests still allow admin removal without changing status.

Putting all of these rules into conditional branches inside `AdoptionApplication` or service classes would mix authorization checks with lifecycle rules and make every new action or status harder to reason about.

#### The pattern: selection and implementation

**Pattern and rationale.** We use the **State** pattern (GoF) to separate *who* may act (checked by [`AdoptionApplication`](../patas-backend/src/patas_backend/models/adoption/application.py#L48-L261)) from *when* an action is valid (enforced by [`ApplicationState`](../patas-backend/src/patas_backend/models/adoption/state.py#L30-L120)). `ApplicationState` refuses actions by default via `_refuse()` and keeps `files_open = False`; [`_ActiveState`](../patas-backend/src/patas_backend/models/adoption/state.py#L123-L170) factors out transitions shared by `OPEN` and `ACCEPTED`; each concrete state overrides only the operations it permits. Because the state objects hold no per-application data, one stateless instance per status is shared in [`STATES`](../patas-backend/src/patas_backend/models/adoption/state.py#L317-L327).

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| Context | [`AdoptionApplication`](../patas-backend/src/patas_backend/models/adoption/application.py#L48-L261) | Stores `status`, checks actor permissions, delegates lifecycle/conversation/log operations. |
| State base class | [`ApplicationState`](../patas-backend/src/patas_backend/models/adoption/state.py#L30-L120) | Refuses all actions by default via `_refuse()`, defaults `files_open = False`, and provides the base `remove_by_admin()` behavior for non-active, non-adopted states. |
| Shared active state | [`_ActiveState`](../patas-backend/src/patas_backend/models/adoption/state.py#L123-L170) | Factors out `decline()`, `withdraw()`, `close()`, and active `remove_by_admin()` (transitioning to `CLOSED`) shared by `OpenState` and `AcceptedState`. |
| Concrete states | [`OpenState`](../patas-backend/src/patas_backend/models/adoption/state.py#L173-L188), [`AcceptedState`](../patas-backend/src/patas_backend/models/adoption/state.py#L191-L292), [`DeclinedState`, `WithdrawnState`, `ClosedState`, `AdoptedState`](../patas-backend/src/patas_backend/models/adoption/state.py#L296-L314) | Override only status-specific behavior: `OpenState` adds `accept()`; `AcceptedState` enables handover, messaging, file sharing, and logs (`files_open = True`); `AdoptedState` keeps `files_open = True` and refuses `remove_by_admin()`; the other three final states inherit default refusals. |
| Shared state registry | [`STATES`](../patas-backend/src/patas_backend/models/adoption/state.py#L317-L327) | Maps each `ApplicationStatus` to one shared stateless `ApplicationState` instance, avoiding object allocation on every transition. |

**Illustration:**

[![Adoption Application State pattern](design/other_diagrams/5_2.png)](design/other_diagrams/5_2.png)

#### Consequences and alternatives

Keeping status rules inside concrete state classes prevents invalid transitions from leaking into services or routers, keeps `files_open` rules explicit, and makes adding a new status straightforward (as analyzed in Section 4.2 for a future `TrialState`). Sharing stateless instances through `STATES` also avoids allocating new state objects during transitions. The main costs are extra class boilerplate (7 classes in `state.py`, including `_ActiveState`) and tighter internal coupling between context and states because states mutate `AdoptionApplication` fields and call its internal `_become()` and `_record()` helpers directly.

Two alternatives were considered:

- **Status conditionals (`if self.status == ...`) inside `AdoptionApplication`:** Avoids the extra state classes, but spreads the rules for 12 operations across 6 statuses into repetitive checks that are easy to miss when adding a new action or status.
- **Declarative transition table (mapping `(status, action)` pairs):** Works well for simple status-to-status jumps, but fits poorly here because actions like `confirm_handover()` (dual confirmation before transitioning to `ADOPTED`), `post_message()`, `share_file()`, and `write_log()` carry side effects and return domain objects rather than just changing an enum value.

### 5.3. Translating persisted rows to domain objects - Data Mapper

#### Problem in context

[`Animal`](../patas-backend/src/patas_backend/models/animal/animal.py) is a rich domain dataclass with 30 fields (core identity and profile fields, joined owner metadata, adoption status, admin moderation flags, 12 lifestyle compatibility traits, and `photo_urls`).

In PostgreSQL, `patas.animals` stores these fields using custom enum types (`patas.species`, `patas.adoption_status`, `patas.energy_level`, etc.) and a `text[]` array for `photo_urls`. Read queries also join `patas.users` to attach `owner_name`, `owner_username`, and `owner_is_suspended`, and adoption workflows need row-level locking (`SELECT ... FOR UPDATE`). Putting SQL, enum casting, joins, and locking inside `Animal` would mix database details with domain rules and make `Animal` impossible to test without a database.

#### The pattern: selection and implementation

**Pattern and rationale.** We use the **Data Mapper** pattern from Martin Fowler's *Patterns of Enterprise Application Architecture* (2002), a non-GoF source approved by the professor. [`AnimalRepository`](../patas-backend/src/patas_backend/models/animal/repository.py#L388-L451) encapsulates all SQL statements, `AsyncSession` execution, and translation between database rows and [`Animal`](../patas-backend/src/patas_backend/models/animal/animal.py) through [`_to_params()`](../patas-backend/src/patas_backend/models/animal/repository.py#L245-L312) and [`_from_row()`](../patas-backend/src/patas_backend/models/animal/repository.py#L315-L385). `Animal` itself has zero SQL or SQLAlchemy imports. The same pattern is used across the other domain repositories (`AdoptionApplicationRepository`, `UserRepository`, `MatchmakerProfileRepository`, etc.).

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| Data Mapper | [`AnimalRepository`](../patas-backend/src/patas_backend/models/animal/repository.py#L388-L451) | Executes explicit SQL via `add()`, `update()`, `get_by_id()`, `get_for_update()`, `list_all()`, and `list_by_owner()` without committing transactions (callers own the transaction). |
| Mapping helpers | [`_to_params()`](../patas-backend/src/patas_backend/models/animal/repository.py#L245-L312), [`_from_row()`](../patas-backend/src/patas_backend/models/animal/repository.py#L315-L385) | Translate Python enums and lists to SQL parameters and reconstruct `Animal` (including joined owner fields from `patas.users`) from SQLAlchemy `Row` objects. |
| Domain object | [`Animal`](../patas-backend/src/patas_backend/models/animal/animal.py#L75-L125) | Pure Python dataclass encapsulating animal state, domain transitions (`publish`, `edit`, `reserve`, `release`, `mark_adopted`), and `__post_init__()` invariants. |
| Database gateway | SQLAlchemy `AsyncSession` | Injected into `AnimalRepository` (`_session`) to run parameterized queries and `CAST(... AS patas.*)` enum conversions against PostgreSQL. |

**Illustration:**

[![Animal Data Mapper pattern](design/other_diagrams/5_3.png)](design/other_diagrams/5_3.png)

#### Consequences and alternatives

Data Mapper keeps `Animal` independent of PostgreSQL and SQLAlchemy: domain invariants and status transitions are unit-tested in memory without a database, while `AnimalRepository` can freely optimize queries (joining `patas.users`, filtering suspended owners, or locking rows with `get_for_update()`) without changing `Animal`. The main drawback is manual maintenance: adding a new attribute to `Animal` requires updating `_INSERT`, `_UPDATE`, the `_SELECT_*` column lists, `_to_params()`, and `_from_row()` in `repository.py`.

Two alternatives were considered:

- **Active Record** (persistence methods directly on `Animal`): reduces mapping boilerplate, but couples domain logic to `AsyncSession` and PostgreSQL schema details, hurting testability and cohesion.
- **Declarative ORM models** (SQLAlchemy ORM mapped classes): removes manual `_to_params()` and `_from_row()` code, but introduces hidden session state, lazy-loading pitfalls, and tighter coupling between table columns and domain classes (especially for read-only joined owner metadata and explicit `FOR UPDATE` locking).

### 5.4. Domain event dispatching - Observer

#### Problem in context

When a key domain action happens in Patas (for example, an adoption request is accepted, declined, withdrawn, or completed, or a message is posted), up to five separate concerns must react:

1. **Animal consistency:** reserving, releasing, or marking the animal as adopted, and closing competing open requests.
2. **Adoption Tracker timeline:** appending a timestamped history entry.
3. **In-app notifications:** creating persistent notifications for the other participant.
4. **Live updates:** pushing real-time notices to connected browser tabs through Ably.
5. **Outbound emails:** queuing notification emails via SMTP.

Calling all five directly inside `AdoptionService` or `ConversationService` would couple core workflows to every downstream feature. Worse, these reactions have different failure semantics: consistency, timeline, and notification writes must commit or roll back atomically with the database transaction, whereas a slow or failing Ably push or email must never roll back an adoption.

#### The pattern: selection and implementation

**Pattern and rationale.** We use the **Observer** pattern (GoF) via [`EventDispatcher`](../patas-backend/src/patas_backend/services/events.py#L13-L84). Domain aggregates record immutable [`DomainEvent`](../patas-backend/src/patas_backend/models/events.py#L4-L6) instances and expose them through [`pull_events()`](../patas-backend/src/patas_backend/models/adoption/application.py#L244-L247). Services pass those events to the dispatcher in two phases ([`services/adoption.py`](../patas-backend/src/patas_backend/services/adoption.py#L99-L100)): `dispatch()` notifies in-transaction observers inside the database transaction (using a breadth-first queue so cascading events like `NotificationAdded` are also handled), and `publish()` notifies best-effort after-commit observers once the transaction succeeds, logging any errors instead of raising. All observer wiring is centralized in [`create_app()`](../patas-backend/src/patas_backend/main.py#L101-L112).

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| Subject / Dispatcher | [`EventDispatcher`](../patas-backend/src/patas_backend/services/events.py#L13-L84) | Maintains two subscriber lists (`register()` for in-transaction handlers and `register_after_commit()` for post-commit handlers) and routes each event by type via `dispatch()` and `publish()`. |
| Event payload | [`DomainEvent`](../patas-backend/src/patas_backend/models/events.py#L4-L6) | Frozen base dataclass extended by past-tense events (`ApplicationAccepted`, `ApplicationAdopted`, `MessagePosted`, `NotificationAdded`, `UserSuspended`, etc.). |
| Event producers | [`AdoptionApplication.pull_events()`](../patas-backend/src/patas_backend/models/adoption/application.py#L244-L247) (and `Animal`, `User`) | Record events internally during state transitions and hand them to use-case services once, without knowing which observers exist. |
| Concrete observers (in-transaction) | [`adoption_handlers.py`](../patas-backend/src/patas_backend/services/adoption_handlers.py#L55-L111), [`timeline_handlers.py`](../patas-backend/src/patas_backend/services/timeline_handlers.py#L61-L176), [`notification_handlers.py`](../patas-backend/src/patas_backend/services/notification_handlers.py#L77-L251) | Run inside the caller's `AsyncSession` so animal status updates, timeline entries, and notifications commit or roll back atomically. Handlers can return follow-up events (such as `NotificationAdded`). |
| Concrete observers (after-commit) | [`LiveAnnouncer`](../patas-backend/src/patas_backend/services/live.py#L79-L204), [`NotificationEmailer`](../patas-backend/src/patas_backend/services/notification_emails.py#L204-L251) | Run after commit with isolated error logging, pushing live notices to Ably and enqueuing notification emails without risking a rollback. |
| Wiring / composition root | [`create_app()`](../patas-backend/src/patas_backend/main.py#L101-L112) | Registers all five observer groups in one place, keeping registration order explicit (consistency handlers before timeline and notifications). |

**Illustration:**

[![Domain Event Dispatching Observer pattern](design/other_diagrams/5_4.png)](design/other_diagrams/5_4.png)

#### Consequences and alternatives

Observer keeps `AdoptionService`, `ConversationService`, and domain aggregates free of timeline, notification, Ably, and email dependencies. Adding a new reaction means writing a handler and registering it in `create_app()`. Splitting `dispatch()` and `publish()` also separates atomic database work from best-effort external I/O. The main drawbacks are indirect control flow (you must check `create_app()` to see every side effect of an event) and best-effort delivery: if the process crashes between the database commit and `publish()`, the live push or email is skipped while the database remains consistent.

Two alternatives were considered:

- **Direct service-to-service calls inside `AdoptionService`:** Easier to trace top-to-bottom, but forces every write method to depend on animal, timeline, notification, live, and email services, making each new feature modify core adoption code.
- **External message broker with a transactional outbox (e.g., RabbitMQ/Kafka):** Guarantees at-least-once delivery even across process crashes, but adds broker infrastructure, outbox polling, and operational complexity that are unnecessary for the MVP's best-effort notices.

### 5.5. Isolating S3/R2 object storage behind an async interface - Adapter

#### Problem in context

Private conversation files (photos and PDFs) are stored in Cloudflare R2 (or local `s3mock` in development) and accessed by [`ConversationService`](../patas-backend/src/patas_backend/services/conversation.py#L103-L189) and [`ReportService`](../patas-backend/src/patas_backend/services/reports.py#L224-L247).

The backend is async, while `boto3`'s S3 client is synchronous, expects AWS bucket/body arguments, uses slow default timeouts (60 s, 5 retries), and raises `ClientError` / `BotoCoreError` (including for missing keys). Calling `boto3` directly inside services would block the event loop while database rows are locked, leak S3 details into domain services, and duplicate error handling.

#### The pattern: selection and implementation

**Pattern and rationale.** We use the **Adapter** pattern (GoF). [`FileStore`](../patas-backend/src/patas_backend/services/file_store.py#L27-L32) defines the small async interface the services need (`put()` and `get()`). [`R2FileStore`](../patas-backend/src/patas_backend/services/file_store.py#L45-L87) wraps a `boto3` S3 client, runs blocking calls in `asyncio.to_thread()`, applies short timeouts (`_GIVE_UP_QUICKLY`), converts `NoSuchKey`/`404` into `None`, and translates `boto3` errors into [`FilesUnavailable`](../patas-backend/src/patas_backend/services/file_store.py#L23-L24).

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| Target | [`FileStore`](../patas-backend/src/patas_backend/services/file_store.py#L27-L32) | Async `Protocol` declaring `put(key, data, content_type)` and `get(key) -> bytes \| None`. |
| Adapter | [`R2FileStore`](../patas-backend/src/patas_backend/services/file_store.py#L45-L87) | Wraps `boto3.client("s3")`, offloads blocking calls to threads, configures short timeouts, maps missing keys to `None`, and raises `FilesUnavailable` on transport errors. |
| Adaptee | `boto3.client("s3")` ([`file_store.py`](../patas-backend/src/patas_backend/services/file_store.py#L54-L61)) | Third-party synchronous S3 client with `put_object()` / `get_object()` and `botocore` exceptions. |
| Clients | [`ConversationService.share()`](../patas-backend/src/patas_backend/services/conversation.py#L121-L123) / [`open_file()`](../patas-backend/src/patas_backend/services/conversation.py#L184), [`ReportService`](../patas-backend/src/patas_backend/services/reports.py#L240) | Store and download private files through `FileStore` without importing `boto3`. |

**Illustration:**

[![Object Storage Adapter pattern](design/other_diagrams/5_5.png)](design/other_diagrams/5_5.png)

#### Consequences and alternatives

`ConversationService` and `ReportService` stay free of `boto3` imports, thread offloading, and AWS error codes. Tests and unconfigured local setups can swap in `UnconfiguredFileStore` or an in-memory fake via [`build_file_store()`](../patas-backend/src/patas_backend/services/file_store.py#L90-L93) and `create_app()`. The trade-off is a thin wrapper class and thread-pool hop per request.

Two alternatives were considered:

- **Calling `boto3` directly in `ConversationService` and `ReportService`:** Saves one class, but duplicates bucket config, `asyncio.to_thread()` calls, and `ClientError` handling across services, and makes tests depend on monkeypatching `boto3`.
- **Using an async S3 library directly (e.g., `aioboto3`) without `FileStore`:** Avoids `asyncio.to_thread()`, but still couples services to S3 request/response shapes and error types, and ties tests to an S3 client library.

### 5.6. Relaying authentication emails from the frontend to the backend - Remote Proxy

#### Problem in context

Authentication runs in the Next.js server (`patas-frontend`) via Better Auth, which must send password-reset and email-confirmation messages. However, SMTP credentials and mail delivery live in `patas-backend` so the platform has a single email configuration and sender.

Having Better Auth call SMTP directly would duplicate mail credentials and transport logic across both services. Letting `createAuth()` build HTTP requests, attach the shared secret header, and parse status codes would couple authentication flows to backend transport details and make auth tests depend on a running HTTP server.

#### The pattern: selection and implementation

**Pattern and rationale.** We use the **Remote Proxy** variant of the **Proxy** pattern (GoF). Better Auth depends only on a local TypeScript [`EmailSender`](../patas-frontend/src/lib/email-sender.ts#L11-L13) interface. In production, [`BackendEmailSender`](../patas-frontend/src/lib/email-sender.ts#L45-L80) acts as a local stand-in for the backend's SMTP sender: it serializes the `EmailMessage` to JSON, attaches `X-Internal-Email-Secret`, and posts it to `POST /internal/emails`, where [`send_internal_email()`](../patas-backend/src/patas_backend/routers/internal_emails.py#L23-L67) verifies the secret and delegates to [`SmtpEmailSender.send()`](../patas-backend/src/patas_backend/services/email.py#L114-L131).

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| Subject (interface) | [`EmailSender`](../patas-frontend/src/lib/email-sender.ts#L11-L13) | Declares `send(message: EmailMessage): Promise<void>` in `patas-frontend`, mirroring the backend [`EmailSender`](../patas-backend/src/patas_backend/services/email.py#L86-L91) contract. |
| Remote Proxy | [`BackendEmailSender`](../patas-frontend/src/lib/email-sender.ts#L45-L80) | Implements `EmailSender` by forwarding calls over HTTP (`POST /internal/emails`) with `X-Internal-Email-Secret` and translating non-OK responses into errors. |
| Real Subject (remote) | [`send_internal_email()`](../patas-backend/src/patas_backend/routers/internal_emails.py#L23-L67) and [`SmtpEmailSender`](../patas-backend/src/patas_backend/services/email.py#L94-L131) | Authenticates the internal request using `hmac.compare_digest()`, validates `EmailMessage`, and delivers the email over SMTP via `aiosmtplib`. |
| Client | [`createAuth()`](../patas-frontend/src/lib/auth.ts#L46-L122) and [`deliverEmail()`](../patas-frontend/src/lib/email-sender.ts#L87-L99) | Sends password-reset and email-confirmation emails through `EmailSender` without knowing whether delivery is remote HTTP or in-memory. |
| Test Double | [`InMemoryEmailSender`](../patas-frontend/src/lib/email-sender.ts#L18-L32) | Implements `EmailSender` in memory so auth tests verify outbound messages without HTTP or SMTP. |

**Illustration:**

[![Authentication Email Remote Proxy pattern](design/other_diagrams/5_6.png)](design/other_diagrams/5_6.png)

#### Consequences and alternatives

`BackendEmailSender` keeps SMTP configuration in one service (`patas-backend`), hides HTTP serialization and secret headers from Better Auth, and lets tests swap in `InMemoryEmailSender` cleanly. The trade-offs are an extra network hop for auth emails, a shared secret (`INTERNAL_EMAIL_SECRET`) to manage between frontend and backend, and handling remote failures (which `deliverEmail()` catches and logs so auth routes do not fail with HTTP 500 or leak account existence).

Two alternatives were considered:

- **Direct SMTP client in `patas-frontend` (e.g., Nodemailer):** Removes the `/internal/emails` hop, but duplicates SMTP credentials, TLS settings, and mail-provider logic across two codebases.
- **Inline `fetch()` calls inside `createAuth()`:** Avoids the `EmailSender` interface and proxy class, but mixes HTTP transport and secret handling into Better Auth hooks and makes auth flows harder to test without mocking global `fetch`.

### 5.7. Isolating the domain from HTTP and persistence - Layered Architecture

#### Problem in context

The Patas backend handles HTTP requests and JWT authentication, orchestrates multi-step adoption and moderation transactions, enforces domain invariants (such as the application state machine and compatibility rules), and talks to PostgreSQL, Cloudflare R2, SMTP, and Ably.

Mixing FastAPI route handlers, transaction management, business rules, and SQL queries in the same modules would make domain logic impossible to test without HTTP and a live database, and changes to API schemas or SQL queries would ripple into core adoption rules.

#### The pattern: selection and implementation

**Pattern and rationale.** We use the **Layered Architecture** pattern from Eric Evans, *Domain-Driven Design: Tackling Complexity in the Heart of Software* (2003, Chapter 4, "Layered Architecture", pp. 68-74), which was presented in class and approved by the professor for this report. Its main goal is to isolate the **Domain Layer** so business concepts and rules stay free of presentation and technical details. Patas splits the backend into Evans's four layers: the **User Interface / Presentation Layer** (FastAPI routers, backed by the Next.js UI), a thin **Application Layer** (use-case services managing transactions and events), a pure Python **Domain Layer** (entities, value objects, state machine, and compatibility rules with no FastAPI or SQLAlchemy imports), and an **Infrastructure Layer** (repositories and external gateways for PostgreSQL, R2, SMTP, and Ably).

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| User Interface (Presentation Layer) | [`routers/animals.py`](../patas-backend/src/patas_backend/routers/animals.py), [`routers/adoption.py`](../patas-backend/src/patas_backend/routers/adoption.py), [`routers/conversation.py`](../patas-backend/src/patas_backend/routers/conversation.py), [`routers/internal_emails.py`](../patas-backend/src/patas_backend/routers/internal_emails.py), [`auth/api.py`](../patas-backend/src/patas_backend/auth/api.py) | Exposes the HTTP API to the Next.js UI, validates Pydantic payloads, enforces JWT auth dependencies, and maps domain exceptions to HTTP status codes. |
| Application Layer | [`AnimalService`](../patas-backend/src/patas_backend/services/animals.py), [`AdoptionService`](../patas-backend/src/patas_backend/services/adoption.py), [`ConversationService`](../patas-backend/src/patas_backend/services/conversation.py), [`EventDispatcher`](../patas-backend/src/patas_backend/services/events.py) | Coordinates use cases, database transactions (`session_factory.begin()`), row locking, and domain event dispatching without holding business rules. |
| Domain Layer | [`Animal`](../patas-backend/src/patas_backend/models/animal/animal.py), [`AdoptionApplication`](../patas-backend/src/patas_backend/models/adoption/application.py), [`ApplicationState`](../patas-backend/src/patas_backend/models/adoption/state.py), [`FitGraphStrategy`](../patas-backend/src/patas_backend/models/compatibility/fit_graph_strategy.py) | Pure Python entities, value objects, invariants, and state transitions inside `models/*` (excluding `repository.py`), with zero FastAPI or SQLAlchemy dependencies. |
| Infrastructure Layer | [`AnimalRepository`](../patas-backend/src/patas_backend/models/animal/repository.py), [`AdoptionApplicationRepository`](../patas-backend/src/patas_backend/models/adoption/repository.py), [`PhotoStorage`](../patas-backend/src/patas_backend/services/storage.py), [`R2FileStore`](../patas-backend/src/patas_backend/services/file_store.py), [`SmtpEmailSender`](../patas-backend/src/patas_backend/services/email.py), [`AblyPublisher`](../patas-backend/src/patas_backend/services/live.py) | Provides technical capabilities supporting the upper layers: PostgreSQL persistence via `AsyncSession`, R2 storage, SMTP email, and Ably pub/sub. |

**Illustration:**

[![Backend Layered Architecture pattern](design/other_diagrams/5_7.png)](design/other_diagrams/5_7.png)

#### Consequences and alternatives

Isolating the Domain Layer keeps business rules unit-testable in memory without FastAPI or PostgreSQL, lets HTTP schemas and SQL queries evolve independently, and gives the team a clear structure for new features. The main drawbacks are extra data-passing boilerplate across layers (e.g., the long parameter forwarding noted in Section 6.4) and minor boundary shortcuts where routers read domain objects via `from_domain()` or call infrastructure gateways directly (`PhotoStorage` for presigned uploads and `EmailSender` in `/internal/emails`).

Two alternatives were considered:

- **Transaction Script directly inside FastAPI routers:** Removes the Application and Domain layers for simple CRUD endpoints, but mixes invariants, row locking, and event dispatching into HTTP handlers, hurting reuse and unit testability.
- **Strict Hexagonal (Ports and Adapters) with abstract repository interfaces for every aggregate:** Decouples the Application Layer even from concrete repository classes, but adds an extra interface layer per aggregate when Patas only targets PostgreSQL and tests repositories directly against Postgres.

### 5.8. Swappable email dispatch scheduling - Strategy

#### Problem in context

When [`NotificationEmailer`](../patas-backend/src/patas_backend/services/notification_emails.py#L204-L243) reacts to an after-commit domain event (`NotificationAdded` or `UserSuspended`), delivering the email over SMTP can take several seconds. In production, the HTTP request must return immediately without waiting for the mail server, and any in-flight email tasks must be drained cleanly when the FastAPI app shuts down.

In integration tests using `httpx.ASGITransport`, however, the app lifespan does not run to drain background tasks, and tests assert sent emails right after the HTTP response returns. Running background tasks there would cause race conditions, lost tasks, or fragile sleeps. Putting environment flags or `asyncio.create_task()` calls directly inside `NotificationEmailer` would mix notification-to-email formatting with delivery scheduling.

#### The pattern: selection and implementation

**Pattern and rationale.** We use the **Strategy** pattern (GoF) to isolate how an email is scheduled for delivery behind the [`EmailQueue`](../patas-backend/src/patas_backend/services/email_queue.py#L28-L33) protocol (`put()` and `close()`). [`NotificationEmailer`](../patas-backend/src/patas_backend/services/notification_emails.py#L204-L243) delegates every outgoing message to its injected `_queue` without knowing whether delivery happens asynchronously or inline. In production, [`create_app()`](../patas-backend/src/patas_backend/main.py#L97-L110) selects [`BackgroundEmailQueue`](../patas-backend/src/patas_backend/services/email_queue.py#L36-L60); in integration tests, [`conftest.py`](../patas-backend/tests/conftest.py#L112-L121) injects [`ImmediateEmailQueue`](../patas-backend/src/patas_backend/services/email_queue.py#L63-L74). Both strategies share [`send_logged()`](../patas-backend/src/patas_backend/services/email_queue.py#L20-L25) so delivery failures are logged and never raise.

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| Context | [`NotificationEmailer`](../patas-backend/src/patas_backend/services/notification_emails.py#L204-L243) | Holds `_queue: EmailQueue` and calls `await self._queue.put(message)` on `NotificationAdded` and `UserSuspended` events without knowing the scheduling policy. |
| Strategy (interface) | [`EmailQueue`](../patas-backend/src/patas_backend/services/email_queue.py#L28-L33) | `Protocol` declaring `put(message: EmailMessage)` and `close()`. |
| ConcreteStrategy (production) | [`BackgroundEmailQueue`](../patas-backend/src/patas_backend/services/email_queue.py#L36-L60) | Spawns a tracked `asyncio.Task` per email so `put()` returns immediately, and awaits or cancels pending tasks up to `close_timeout_seconds` in `close()`. |
| ConcreteStrategy (tests) | [`ImmediateEmailQueue`](../patas-backend/src/patas_backend/services/email_queue.py#L63-L74) | Awaits `send_logged()` synchronously inside `put()` so tests observe sent emails immediately, with a no-op `close()`. |
| Wiring / composition root | [`create_app()`](../patas-backend/src/patas_backend/main.py#L83-L110) and [`conftest.py`](../patas-backend/tests/conftest.py#L112-L121) | Selects `BackgroundEmailQueue` by default, calls `await queue.close()` at shutdown, and allows tests to inject `ImmediateEmailQueue`. |

**Illustration:**

[![Email Queue Strategy pattern](design/other_diagrams/5_8.png)](design/other_diagrams/5_8.png)

#### Consequences and alternatives

Strategy keeps `NotificationEmailer` focused on deciding who gets emailed and what the message says, while scheduling, task lifecycle tracking, and shutdown draining stay isolated in `email_queue.py`. Tests stay deterministic with zero sleeps, and adding a future persistent or rate-limited queue only requires a new `EmailQueue` implementation. The main trade-off is an extra abstraction layer and the fact that `ImmediateEmailQueue` is currently used only in tests (though `test_email_queue.py` tests both implementations against the same contract).

Two alternatives were considered:

- **Conditional flag inside `NotificationEmailer` (e.g., `send_in_background: bool`):** Avoids the `EmailQueue` protocol and two small classes, but mixes `asyncio.Task` tracking and shutdown cleanup into `NotificationEmailer` and forces every test or caller to branch on a boolean flag.
- **External task queue (e.g., Celery or RQ with Redis):** Survives process crashes cleanly, but adds a broker, worker process, and deployment overhead that are unnecessary for best-effort email nudges when persistent in-app notifications are already stored in PostgreSQL.

### 5.9. Handling unconfigured live updates without null checks - Special Case (Null Object)

#### Problem in context

Patas pushes real-time notices to connected browser tabs through Ably using `ABLY_API_KEY`. In local development and CI environments, the backend frequently runs without an Ably key configured.

If [`create_app()`](../patas-backend/src/patas_backend/main.py#L66-L70) passed `None` when `ABLY_API_KEY` is absent, [`LiveAnnouncer`](../patas-backend/src/patas_backend/services/live.py#L79-L194) would need `if self._publisher is not None:` checks before publishing in both `notification_added()` and `_tell_both()`, and the shutdown lifespan in [`main.py`](../patas-backend/src/patas_backend/main.py#L85) would need another null check before calling `close()`. Missing a check on any new live event would crash after-commit handlers at runtime.

#### The pattern: selection and implementation

**Pattern and rationale.** We use the **Special Case** pattern from Martin Fowler's *Patterns of Enterprise Application Architecture* (2002, Chapter 18, "Special Case", pp. 496-500), the same non-GoF book approved by the professor for Section 5.3 (also commonly known as the **Null Object** pattern). [`LivePublisher`](../patas-backend/src/patas_backend/services/live.py#L45-L50) defines the publish and close contract. When `ABLY_API_KEY` is unset, [`create_app()`](../patas-backend/src/patas_backend/main.py#L66-L70) instantiates [`NullPublisher`](../patas-backend/src/patas_backend/services/live.py#L53-L60), whose `publish()` and `close()` methods safely do nothing. `LiveAnnouncer` and the app lifespan always interact with a valid `LivePublisher` without branching on `None`.

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| Interface | [`LivePublisher`](../patas-backend/src/patas_backend/services/live.py#L45-L50) | `Protocol` declaring `publish(user_id, name, data)` and `close()`. |
| Real implementation | [`AblyPublisher`](../patas-backend/src/patas_backend/services/live.py#L63-L76) | Wraps Ably's HTTP server client, publishes notices to `user:<user_id>`, and closes the client on shutdown. |
| Special Case (Null Object) | [`NullPublisher`](../patas-backend/src/patas_backend/services/live.py#L53-L60) | Implements `LivePublisher` with no-op `publish()` and `close()` methods so local dev and CI run cleanly without an Ably key. |
| Client | [`LiveAnnouncer`](../patas-backend/src/patas_backend/services/live.py#L79-L194) | Holds a non-optional `_publisher: LivePublisher` and publishes notices in `notification_added()` and `_tell_both()` with zero `None` checks. |
| Selection / wiring | [`create_app()`](../patas-backend/src/patas_backend/main.py#L66-L85) | Chooses `AblyPublisher` if `settings.ably_api_key` is set, otherwise `NullPublisher()`, and calls `await live.close()` unconditionally at shutdown. |

**Illustration:**

[![Live Publisher Special Case (Null Object) pattern](design/other_diagrams/5_9.png)](design/other_diagrams/5_9.png)

#### Consequences and alternatives

Special Case removes all `None` checks from `LiveAnnouncer` and the shutdown lifespan, keeps the type signature non-nullable (`LivePublisher` instead of `LivePublisher | None`), and ensures `LiveAnnouncer`'s database queries and payload formatting still execute during local runs even without Ably. The main drawback is that misconfiguring `ABLY_API_KEY` in staging or production silently falls back to `NullPublisher` instead of failing fast at startup, so deployment checks must verify that `ABLY_API_KEY` is present in live environments.

Two alternatives were considered:

- **Nullable `_publisher: LivePublisher | None` with `if` guards:** Avoids the 8-line `NullPublisher` class, but duplicates null checks across every publish site and shutdown hook, and weakens static type guarantees.
- **Skipping `register_live_handlers()` when `ABLY_API_KEY` is unset:** Avoids running `LiveAnnouncer` when unconfigured, but creates conditional event wiring in `create_app()`, still leaves `live.close()` conditional in `lifespan`, and skips exercising `LiveAnnouncer` queries during local development.

### 5.10. Immutable compatibility evaluations - Value Object

#### Problem in context

When the Matchmaker evaluates how well an animal fits an adopter (either for a signed-in user or a visitor preview), the backend produces a score together with the reasons behind it and whether the animal is compatible. This evaluation has no database identity of its own: two evaluations with the same score, compatibility flag, and reasons mean the exact same thing.

It also carries strict invariants: `score` must stay between `0` and `100`, and an incompatible result must have `score == 0` with at least one reason explaining why. Returning a plain dictionary or a mutable object from scoring strategies would let callers construct invalid states (such as an incompatible match with a non-zero score) or mutate the result after validation as it moves through services and HTTP responses.

#### The pattern: selection and implementation

**Pattern and rationale.** We use the **Value Object** pattern from Martin Fowler's *Patterns of Enterprise Application Architecture* (2002, Chapter 18, "Value Object", pp. 486-488) and Eric Evans's *Domain-Driven Design* (2003, Chapter 5, "Value Objects", pp. 97-104), both non-GoF books approved by the professor (Sections 5.3 and 5.7). [`CompatibilityResult`](../patas-backend/src/patas_backend/models/compatibility/result.py#L12-L40) and each [`Reason`](../patas-backend/src/patas_backend/models/compatibility/reason.py#L11-L16) inside it are modeled as `@dataclass(frozen=True)` classes with no identity field and value-based equality. `CompatibilityResult` stores `reasons` as an immutable `tuple[Reason, ...]`, enforces its invariants in `__post_init__()` (raising `InvalidCompatibilityResult` on any violation), and offers `scored()` and `excluded()` class methods for safe creation.

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| Value Object | [`CompatibilityResult`](../patas-backend/src/patas_backend/models/compatibility/result.py#L12-L40) | Frozen dataclass holding `score`, `reasons`, and `is_compatible`. `__post_init__()` enforces `0 <= score <= 100` and incompatible-result rules; `scored()` rounds and clamps raw scores, while `excluded()` builds an incompatible result with score `0`. |
| Composed Value Object | [`Reason`](../patas-backend/src/patas_backend/models/compatibility/reason.py#L11-L16) and [`ReasonKind`](../patas-backend/src/patas_backend/models/compatibility/reason.py#L5-L8) | Frozen dataclass pairing an explanation `text` with a `ReasonKind` (`STRENGTH`, `CONCERN`, `UNKNOWN`), stored inside `CompatibilityResult.reasons` as a tuple so the collection cannot be mutated. |
| Producer | [`FitGraphStrategy.evaluate()`](../patas-backend/src/patas_backend/models/compatibility/fit_graph_strategy.py#L32-L45) | Builds results exclusively through `CompatibilityResult.excluded()` and `CompatibilityResult.scored()`. |
| Consumers | [`CompatibilityService`](../patas-backend/src/patas_backend/services/compatibility.py#L44-L65) and [`CompatibilityResponse.from_domain()`](../patas-backend/src/patas_backend/routers/compatibility.py#L31-L46) | Pass and serialize the immutable value object across service and HTTP boundaries without defensive copying or re-validation. |

**Illustration:**

[![CompatibilityResult and Reason Value Objects](design/other_diagrams/5_10.png)](design/other_diagrams/5_10.png)

#### Consequences and alternatives

Modeling `CompatibilityResult` and `Reason` as Value Objects guarantees that invalid scores or unexplained exclusions cannot exist in memory, prevents aliasing bugs when results are ranked or shared between services and serializers, and makes tests concise because equality compares values directly (`assert result == CompatibilityResult(...)`). The trade-off is maintaining two small immutable classes and explicitly converting `reasons` to a `list[ReasonResponse]` at the HTTP boundary in `CompatibilityResponse.from_domain()`.

Two alternatives were considered:

- **Plain dictionaries or tuples (e.g., `dict[str, Any]`):** Requires no extra classes, but loses static type checking, forces callers to rely on string keys, and lets malformed or mutated payloads pass silently between scoring and serialization.
- **Mutable dataclasses validated only in `FitGraphStrategy`:** Allows in-place updates, but breaks invariants as soon as any caller mutates `score`, `is_compatible`, or `reasons` after construction, or builds a result directly in tests without going through the strategy.

## 6. Existing code smells and possible refactorings

### 6.1. Feature Envy: adoption-request action placed in the animal-detail route

**Location and evidence.**

This is a **Feature Envy** smell in [`requestToAdoptAction()`](../patas-frontend/src/app/animals/%5Bid%5D/actions.ts#L44-L61). Although it lives in the animal-detail route's `actions.ts` alongside compatibility actions (`fitAction`, `visitorFitAction`), it does not use any compatibility helpers. Instead, it calls [`requestToAdopt()`](../patas-frontend/src/lib/adoption-api.ts) and uses `REQUEST_MESSAGES` from [`adoption.ts`](../patas-frontend/src/lib/adoption.ts). Every other adoption-request server action (`withdrawRequestAction`, `answerRequestAction`, `confirmHandoverAction`, `setHandoverItemAction`) already lives in [`app/requests/actions.ts`](../patas-frontend/src/app/requests/actions.ts#L46-L150). As a result, [`matchmaker/page.tsx`](../patas-frontend/src/app/matchmaker/page.tsx#L25) has to import from `@/app/animals/[id]/actions`, and [`adoption-section.tsx`](../patas-frontend/src/components/adoption/adoption-section.tsx#L4-L5) splits its adoption imports across both `@/app/animals/[id]/actions` and `@/app/requests/actions`.

**Design consequences.**

Placing a shared adoption action inside a specific route couples the Matchmaker page to the animal-detail route. Moving or renaming the `/animals/[id]` route segment breaks Matchmaker imports, and developers looking for adoption-request actions have to check two separate route files instead of one cohesive module.

**Possible refactoring.**

Apply **Move Function** to move `requestToAdoptAction()` from [`app/animals/[id]/actions.ts`](../patas-frontend/src/app/animals/%5Bid%5D/actions.ts#L44-L61) into [`app/requests/actions.ts`](../patas-frontend/src/app/requests/actions.ts), and update the imports in [`matchmaker/page.tsx`](../patas-frontend/src/app/matchmaker/page.tsx#L25) and [`adoption-section.tsx`](../patas-frontend/src/components/adoption/adoption-section.tsx#L4).

- **Expected improvement:** Removes the cross-route dependency from Matchmaker to `/animals/[id]` and groups all adoption-request server actions in one place.
- **Risks and trade-offs:** Low risk, as it is a pure relocation with no business-logic change. The only detail to preserve is that Next.js `"use server"` exports must remain in a server-action module and keep revalidating `/animals/${animalId}` on success (and optionally `/requests` if needed).
- **Behavior to preserve and verification:** Submitting [`RequestForm`](../patas-frontend/src/components/adoption/request-form.tsx#L31-L75) from both `/animals/[id]` and `/matchmaker` must keep returning the same `RequestOutcome` union and refreshing the animal detail page on success. Existing unit tests in [`adoption.test.ts`](../patas-frontend/tests/unit/lib/adoption.test.ts) and [`adoption-api.test.ts`](../patas-frontend/tests/unit/lib/adoption-api.test.ts), combined with a test on `requestToAdoptAction()` verifying invalid-input handling and `revalidatePath` calls, confirm no regression.

**Implementation status.**

Not implemented yet.

### 6.2. Data Clumps: Matchmaker answers repeated across models and JSONB storage

**Location and evidence.**

This is a **Data Clumps** smell across [`MatchmakerAnswers`](../patas-backend/src/patas_backend/models/matchmaker_profile/matchmaker_profile.py#L48-L75) and [`ProfileSnapshot`](../patas-backend/src/patas_backend/models/adoption/profile_snapshot.py#L8-L59). While [`MatchmakerProfile`](../patas-backend/src/patas_backend/models/matchmaker_profile/matchmaker_profile.py#L78-L96) already inherits from `MatchmakerAnswers`, `ProfileSnapshot` re-declares the exact same seven lifestyle fields (`housing`, `activity`, `time_away`, `experience`, `has_children`, `has_dogs`, `has_cats`) instead of composing `MatchmakerAnswers`. [`ProfileSnapshot.of()`](../patas-backend/src/patas_backend/models/adoption/profile_snapshot.py#L25-L35) copies all seven fields one by one from `MatchmakerProfile`, and [`to_json()` / `from_json()`](../patas-backend/src/patas_backend/models/adoption/profile_snapshot.py#L37-L59) serialize and parse those seven keys into a raw `dict[str, str | bool]` stored in PostgreSQL's `jsonb` column on each application.

**Design consequences.**

Any time a lifestyle question is added, renamed, or changed in the Matchmaker quiz, both `MatchmakerAnswers` and `ProfileSnapshot` (plus its copy and JSON conversion methods) must be updated in lockstep. In addition, storing each snapshot as an untyped `jsonb` dictionary couples application persistence to hardcoded JSON key strings and makes cross-application querying or tracing profile edits over time harder.

**Possible refactoring.**

Apply **Extract Class** (composition) and, if history tracking is later required, **Replace Primitive with Object**:

1. **Extract Class / composition in the domain model:** Make the shared seven-field `MatchmakerAnswers` dataclass immutable and compose it inside `ProfileSnapshot` (e.g., `ProfileSnapshot` holding an immutable `answers: MatchmakerAnswers`) instead of re-declaring all seven attributes and copying them field-by-field.
2. **Replace Primitive with Object (longer-term persistence option):** Replace the raw JSONB dictionary per application with a structured profile-history model (an append-only history of `MatchmakerProfile` changes, or versioned profile rows) so submitted answers can be queried and audited directly in SQL.

- **Expected improvement:** Eliminates duplicate field declarations between `MatchmakerAnswers` and `ProfileSnapshot`, reducing the chance of schema drift when quiz questions evolve.
- **Risks and trade-offs:** Composing `MatchmakerAnswers` inside `ProfileSnapshot` is low risk, though `MatchmakerAnswers` must be frozen (or copied defensively) so a snapshot stays immutable after later profile edits. Replacing JSONB snapshots with an append-only change log adds schema and query complexity, so keeping immutable JSONB snapshots is simpler until auditing or history replay becomes a real requirement.
- **Behavior to preserve and verification:** A snapshot must still capture all seven answers at submission time, remain immutable after later profile edits, round-trip cleanly to storage, and never copy the adopter's private `district` (US-29). Existing tests in [`test_profile_snapshot.py`](../patas-backend/tests/unit/models/adoption/test_profile_snapshot.py#L38-L70), [`test_matchmaker_profile.py`](../patas-backend/tests/unit/models/matchmaker_profile/test_matchmaker_profile.py), and [`test_adoption_requests.py`](../patas-backend/tests/integration/adoption/test_adoption_requests.py) directly verify these invariants.

**Implementation status.**

Not implemented yet; `ProfileSnapshot` remains a standalone frozen dataclass serialized to `jsonb`.

### 6.3. Duplicated Code: repeated input validation in Next.js server actions

**Location and evidence.**

This is a **Duplicated Code** smell across two frontend server-action files:

- In [`app/animals/[id]/actions.ts`](../patas-frontend/src/app/animals/%5Bid%5D/actions.ts#L13-L41), `fitAction()` (lines 17-23) and `visitorFitAction()` (lines 33-39) repeat the exact same `typeof animalId !== "string" || !isMode(mode)` check and identical `"unavailable"` failure object.
- In [`app/matchmaker/actions.ts`](../patas-frontend/src/app/matchmaker/actions.ts#L33-L34) and lines [80-109](../patas-frontend/src/app/matchmaker/actions.ts#L80-L109), `recordSwipeAction()` (lines 84-94) and `removeSavedAnimalAction()` (lines 101-107) repeat the `typeof animalId !== "string" || !UUID_PATTERN.test(animalId)` check and identical `"not-found"` failure object.

**Design consequences.**

Duplicated guards mean validation rules and error payloads have to be updated in multiple actions whenever input rules change (for example, adding a UUID check to `fitAction()` and `visitorFitAction()` to match `matchmaker/actions.ts`). Over time, actions can drift and validate the same `animalId` parameter inconsistently.

**Possible refactoring.**

Apply **Extract Function** to introduce small, focused validation helpers:

- Extract a helper such as `isValidFitInput(animalId, mode)` (and a shared `INVALID_FIT_OUTCOME` constant) in [`app/animals/[id]/actions.ts`](../patas-frontend/src/app/animals/%5Bid%5D/actions.ts).
- Extract `isUuid(value)` into a shared utility (or helper inside [`app/matchmaker/actions.ts`](../patas-frontend/src/app/matchmaker/actions.ts)) so `recordSwipeAction()`, `removeSavedAnimalAction()`, and other `animalId`-taking actions reuse one UUID check.

- **Expected improvement:** Centralizes input guards and error payloads so each server action stays short and consistent while keeping its own public signature and API call.
- **Risks and trade-offs:** Very low risk. The main trade-off is avoiding over-abstraction: because `fitAction` returns `"unavailable"` while swipe actions return `"not-found"`, the extracted helpers should validate inputs without forcing unrelated actions to share the same error type.
- **Behavior to preserve and verification:** Invalid `animalId`, `mode`, or `disposition` inputs must still be rejected before calling the backend API and return the exact same `FitOutcome` or `SwipeOutcome` error objects. Existing tests in [`compatibility.test.ts`](../patas-frontend/tests/unit/lib/compatibility.test.ts) and [`matchmaker-swipes.test.ts`](../patas-frontend/tests/unit/lib/matchmaker-swipes.test.ts), plus targeted unit tests on the extracted validators and actions, verify that valid and malformed inputs behave identically.

**Implementation status.**

Not implemented yet; planned as a small cleanup when those server-action files are next modified.

### 6.4. Long Parameter List: publishing and editing an animal across layers

**Location and evidence.**

This is a **Long Parameter List** smell across four backend methods that pass the same 22 listing fields verbatim from router to service to domain model:

- [`Animal.publish()`](../patas-backend/src/patas_backend/models/animal/animal.py#L128-L185) takes 25 parameters (excluding `cls`), and [`Animal.edit()`](../patas-backend/src/patas_backend/models/animal/animal.py#L203-L263) takes 23 parameters (excluding `self`).
- [`AnimalService.publish()`](../patas-backend/src/patas_backend/services/animals.py#L34-L94) takes 23 parameters (excluding `self`), and [`AnimalService.edit()`](../patas-backend/src/patas_backend/services/animals.py#L117-L177) takes 24 parameters (excluding `self`).
- In [`routers/animals.py`](../patas-backend/src/patas_backend/routers/animals.py#L344-L432), both `edit_animal()` (lines 354-379) and `publish_animal()` (lines 403-427) unpack all 22 fields from the Pydantic request body and forward them one by one into `AnimalService`, which forwards them one by one again into `Animal`.

**Design consequences.**

Every time an animal listing attribute is added, renamed, or removed, developers must update six signatures and call sites across `routers/animals.py`, `services/animals.py`, and `models/animal/animal.py`, plus test helpers. The long keyword lists add boilerplate without adding clarity, and forgetting to forward one optional field silently clears or drops that value on publish or edit.

**Possible refactoring.**

Apply **Introduce Parameter Object** to define an immutable value object (for example, `AnimalListingData` or `AnimalDetails`) holding the 22 listing fields:

1. Construct `AnimalListingData` once at the HTTP boundary from `PublishAnimalRequest` / `EditAnimalRequest` in [`routers/animals.py`](../patas-backend/src/patas_backend/routers/animals.py#L344-L432).
2. Update [`AnimalService.publish()`](../patas-backend/src/patas_backend/services/animals.py#L34-L94) and [`AnimalService.edit()`](../patas-backend/src/patas_backend/services/animals.py#L117-L177) to accept `details: AnimalListingData` instead of 22 individual keyword arguments.
3. Update [`Animal.publish()`](../patas-backend/src/patas_backend/models/animal/animal.py#L128-L185) and [`Animal.edit()`](../patas-backend/src/patas_backend/models/animal/animal.py#L203-L263) to accept the same parameter object.

- **Expected improvement:** Cuts each method signature from 23-25 parameters down to 2-4, eliminates repetitive field-by-field forwarding across three layers, and makes future listing-field changes much less error-prone.
- **Risks and trade-offs:** Adds one small dataclass and requires updating direct test calls to `Animal.publish()` and `Animal.edit()`. It also leaves `Animal`'s own 30-field structure unchanged unless combined with the class extraction in Section 6.5.
- **Behavior to preserve and verification:** Publishing and full-replacement editing must keep enforcing all domain invariants (`InvalidAnimal`, `AnimalUnauthorized`), leaving the animal untouched when `edit()` fails validation, and clearing omitted optional fields. Existing tests in [`test_animal.py`](../patas-backend/tests/unit/models/animal/test_animal.py), [`test_animals_endpoint.py`](../patas-backend/tests/integration/api/test_animals_endpoint.py), and [`test_animal_repository.py`](../patas-backend/tests/integration/models/test_animal_repository.py) verify these behaviors end to end.

**Implementation status.**

Not implemented yet.

### 6.5. Large Class: `Animal` mixing listing data, traits, moderation, and owner metadata

**Location and evidence.**

This is a **Large Class** smell in [`Animal`](../patas-backend/src/patas_backend/models/animal/animal.py#L75-L350). The dataclass spans 276 lines and holds 30 fields (lines 77-106) covering five distinct concerns:

1. **Core identity and listing details (12 fields):** `id`, `owner_id`, `name`, `species`, `age_in_months`, `sex`, `is_neutered`, `district`, `size`, `special_care_notes`, `other_details`, and `photo_urls`.
2. **Read-only joined owner metadata (3 fields):** `owner_name`, `owner_username`, and `owner_is_suspended` (lines 81-83), populated from `patas.users` on read queries.
3. **Admin moderation state (2 fields + method):** `is_removed_by_admin`, `admin_removal_reason` (lines 86-87), and `remove_by_admin()` (lines 301-310).
4. **Adoption lifecycle (1 field + 6 methods):** `adoption_status` (line 85) plus `reserve()`, `release()`, `mark_adopted()`, `ensure_open_to_requests()`, `unpublish()`, and `republish()` (lines 265-299, 317-345).
5. **Matchmaker lifestyle traits (12 fields):** `activity_level`, `space_requirement`, `shedding`, `grooming_needs`, `behaves_well_with_children`, `behaves_well_with_dogs`, `behaves_well_with_cats`, `behaves_well_with_other_animals`, `training_needs`, `tolerance_for_time_alone`, `noise_level`, and `suitable_for_first_time_owners` (lines 92-103).

[`Animal.__post_init__()`](../patas-backend/src/patas_backend/models/animal/animal.py#L108-L125) mixes listing validation with moderation invariants, and [`Animal.match_profile()`](../patas-backend/src/patas_backend/models/animal/animal.py#L347-L350) already has to project the trait fields out into [`AnimalMatchProfile`](../patas-backend/src/patas_backend/models/animal/match_profile.py#L61-L102), showing that a natural cohesion boundary already exists.

**Design consequences.**

Because `Animal` bundles five independent reasons to change, edits to Matchmaker traits, admin moderation rules, owner display fields, or adoption transitions all modify the same class. Mixing read-only joined owner fields (`owner_name`, `owner_username`, `owner_is_suspended`) into the write aggregate also blurs which fields are persisted to `patas.animals` versus joined at query time, making the class harder to read, test, and evolve safely.

**Possible refactoring.**

Apply **Extract Class** to group cohesive subsets of fields and invariants into smaller value objects composed inside `Animal`:

1. Extract the 12 lifestyle/compatibility fields into a frozen `AnimalTraits` value object (which can directly produce `AnimalMatchProfile`).
2. Extract `is_removed_by_admin` and `admin_removal_reason` (plus their validation rule) into a `ModerationState` value object.
3. Extract `owner_name`, `owner_username`, and `owner_is_suspended` into an `OwnerSummary` read-side object (or separate read DTO) so the write aggregate only holds `owner_id`.

- **Expected improvement:** Gives `Animal` a smaller, clearer surface focused on identity and adoption lifecycle, isolates moderation and trait invariants in their own cohesive classes, and makes the boundary between stored animal data and joined owner metadata explicit.
- **Risks and trade-offs:** Introduces nested attribute access (e.g., `animal.traits.activity_level`), which requires updating [`AnimalRepository`](../patas-backend/src/patas_backend/models/animal/repository.py#L245-L385), [`AnimalResponse.from_domain()`](../patas-backend/src/patas_backend/routers/animals.py#L164-L199), and the `dataclasses.replace()` logic in [`Animal.edit()`](../patas-backend/src/patas_backend/models/animal/animal.py#L235-L263). Extracting too aggressively all at once could add boilerplate, so starting with `AnimalTraits` and `ModerationState` gives the best return.
- **Behavior to preserve and verification:** All invariants in `__post_init__()`, all adoption status transitions, `is_published` visibility rules, `AnimalMatchProfile` projection, and the JSON shape of `AnimalResponse` must remain unchanged. Existing tests in [`test_animal.py`](../patas-backend/tests/unit/models/animal/test_animal.py), [`test_animal_match_profile.py`](../patas-backend/tests/unit/models/animal/test_animal_match_profile.py), [`test_animal_repository.py`](../patas-backend/tests/integration/models/test_animal_repository.py), and [`test_animals_endpoint.py`](../patas-backend/tests/integration/api/test_animals_endpoint.py) verify these rules.

**Implementation status.**

Not implemented yet.

### 6.6. Long Function: application composition root in `create_app()`

**Location and evidence.**

This is a **Long Function** smell in [`create_app()`](../patas-backend/src/patas_backend/main.py#L54-L132). In 79 lines, this single function performs six distinct setup responsibilities:

1. Creating the SQLAlchemy async engine and choosing `AblyPublisher` vs `NullPublisher` (lines 66-71).
2. Defining an inline `lifespan()` async context manager that runs Alembic migrations on startup and shuts down `queue`, `live`, and `engine` on exit (lines 73-89).
3. Instantiating `FastAPI` and populating `app.state` with settings, rate limiter (`RateLimiter`), engine, session factory, email sender, email queue, and file store (lines 91-98).
4. Creating `EventDispatcher` and registering five groups of domain event handlers in order (lines 101-112).
5. Configuring `JwtVerifier` with `RemoteJwksKeyProvider` (lines 113-117).
6. Mounting all 12 HTTP routers (lines 119-130).

As a concrete sign of tangled scope, the nested `lifespan()` function at line 87 closes over `queue`, even though `queue` is not assigned until line 97.

**Design consequences.**

Mixing low-level infrastructure setup (Alembic config, DB engine, email queue, file store, Ably) with domain event wiring and HTTP router registration in one block makes startup logic harder to scan and change safely. The forward-referenced `queue` closure is fragile if lines are reordered, and testing one part of startup wiring (such as handler registration order or lifespan shutdown order) requires booting the entire application factory.

**Possible refactoring.**

Apply **Extract Function** to break `create_app()` into focused private helpers inside [`main.py`](../patas-backend/src/patas_backend/main.py#L54-L132):

1. Extract `_build_lifespan(settings, queue, live, engine)` so the lifecycle context manager receives its dependencies explicitly instead of capturing variables defined later.
2. Extract `_build_dispatcher(session_factory, live, queue, settings)` to group the five event-handler registrations and keep their required ordering self-contained.
3. Extract `_build_verifier(settings, key_provider)` and `_register_routers(app)` so `create_app()` reads as a short, top-level composition root.

- **Expected improvement:** Removes the forward-referenced closure on `queue`, lets readers understand application assembly at a glance, and allows each setup concern to be modified or tested independently.
- **Risks and trade-offs:** Very low risk, since all helpers stay private to `main.py` and the public `create_app(...)` signature and test seams remain unchanged. Over-splitting into tiny one-line helpers should be avoided; four cohesive helpers match the natural startup phases.
- **Behavior to preserve and verification:** Alembic migrations must still run inside the server's event loop before serving requests, shutdown must keep the exact order `queue.close()` -> `live.close()` -> `engine.dispose()` so in-flight emails finish first, and consistency event handlers must remain registered before timeline and notification handlers. [`test_startup.py`](../patas-backend/tests/integration/auth/test_startup.py#L16-L34) verifies the startup migration lifespan, and the integration test suites (such as [`test_animals_endpoint.py`](../patas-backend/tests/integration/api/test_animals_endpoint.py) and [`test_notifications_endpoint.py`](../patas-backend/tests/integration/notifications/test_notifications_endpoint.py)) verify full router and event wiring.

**Implementation status.**

Not implemented yet.

### 6.7. Middle Man: thin pass-through in `MatchmakerProfileService`

**Location and evidence.**

This is a **Middle Man** smell in [`MatchmakerProfileService`](../patas-backend/src/patas_backend/services/matchmaker_profile.py#L13-L58). All three methods in the class open a database session and delegate straight to a matching method on [`MatchmakerProfileRepository`](../patas-backend/src/patas_backend/models/matchmaker_profile/repository.py#L46-L97):

- [`get()`](../patas-backend/src/patas_backend/services/matchmaker_profile.py#L19-L22) opens a session and returns `MatchmakerProfileRepository(session).get(user.id)`.
- [`save()`](../patas-backend/src/patas_backend/services/matchmaker_profile.py#L24-L53) forwards eight keyword arguments directly into `MatchmakerProfile(...)` and calls `MatchmakerProfileRepository(session).save(profile)`.
- [`delete()`](../patas-backend/src/patas_backend/services/matchmaker_profile.py#L55-L58) opens a transaction and calls `MatchmakerProfileRepository(session).delete(user.id)`.

Unlike `AdoptionService` or `ConversationService`, `MatchmakerProfileService` has no cross-aggregate orchestration, row locking, or domain event dispatching, and its only caller is [`routers/matchmaker_profile.py`](../patas-backend/src/patas_backend/routers/matchmaker_profile.py#L58-L105).

**Design consequences.**

When a Matchmaker profile field is added or renamed, developers have to update the parameter list and constructor forwarding inside `MatchmakerProfileService.save()` (lines 24-50) in addition to the router schemas, domain model, and repository, even though the service enforces no rules of its own. Readers tracing `/me/matchmaker-profile` also have to step through an extra class that mirrors the repository's three-method interface.

**Possible refactoring.**

Apply **Remove Middle Man** (or **Inline Class**):

1. In [`routers/matchmaker_profile.py`](../patas-backend/src/patas_backend/routers/matchmaker_profile.py#L58-L105), construct `MatchmakerProfile` directly in `save_matchmaker_profile()` and call [`MatchmakerProfileRepository`](../patas-backend/src/patas_backend/models/matchmaker_profile/repository.py#L46-L97) through a small FastAPI session/transaction dependency.
2. Delete [`services/matchmaker_profile.py`](../patas-backend/src/patas_backend/services/matchmaker_profile.py).

- **Expected improvement:** Removes a 58-line pass-through class and eliminates one redundant place where all eight profile fields must be declared and forwarded.
- **Risks and trade-offs:** Removing the service creates an exception to the backend's uniform `Routers -> Services -> Repositories` layering (Section 5.7) and puts session/transaction boundaries into the router. If saving or deleting a profile later needs side effects (such as emitting domain events or invalidating cached matches), the service class would have to be brought back. Keeping `MatchmakerProfileService` is therefore a defensible trade-off if consistent layering across all endpoints is prioritized over removing one small wrapper.
- **Behavior to preserve and verification:** `GET`, `PUT`, and `DELETE /me/matchmaker-profile` must continue to act strictly on the authenticated user's own profile, construct and validate `MatchmakerProfile` before opening a write transaction, return `404` on `GET` when no profile exists, and keep `DELETE` idempotent (`204`). Existing tests in [`test_matchmaker_profile_endpoint.py`](../patas-backend/tests/integration/api/test_matchmaker_profile_endpoint.py), [`test_matchmaker_profile_repository.py`](../patas-backend/tests/integration/models/test_matchmaker_profile_repository.py), and [`test_matchmaker_profile.py`](../patas-backend/tests/unit/models/matchmaker_profile/test_matchmaker_profile.py) verify these behaviors.

**Implementation status.**

Not implemented yet.

### 6.8. Insider Trading: adoption state classes mutating `AdoptionApplication` internals directly

**Location and evidence.**

This is an **Insider Trading** smell between the `ApplicationState` hierarchy in [`models/adoption/state.py`](../patas-backend/src/patas_backend/models/adoption/state.py#L30-L292) and [`AdoptionApplication`](../patas-backend/src/patas_backend/models/adoption/application.py#L48-L75). Across [`ApplicationState.remove_by_admin()`](../patas-backend/src/patas_backend/models/adoption/state.py#L68-L78), [`_ActiveState`](../patas-backend/src/patas_backend/models/adoption/state.py#L123-L170), [`OpenState`](../patas-backend/src/patas_backend/models/adoption/state.py#L173-L188), and [`AcceptedState`](../patas-backend/src/patas_backend/models/adoption/state.py#L191-L292), the state classes directly read and overwrite seven internal fields on `AdoptionApplication` (`app.owner_note`, `app.accepted_at`, `app.handover_checked`, `app.owner_confirmed_at`, `app.applicant_confirmed_at`, `app.is_removed_by_admin`, `app.admin_removal_reason`) and call its private helpers [`_become()`](../patas-backend/src/patas_backend/models/adoption/application.py#L249-L252) and [`_record()`](../patas-backend/src/patas_backend/models/adoption/application.py#L254-L256).

**Design consequences.**

Even though the State pattern (Section 5.2) intentionally co-locates state classes and `AdoptionApplication` in the same package, mutating raw attributes directly across two modules weakens encapsulation. Renaming a field, changing how handover confirmations or checklist items are stored, or adding a new invariant (such as validating `admin_removal_reason` alongside `is_removed_by_admin`) forces edits across multiple state subclasses and risks partial updates that forget to emit the matching domain event.

**Possible refactoring.**

Apply **Encapsulate Variable** and **Move Function** to narrow the seam between `AdoptionApplication` and its states:

1. Add focused package-internal mutation methods on [`AdoptionApplication`](../patas-backend/src/patas_backend/models/adoption/application.py#L48-L75) (for example, `_mark_accepted(note, at)`, `_set_owner_note(note)`, `_update_handover_item(item, checked)`, `_record_handover_confirmation(by_owner, at)`, and `_mark_removed_by_admin(reason, *, close: bool)`).
2. Update [`models/adoption/state.py`](../patas-backend/src/patas_backend/models/adoption/state.py#L30-L292) to call those helpers instead of assigning fields on `app` directly, keeping each state responsible only for deciding *what* is allowed and *which* transition occurs.

- **Expected improvement:** Keeps all field mutations and paired event emissions centralized inside `AdoptionApplication`, making future states safer to add and internal field representations easier to change.
- **Risks and trade-offs:** Because `ApplicationState` and `AdoptionApplication` live in the same package and always evolve together, wrapping every field in trivial one-line setters would add boilerplate without real gain. The refactoring is only worthwhile if each helper groups a cohesive state change (updating fields and emitting the matching event together).
- **Behavior to preserve and verification:** Every allowed and refused lifecycle transition, handover confirmation sequence, checklist update, admin removal rule, and emitted `DomainEvent` must stay identical. Existing tests in [`test_application.py`](../patas-backend/tests/unit/models/adoption/test_application.py), [`test_answering_requests.py`](../patas-backend/tests/integration/adoption/test_answering_requests.py), and [`test_handover_checklist_endpoint.py`](../patas-backend/tests/integration/adoption/test_handover_checklist_endpoint.py) verify all transitions and events.

**Implementation status.**

Not implemented yet.

### 6.9. Divergent Change: `reports-api.ts` mixing user reporting, admin checks, moderation queues, and user suspension

**Location and evidence.**

This is a **Divergent Change** smell in [`reports-api.ts`](../patas-frontend/src/lib/reports-api.ts#L1-L753). This single 753-line client module groups four unrelated responsibilities and API areas:

1. **Regular-user report submission:** [`submitReport()`](../patas-frontend/src/lib/reports-api.ts#L150-L201) and [`getActiveReportTargets()`](../patas-frontend/src/lib/reports-api.ts#L203-L219), imported by user-facing pages such as [`animals/[id]/page.tsx`](../patas-frontend/src/app/animals/%5Bid%5D/page.tsx#L17) and [`app/reports/actions.ts`](../patas-frontend/src/app/reports/actions.ts#L5).
2. **Platform-admin status check:** [`getPlatformAdminStatus()`](../patas-frontend/src/lib/reports-api.ts#L221-L243), which calls `GET /me` and is imported by [`site-header.tsx`](../patas-frontend/src/components/site-header.tsx#L6).
3. **Admin moderation queues:** listing, request, and message report queries, dismissals, removals, and attachment downloads in lines [245-477](../patas-frontend/src/lib/reports-api.ts#L245-L477) and [536-553](../patas-frontend/src/lib/reports-api.ts#L536-L553), plus runtime type guards in lines [602-753](../patas-frontend/src/lib/reports-api.ts#L602-L753).
4. **Admin user management:** [`getAdminUserReportCounts()`](../patas-frontend/src/lib/reports-api.ts#L479-L492) and [`suspendAdminUser()`](../patas-frontend/src/lib/reports-api.ts#L494-L534).

**Design consequences.**

Four separate feature areas (user reporting UI, header navigation admin detection, moderation review tabs, and user suspension) all require editing the same file. Unrelated changes create unnecessary merge conflicts, force developers to navigate hundreds of lines of admin parsers when touching regular-user reporting, and couple `site-header.tsx` to the moderation API file just to read `is_platform_admin` from `/me`.

**Possible refactoring.**

Apply **Move Function** (with **Extract Function** for a shared admin HTTP helper) to split [`reports-api.ts`](../patas-frontend/src/lib/reports-api.ts#L1-L753) along its reasons to change:

1. Keep regular-user reporting (`submitReport`, `getActiveReportTargets`, and `isActiveReportTargets`) in `reports-api.ts`.
2. Move `getPlatformAdminStatus()` into the user/profile API module that handles `/me` calls, and update [`site-header.tsx`](../patas-frontend/src/components/site-header.tsx#L6).
3. Move admin moderation functions and response guards into `admin-reports-api.ts`, and admin user endpoints (`getAdminUserReportCounts`, `suspendAdminUser`) into `admin-users-api.ts`, sharing `AdminReportsApiError` and `getAdminReportsJson()` from a small helper module.

- **Expected improvement:** Isolates each axis of change into a short, cohesive module and removes the unrelated dependency from `site-header.tsx` and regular user pages onto admin moderation code.
- **Risks and trade-offs:** Low risk, as it is a structural module split. The trade-off is updating imports across nine callers and avoiding circular imports around `AdminReportsApiError` and `isRecord()`.
- **Behavior to preserve and verification:** Every fetch path, bearer header, status-code mapping, `AdminReportsApiError` detail extraction, and runtime payload guard must remain unchanged. Existing unit tests in [`reports-api.test.ts`](../patas-frontend/tests/unit/lib/reports-api.test.ts) and [`admin-reports.test.ts`](../patas-frontend/tests/unit/lib/admin-reports.test.ts) cover all 18 exported functions and error branches.

**Implementation status.**

Not implemented yet.

### 6.10. Primitive Obsession: untyped dictionaries for admin moderation queries

**Location and evidence.**

This is a **Primitive Obsession** smell across the admin moderation read path in three backend layers:

- In [`ReportRepository`](../patas-backend/src/patas_backend/models/report/repository.py#L476-L604), all six admin query methods (`pending_listing_reports()`, `pending_listing_report()`, `pending_request_reports()`, `pending_request_report()`, `pending_message_reports()`, and `pending_message_report()`) plus [`_reported_user_dict()`](../patas-backend/src/patas_backend/models/report/repository.py#L353-L358) return untyped `dict[str, Any]` payloads with nested `"reporter"` and `"reported_user"` dictionaries. By contrast, sibling queries immediately below them in the same class already return typed dataclasses ([`pending_message_file()`](../patas-backend/src/patas_backend/models/report/repository.py#L606-L644) returns `MessageView` and `user_report_counts()` returns `UserReportCounts`).
- In [`ReportService`](../patas-backend/src/patas_backend/services/reports.py#L79-L85) and lines [200-222](../patas-backend/src/patas_backend/services/reports.py#L200-L222), those same six methods expose inconsistent raw dictionary types (`dict[str, object]` vs. `dict[str, Any]`). In `pending_message_report()`, the service has to rebuild the dictionary by filtering out the string key `"messages"` and mapping each `MessageView` into another raw `dict[str, object]` via [`_message_response()`](../patas-backend/src/patas_backend/services/reports.py#L290-L311).
- In [`routers/reports.py`](../patas-backend/src/patas_backend/routers/reports.py#L269-L297), lines [338-366](../patas-backend/src/patas_backend/routers/reports.py#L338-L366), and lines [415-443](../patas-backend/src/patas_backend/routers/reports.py#L415-L443), all six admin GET endpoints unpack those untyped dictionaries with `**report` directly into Pydantic response models (`ListingReportSummaryResponse`, `ListingReportDetailResponse`, `RequestReportResponse`, `MessageReportSummaryResponse`, and `MessageReportDetailResponse`).

**Design consequences.**

Passing raw string-keyed dictionaries across repository, service, and router boundaries defeats static type checking (`mypy` cannot verify key names or value types across `**report`). Renaming or dropping a key in `ReportRepository` or `ReportService._message_response()` fails silently until runtime, when Pydantic raises a validation error. It also couples `ReportRepository` directly to HTTP response key names (such as `"display_name"` instead of the database column `"name"`), blurs the boundary between persistence and API serialization, and forces `ReportService` to manipulate raw dictionary keys like `"messages"` instead of typed fields.

**Possible refactoring.**

Apply **Replace Primitive with Object** and **Encapsulate Record**:

1. Define small frozen read-model dataclasses in `models/report/` (for example, `ReportPartyView`, `PendingListingReportSummary`, `PendingListingReportDetail`, `PendingRequestReportView`, `PendingMessageReportSummary`, and `PendingMessageReportDetail`), matching the existing `UserReportCounts` and `MessageView` pattern.
2. Return those typed views from [`ReportRepository`](../patas-backend/src/patas_backend/models/report/repository.py#L476-L604) and [`ReportService`](../patas-backend/src/patas_backend/services/reports.py#L200-L222), replacing `_reported_user_dict()` with a `ReportPartyView` helper and moving attachment-URL assembly out of raw dict building in `_message_response()` into the router's response factory.
3. Add explicit `from_view()` classmethods on the Pydantic response models in [`routers/reports.py`](../patas-backend/src/patas_backend/routers/reports.py#L82-L184) (matching `ReportResponse.from_report()` and `UserReportCountsResponse.from_counts()`) instead of unpacking `**report`.

- **Expected improvement:** Restores end-to-end static type safety across all six admin moderation queries, removes fragile string-key lookups, decouples repository queries from HTTP field names, and makes the moderation read path consistent with `UserReportCounts` and `MessageView`.
- **Risks and trade-offs:** Low risk, as it only changes internal return types between repository, service, and router. The trade-off is adding a handful of small frozen dataclasses and explicit mapping methods in `routers/reports.py` instead of concise `**report` unpacking.
- **Behavior to preserve and verification:** Every admin queue endpoint (`GET /admin/reports/listings`, `/requests`, `/messages`, and their detail routes) must preserve its exact JSON keys, ordering (`created_at ASC, id ASC`), `404` handling for missing or non-pending reports, and admin attachment URLs. Existing integration and acceptance tests in [`test_report_endpoint.py`](../patas-backend/tests/integration/reports/test_report_endpoint.py), [`test_at_31_admin_handles_reports_and_removes_a_listing.py`](../patas-backend/tests/acceptance/test_at_31_admin_handles_reports_and_removes_a_listing.py), and [`test_at_41_admin_handles_request_and_conversation_reports.py`](../patas-backend/tests/acceptance/test_at_41_admin_handles_request_and_conversation_reports.py) verify these payloads end to end.

**Implementation status.**

Not implemented yet.
