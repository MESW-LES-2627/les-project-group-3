# AI Critique - Iteration 4

Short reflection on how AI was used in Iteration 4.

## How we used AI

| Task | AI assistance | Team verification and decisions |
| :-- | :-- | :-- |
| Notifications & emails (US-33, US-39 to US-42; ADRs 0041, 0043-0045) | Drafted live Ably notices, email templates/queue, migration `0024`, read/delete endpoints, and acceptance tests. | Decided who gets notified (both sides on adoption), opt-in email map, and one email per unread chat; checked live toasts and Mailpit in a browser. |
| Moderation & outcomes (US-36, US-44, US-46, US-47; ADRs 0042, 0046, 0048) | Drafted report counts, request/chat moderation, user suspension + Better-Auth blocking, migration `0027`, and outcome notifications. | Defined `resolved` vs `dismissed` rules, enforced new migrations only, excluded reporters from `request_removed`, and verified reporter anonymity. |
| Timeline & conversations (US-26, US-43, #175; ADRs 0040, 0047) | Drafted timeline table, migration `0026` backfill, `/me/conversations`, collapsible timeline UI, and "My Patas" header menu. | Chose lazy-loading timelines on expand, carrying notes on domain events, and reviewed mobile header layout. |

## Decisions and human judgement

| Decision | AI input / alternatives | Team choice and reason |
| :-- | :-- | :-- |
| Accepting a request vs closing others (AT-38, ADR 0045) | Initial AT-38 closed other open requests on accept, clashing with AT-17. | Kept other requests open until adoption completes and reworded AT-38. |
| `resolved` vs `dismissed` reports (ADR 0042) | Initial UI did not clarify the two statuses. | Defined `dismissed` (no action) vs `resolved` (action taken) and added an admin tooltip. |
| Moderation notification schema (US-44, ADR 0048) | Nullable target FKs on `patas.notifications` vs a second table. | Chose one table via new migration `0027` and never notifying the reporter with `request_removed`. |
| Opt-in emails & lazy timelines (ADRs 0043, 0047) | Emailing every kind by default; embedding timelines in list payloads. | Used an explicit opt-in email map and a dedicated `/timeline` endpoint to avoid accidental emails and heavy list queries. |

## Errors, mistakes, and corrections

| AI mistake | How it was caught | Fix and lesson |
| :-- | :-- | :-- |
| Broken US-41 test imports, wrong ADR citations, and duplicated handover UI (PR #188). | Pytest collection and pre-merge review. | Fixed imports/citations and extracted one shared component. |
| Migration `0026` backfill missed two edge cases and read stale columns (PR #192). | Automated self-review before PR. | Fixed in `046053f` and `e7adba6` with backfill tests. |
| React SSR comment nodes (`<!-- -->`) in `AdminRemovalNotice` broke `edit-page.test.ts` (US-44). | Full Vitest run. | Interpolated a single string expression; always run the full unit suite. |
| Extra `None` keys on live notices broke AT-40; unnecessary `# type: ignore` in `test_notification.py` (US-44). | Full pytest suite and Standards review. | Omitted null optional keys and typed `dict[str, UUID]` in the US-44 review fix. |

## Linked change

- [PR #188 - US-40, US-41: Request-end and handover notifications](https://github.com/MESW-LES-2627/les-project-group-3/pull/188)
- AI drafted the `HandoverConfirmed` event, migration `0024`, handlers, and UI. The team resolved the AT-38 vs AT-17 rule conflict and caught broken test imports, wrong ADR references, and duplicated UI logic before merge.

## What worked well and what we will change

- **Worked well:** ADRs (`0040`-`0048`) kept parallel AI sessions consistent; full test runs and fresh-context reviews caught cross-feature regressions early.
- **Needed human judgement:** Business rules, reporter anonymity, coordinating migration/ADR numbers across branches, and browser/Mailpit/Ably checks.
- **Next time:** Always run the full backend + frontend suites (including ruff and coverage) and a two-axis (Standards + Spec) review before opening a PR, and reserve migration/ADR numbers upfront.
