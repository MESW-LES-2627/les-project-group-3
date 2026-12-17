# ADR 0048: Keep frontend and backend status enums in sync

| | |
| :-- | :-- |
| **Status** | Accepted |
| **Date** | 2026-12-17 |
| **Scope** | Technical task (#111) |
| **Related** | [0017-adoption-base](0017-adoption-base.md), [0047-request-timeline](0047-request-timeline.md), [TESTING](../../process/TESTING.md) |

## Context

The backend defines `AdoptionStatus` (`patas-backend/src/patas_backend/models/animal/enums.py`) and `ApplicationStatus` (`patas-backend/src/patas_backend/models/adoption/status.py`) as Python `StrEnum`s. The frontend mirrors those values and defines user-facing display labels in `patas-frontend/src/lib/adoption-status.ts` (`ANIMAL_STATUS`, `ANIMAL_STATUS_LABEL`, `APPLICATION_STATUS`, `APPLICATION_STATUS_LABEL`).

Because the frontend previously relied on hand-copied arrays, adding or renaming a status on the backend could silently drift out of sync with the frontend until runtime (falling back to generic title-cased text in `labelOf`).

## Decision

1. **Automated parity check in CI (`scripts/quality/check_status_sync.py`).**
   - Parses `AdoptionStatus` and `ApplicationStatus` directly from the backend enum source files using Python's standard `ast` module (no runtime backend imports required, compatible with Python 3.9+ and the standalone `quality-gate` CI job).
   - Parses `ANIMAL_STATUS`, `ANIMAL_STATUS_LABEL`, `APPLICATION_STATUS`, and `APPLICATION_STATUS_LABEL` from `patas-frontend/src/lib/adoption-status.ts`.
   - Fails with exit code `1` if any backend value is missing from or extra in the frontend arrays, or if any backend status lacks a non-empty frontend label.
2. **Run on every CI pass.**
   - Adding a status in the backend without updating `adoption-status.ts` fails CI before merge.

## Alternatives considered

- **Full OpenAPI-to-TypeScript codegen:** eliminates manual mirroring across all DTOs, not just status enums, but introduces an extra Node codegen toolchain and generated-file diff noise beyond the scope of #111.
- **Direct Python runtime import:** triggers `models/adoption/__init__.py` imports that require Python 3.11+ (`datetime.UTC`, `StrEnum`) and backend dependencies not installed in the `quality-gate` CI job.
- **Runtime-only fallback (`labelOf`):** already prevents blank badges for unknown statuses, but does not alert developers or fail CI when enums drift.

## Consequences

- (+) Zero new runtime or build dependencies; runs in milliseconds in CI and locally on Python 3.9+.
- (+) Catches both missing/extra status values and missing/blank UI labels before merge.
- (-) Contributors must still add the human-readable label in `adoption-status.ts` whenever they add a backend status (CI tells them exactly which value is missing).
