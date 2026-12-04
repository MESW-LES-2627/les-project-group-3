# Design Report — Patas

## 1. Project overview

Patas is a **peer-to-peer animal adoption platform** that connects people who want to adopt an animal with individuals publishing animals for adoption. It supports the entire adoption journey, from discovering an animal through the public catalog, assessing compatibility with the **Matchmaker** lifestyle quiz, sending an adoption request, communicating via private conversation, to confirming the final handover.

The system's central responsibilities are: maintaining a public, filterable animal catalog; computing and explaining compatibility scores between animals and household lifestyles; orchestrating the adoption application lifecycle with its state machine; providing private, participant-only conversations with request cards and guidelines; and tracking every status change through an Adoption Tracker with in-app and email notifications.

## 2. Domain discovery and modeling

### 2.1. EventStorming results

[Event Storming](design/OOD_deliverables/it0_EventStorming.svg)

![Event Storming](design/OOD_deliverables/it0_EventStorming.svg)

The EventStorming workshop helped establish the most important processes and features of the application. The main notes were:

- Adoption lifecycle is the central process of the application, and we should focus most of the work on it.
- We have many overlapping roles, as the user who publishes an animal can also adopt one.
- The main distinctive feature of our application is the matchmaking feature, so it should be a polished feature and important for the MVP.
- The EventStorming board included foster homes and food donations from the long-term vision. For the MVP, these were identified as out of scope, clarifying that the initial model focuses on the peer-to-peer adoption flow only. The `FosterAdoption` and `FoodDonation` concepts remain in the diagrams as markers for future iterations.

Key business rules discovered during EventStorming:
- Multiple open adoption applications can exist for the same animal simultaneously, but at most one can be accepted at a time.
- When an application is accepted, the animal becomes `Reserved`; other open applications remain but cannot be accepted until the animal is `Available` again.
- The adoption is finalized only when both the owner and the applicant confirm the handover.
- The animal's `Adopted` status is final in the MVP: an adopted animal cannot return to the same listing.

Key assumptions about the product:
- The platform operates as a peer-to-peer marketplace without shelter or institutional accounts in the MVP.
- The conversation between owner and applicant is the primary screening mechanism, replacing formal interview processes found in shelter adoptions.
- Adoption is not a sale: the platform enforces this rule through guidelines and moderation, not through legal contracts.
- **Open questions:** Can an adopted animal ever be re-listed if an adoption fails later? Should institutional shelters be supported in future iterations? How should screening work without formal shelter interviews, and what constitutes a valid handover confirmation?

**How EventStorming shaped the domain model:** The event storming was most useful to understand what are the core features of the product, and the things that we feel make the product different from existing alternatives.

### 2.2. Domain model

**Iteration 0:** [Class Diagram](design/OOD_deliverables/it0_ClassDiagram.png)

![Domain Model Iteration 0](design/OOD_deliverables/it0_ClassDiagram.png)

**Iteration 1:** [Class Diagram](design/OOD_deliverables/it1_ClassDiagram.png)

![Domain Model Iteration 1](design/OOD_deliverables/it1_ClassDiagram.png)

**Iteration 2:** [Class Diagram](design/OOD_deliverables/it2_ClassDiagram.png)

![Domain Model Iteration 2](design/OOD_deliverables/it2_ClassDiagram.png)

**Iteration 3:** [Class Diagram](design/OOD_deliverables/it3_ClassDiagram.png)

![Domain Model Iteration 3](design/OOD_deliverables/it3_ClassDiagram.png)

The domain model evolved across iterations as understanding of the problem deepened. The core concepts are:

- **User** is the central actor. A single `User` can publish animals (acting as an owner) and apply to adopt other users' animals (acting as an adopter).
- **Animal** represents a published animal listing. It carries identity attributes (`name`, `species`, `age`, `size`, `sex`), location (`district`), and a rich compatibility profile (`exerciseNeeds`, `shedding`, `grooming`, `timeAloneTolerance`, `firstTimeOwner`, `neuteredStatus`). The animal's lifecycle is followed by the `AdoptionStatus` enum (`AVAILABLE`, `RESERVED`, `ADOPTED`, `UNAVAILABLE`), which tracks whether it can be adopted.
- **AdoptionApplication** (renamed from `AdoptionRequest` in iteration 2) represents an adopter's request for a specific animal. It records the applicant's note, the owner's reply, handover confirmation, and the current `ApplicationStatus` (`OPEN`, `ACCEPTED`, `DECLINED`, `WITHDRAWN`, `CLOSED`, `ADOPTED`). Multiple open applications can exist for the same animal, but at most one can be accepted at a time.
- **MatchmakerProfile** stores a user's saved lifestyle preferences (household composition, energy level, space) used to compute compatibility scores against animals. It is optional and is linked to the user with a `0..1` multiplicity.
- **Enumerations** capture domain vocabulary: `Species` (dog, cat, other), `District` (Porto, Lisboa, etc.), `ExerciseNeeds` (high, medium, low), `HomeType` (house, apartment), `AdoptionStatus`, and `ApplicationStatus`.

Key modeling choices: 
- The same `User` type serves both owner and adopter roles, avoiding unnecessary inheritance. 
- The compatibility profile on `Animal` uses the `ExerciseNeeds` enum for multiple attributes, for simplicity and code reusability.
-  `MatchmakerProfile` is a separate entity rather than embedded in `User`, allowing it to evolve independently (e.g., with swiping behavior via `MatchmakerSwipe` in iteration 2).

Iteration 3 adds **Message** to support private adoption conversations, **Notification** to inform users about application and message activity, and **Report** to support moderation. 

## 3. High-level architecture

**Iteration 0:** [Component Diagram](design/OOD_deliverables/it0_ComponentDiagram.png)

![Component Diagram Iteration 0](design/OOD_deliverables/it0_ComponentDiagram.png)

**Iteration 1:** [Component Diagram](design/OOD_deliverables/it1_ComponentDiagram.png)

![Component Diagram Iteration 1](design/OOD_deliverables/it1_ComponentDiagram.png)

**Iteration 2:** [Component Diagram](design/OOD_deliverables/it2_ComponentDiagram.png)

![Component Diagram Iteration 2](design/OOD_deliverables/it2_ComponentDiagram.png)

**Iteration 3:** [Component Diagram](design/OOD_deliverables/it3_ComponentDiagram.png)

![Component Diagram Iteration 3](design/OOD_deliverables/it3_ComponentDiagram.png)

The system is divided into four main components that collaborate through well-defined boundaries (in the diagram, the **large outer rectangle** represents the Patas system boundary, **dashed rounded rectangles** represent runtime containers or deployment units, and **yellow-highlighted components** indicate Iteration additions):

- **Next.js Frontend** renders the web interface and handles user authentication. It contains *Web Pages* (screens and components), a *Backend API Client* that sends REST/JSON requests over HTTPS to the FastAPI backend, and **Better Auth**, which owns authentication state in the `patas_auth` PostgreSQL schema, manages session cookies, and signs JWTs.
- **FastAPI Backend** exposes a RESTful API and implements all domain logic. Requests flow through *Routers*, then to *Services* (business rules), which operate on *Models* (domain entities). *Repositories* provide abstracted database access via SQL, isolating the domain from SQLAlchemy details. The backend also includes an *EventDispatcher* that triggers events like message notifications and email launching.
- **Migration Tools** manage the database schema. *Alembic* handles the backend domain tables (animals, applications, users, etc.), while the *Better Auth Migrator* manages the `patas_auth` authentication schema. 
- **PostgreSQL Database** is the source of persistent  data, storing both domain data (`patas` schema) and authentication records (`patas_auth` schema). There are external storage services for uploaded animal photos and private conversation files outside the database.

**Architectural boundaries and auth split:** The Next.js server hosts Better Auth so it can integrate natively with Next.js cookies, SSR, and auth flows out of the box, while the FastAPI backend remains stateless with respect to sessions and verifies identity via JWT. Within the backend, the router -> service -> repository flow enforces a clear separation between HTTP concerns, business logic, and data access.

Iteration 3 evolves the EventStorming "Notification system" into in-app notifications persisted in PostgreSQL combined with two external services: an external SMTP provider for emails and Ably for real-time updates.

## 4. Future change scenarios: coupling, cohesion, and design decisions

**Date:** 2026-11-03

### 4.1. Scenario 1: Shelter Support (Iteration 1)

#### Change scenario and design context

Patas will start supporting animal shelters as separate entities that can publish
animals and participate in adoptions in their own name. Shelter employees use individual
accounts and act on behalf of their shelter, while Matchmaker profiles remain associated
with individual users rather than shelters.

#### Coupling and cohesion analysis

Currently, animals are owned by users, and each Matchmaker profile belongs to one user.
Changing ownership to include shelters is **model coupling**, which would have a considerable
**distance**, as the animal and user models are in separate subpackages under
`models`. It has expected **high volatility** as ownership and permissions are
reworked, but after the change, it should see no big changes for some time.
Scattering shelter checks across animal, adoption, and account logic
would reduce cohesion and duplicate volatile rules.

#### Alternatives, decision, and consequences

For the scope of the curricular unit, making shelters a separate entity will not be implemented
but if the product was to continue development, it would be a useful feature,
as it would also pave the way for the implementation of verified and trustworthy
institutions, not just regular users.
If implemented, shelters would be separate entities with a many to many association to users as employees. Animal ownership would identify the shelter, while recording which employee acted on its behalf. We would assume that a employee account cannot adopt pets for themselves, for that they would need to create a different, personal account.

**Date:** 2026-11-15

### 4.2. Scenario 2: Adoption Trial Week (Iteration 2)

#### Change scenario and design context

The adoption process will be extended with a trial week: after the owner accepts an application, the adopter hosts the animal for a week before the adoption is finalized. If the trial succeeds, the adoption is confirmed; if either party ends it early, the animal becomes available again. Matchmaker profiles and compatibility scoring remain unaffected.

#### Coupling and cohesion analysis

The adoption state machine uses the State pattern in `models/adoption/state.py`, with each status as a separate subclass.
Adding a trial phase is a natural extension of this pattern (**behavioral coupling**) and would have a **short distance**,
since the state classes live in the same module. The change has **moderate volatility** as new transitions
(trial start, trial completion, trial cancelation) are added, but once settled, the state machine should be stable.
The `Animal` aggregate would not need a new status, as the animal stays `RESERVED` during the trial.
Scattering trial logic outside the State pattern would reduce cohesion and duplicate transition rules.

#### Alternatives, decision, and consequences

For the scope of the curricular unit, we believe the trial week will not be implemented, but it would be a useful
quality-of-life feature if the product continued development, as it reduces failed adoptions by giving
both parties time to verify compatibility.
If implemented, a new `TRIAL` status would be added to the `ApplicationStatus` enum with a matching
`TrialState` subclass in the State pattern hierarchy. The `Animal` aggregate would remain unchanged,
keeping the animal as `RESERVED` throughout the trial. Trial completion would reuse the existing
handover confirmation flow, and early cancelation would follow the existing decline/withdraw paths.



## 5. Existing design pattern instances

### 5.1. Shared compatibility-scoring algorithm — Template Method

#### Problem in context

When scoring how a human fits with an animal they plan to adopt, we have two options: loose scoring (found in [`LooseFitStrategy`](../patas-backend/src/patas_backend/models/compatibility/loose_fit_strategy.py)) and strict scoring (found in [`StrictFitStrategy`](../patas-backend/src/patas_backend/models/compatibility/strict_fit_strategy.py)). Both calculations share the same pipeline, but customize how missing answers and penalties are applied, which habits rule out an animal completely, and how the final score is calculated.

#### The pattern: selection and implementation

**Pattern and rationale.** After discussion with the professor, we chose Template Method as the better fit for these two calculations instead of Strategy: the base class defines the scoring steps, and the subclasses customize them through hooks (see `StrictFitStrategy`'s re-implementation of `_hides()` and `_score()`).

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| Abstract template | [`FitGraphStrategy.evaluate()`](../patas-backend/src/patas_backend/models/compatibility/fit_graph_strategy.py) | Defines the common compatibility-scoring pipeline |
| Concrete implementation: loose | [`LooseFitStrategy`](../patas-backend/src/patas_backend/models/compatibility/loose_fit_strategy.py) |  |
| Concrete implementation: strict | [`StrictFitStrategy`](../patas-backend/src/patas_backend/models/compatibility/strict_fit_strategy.py) | |
| Strategy interface | [`CompatibilityStrategy`](../patas-backend/src/patas_backend/models/compatibility/strategy.py) | Defines the public `evaluate()` contract implemented by the templates. |

**Illustration:**

[![Compatibility Strategy Template Method](design/other_diagrams/5_1.png)](design/other_diagrams/5_1.png)

#### Consequences and alternatives

Template Method keeps the shared compatibility pipeline in one place, making it easier to keep loose and strict scoring consistent when graph assessment or result creation changes.  The cost is that subclasses depend on protected methods and variables in the base class, so a new mode must understand the existing template.

The code could instead use Strategy subclasses that duplicate the full `evaluate()` pipeline. That would provide greater independence between calculations, but would cause more duplication and make shared changes harder to implement.

### 5.2. Application state-dependent behavior — State

#### Problem in context

An application is the act of a user requesting to adopt an animal.
An application's allowed actions depend on its current status. The same method, such as accepting or confirming handover, must behave differently or be rejected depending on whether the application is open, accepted, declined, withdrawn, closed, or adopted.

#### The pattern: selection and implementation

**Pattern and rationale.** The State pattern separates status-dependent behavior into concrete state objects. [`ApplicationState`](../patas-backend/src/patas_backend/models/adoption/state.py) rejects operations by default, and each concrete state overrides only the operations it allows.

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| Context | [`AdoptionApplication`](../patas-backend/src/patas_backend/models/adoption/application.py) | Stores the application status and delegates action methods to the current state through `_state`. |
| State interface | [`ApplicationState`](../patas-backend/src/patas_backend/models/adoption/state.py) | Implements default failure behavior for transitions or actions not valid in that state. |
| Concrete states | [`OpenState`, `AcceptedState`, `DeclinedState`, `WithdrawnState`, `ClosedState`, `AdoptedState`](../patas-backend/src/patas_backend/models/adoption/state.py) | Override only actions allowed in their respective statuses. `_ActiveState` also factors rules shared by open and accepted applications. |

**Illustration:**

[![Adoption Application State pattern](design/other_diagrams/5_2.png)](design/other_diagrams/5_2.png)

#### Consequences and alternatives

The State pattern prevents invalid transitions from being implemented as scattered status checks in services or UI code. It also makes the process of adding a new status explicit: the new state class implements only the operations that are valid in that status.

The application could instead use many `if status == ...` checks or a single transition table. Those options are possible for a small lifecycle, but they would scatter lifecycle rules and make adding or changing statuses easier to overlook.

### 5.3. Translating persisted rows to domain objects — Data Mapper

#### Problem in context

Database rows and SQL parameters must be translated repeatedly between relational database values and domain objects.

#### The pattern: selection and implementation

**Pattern and rationale.** [`AnimalRepository`](../patas-backend/src/patas_backend/models/animal/repository.py) maps database rows and parameters to and from the domain [`Animal`](../patas-backend/src/patas_backend/models/animal/animal.py), including converting database values to domain enums. This is the Data Mapper pattern from Martin Fowler's *Patterns of Enterprise Application Architecture* (2002), not a GoF pattern. The same pattern is used consistently across the other domain repositories (`AdoptionApplicationRepository`, `UserRepository`, `MatchmakerProfileRepository`, etc.).

**Mapping to the implementation.**

| Pattern role | Concrete implementation | Explanation |
| --- | --- | --- |
| Data Mapper | [`AnimalRepository`](../patas-backend/src/patas_backend/models/animal/repository.py) | Performs database reads and writes while keeping SQL-specific mapping outside the `Animal` class. |
| Domain object | [`Animal`](../patas-backend/src/patas_backend/models/animal/animal.py) | Represents the animal instance without database logic. |

**Illustration:**

[![Animal Data Mapper pattern](design/other_diagrams/5_3.png)](design/other_diagrams/5_3.png)

#### Consequences and alternatives

Data Mapper keeps SQL and database representation concerns in the repository and isolates it from the business logic.

An Active Record implementation would place database behavior directly on `Animal`, but that would couple the database logic to business logic and make the class hard to isolate, maintain, and refactor.

## 6. Existing code smells and possible refactorings

### 6.1. Shared adoption-request entry point

**Location and evidence.**

This could be a **Feature Envy** smell. The animal detail page and Matchmaker saved list share [`RequestForm`](../patas-frontend/src/components/adoption/request-form.tsx), one server action, and [`AdoptionService.request_to_adopt()`](../patas-backend/src/patas_backend/services/adoption.py). However, that action is located in the animal-detail route's [`actions.ts`](../patas-frontend/src/app/animals/%5Bid%5D/actions.ts), so the Matchmaker page depends on an unrelated route.

**Design consequences.**

The shared action gives the Matchmaker page an unnecessary dependency on the animal-detail route, which as long as the logic doesn't change for different sources, won't cause issues.

**Possible refactoring.**

A possible refactoring could be **Extract Module**, by moving the shared adoption action into an adoption feature module. Animal and Matchmaker pages would keep only their presentation-specific behavior.

The business rules are the same, so Strategy or Template Method would not make sense here. They would be useful only if entry points later require different validation or workflow steps.

**Implementation status (if applicable).**

This refactoring is not implemented.

### 6.2. Matchmaker answers repeated across models

**Location and evidence.**

This could be a **Data Clumps** smell. [`ProfileSnapshot`](../patas-backend/src/patas_backend/models/adoption/profile_snapshot.py) currently groups the applicant's seven answers and stores them as a JSON object. Each application receives the complete answer set, even though the values are logically one Matchmaker profile. This creates repeated data and ties the application record to JSON field names and conversion code.

**Design consequences.**

JSON snapshots can become harder to query or trace across profile changes, and application code is coupled to the snapshot's field names and conversion format.

**Possible refactoring.**

The proposed refactoring would use a mix of **Replace Hash with Object** and **Extract Class**. Instead of storing one JSON snapshot per application, the system would keep an append-only history of [`MatchmakerProfile`](../patas-backend/src/patas_backend/models/matchmaker_profile/matchmaker_profile.py) changes. A change entry would only record the changed field with a previous value, new value, and change time.

When an application is submitted, its answers could be reconstructed by replaying the profile history up to the application creation time.

This introduces more complexity than JSON snapshots, so keeping the JSON versioning makes more sense for now, but if edits need to be traceable or reconstructed later, the change log is more useful and easier to query than parsing JSON.

**Implementation status (if applicable).**

The proposed change log is not implemented; the JSON snapshot remains the current approach.

### 6.3. Repeated server action validation

**Location and evidence.**

This is **Duplicated Code**. In the animal page [`actions.ts`](../patas-frontend/src/app/animals/%5Bid%5D/actions.ts), `fitAction()` and `visitorFitAction()` repeat checks for a string `animalId` and a supported `mode`. The Matchmaker server actions in [`matchmaker/actions.ts`](../patas-frontend/src/app/matchmaker/actions.ts) also repeat similar input validation (such as `UUID_PATTERN` checks).

**Design consequences.**

The same validation rules may need to be updated in several actions, increasing the chance that one entry point adopts a different check.

**Possible refactoring.**

The proposed **Extract Method** refactoring would make a small validator for the common ID and mode pair. Each action would keep its own public response and API call.

**Implementation status (if applicable).**

This refactoring makes sense to be implemented if any issue is done on those files, but is not relevant enough to merit a user story, requirement, or PR.
