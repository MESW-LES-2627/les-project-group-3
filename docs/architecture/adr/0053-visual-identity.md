# 0053. Visual Identity and Shared UI

- **Status:** Proposed (the team has not reviewed it yet)
- **Date:** 2026-12-22
- **Related ADRs:** [0032-photos-wherever-listed.md](0032-photos-wherever-listed.md)

## Context

Each page repeated its own long Tailwind strings for buttons, fields, cards and status
labels. They had started to differ, and nothing in the look was specific to Patas. The
address `/` only redirected to the catalog, so a first visitor never read what Patas is.

## Decision

1. **Identity.** The Portuguese enamel house plate: cobalt, white, a yellow accent, and
   every animal's name on a plate. The visual guide is
   [`patas-frontend/DESIGN.md`](../../../patas-frontend/DESIGN.md).
2. **Tokens in one place.** Colours, fonts and shared classes are in `globals.css`.
3. **Shared UI in `components/ui`.** Presentational pieces with no data access. Buttons are
   a class builder and not a component, because the same look goes on `<button>`, `<Link>`
   and `<label>`.
4. **A home page at `/`** that shows available animals from the catalog endpoint. If the
   backend cannot be reached, the rest of the page still renders.
5. **The handover is drawn from its data.** `owner_confirmed_at` and
   `applicant_confirmed_at` each put one screw in the plate. No new state is stored.

The backend, business rules, permissions and server actions do not change.

## Alternatives considered

- **Only recolour the pages:** cheaper, but the repeated strings would stay and drift again.
- **A component library:** a new dependency and a generic look, for a few pieces we need.

## Consequences

- A visual change is made once and reaches every page.
- Sofia Sans is downloaded at build time by `next/font`, as Geist was, so a build still
  needs access to Google Fonts.
- Screenshots in older documents show the previous look.
