# Accessibility & Responsive Layout Audit (#112)

- **Date:** 2026-12-17
- **Tool:** Playwright Chromium + `@axe-core/playwright` (tags: `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`)
- **Viewports:** `375x812` (mobile) and `1280x800` (desktop)

## Public Pages

```text

==================== mobile-375 (375x812) ====================
/animals                   | no overflow      | serious/crit: 0 | other: 0
/matchmaker                | no overflow      | serious/crit: 0 | other: 0
/login                     | no overflow      | serious/crit: 0 | other: 0
/register                  | no overflow      | serious/crit: 0 | other: 0
/forgot-password           | no overflow      | serious/crit: 0 | other: 0
/confirm-email             | no overflow      | serious/crit: 0 | other: 0
/reset-password            | no overflow      | serious/crit: 0 | other: 0

==================== desktop-1280 (1280x800) ====================
/animals                   | no overflow      | serious/crit: 0 | other: 0
/matchmaker                | no overflow      | serious/crit: 0 | other: 0
/login                     | no overflow      | serious/crit: 0 | other: 0
/register                  | no overflow      | serious/crit: 0 | other: 0
/forgot-password           | no overflow      | serious/crit: 0 | other: 0
/confirm-email             | no overflow      | serious/crit: 0 | other: 0
/reset-password            | no overflow      | serious/crit: 0 | other: 0
```

## Authenticated Pages

```text

==================== mobile-375 (375x812) ====================
/animals                   | no overflow      | serious/crit: 0 | other: 0
/animals/mine              | no overflow      | serious/crit: 0 | other: 0
/animals/new               | no overflow      | serious/crit: 0 | other: 0
/matchmaker                | no overflow      | serious/crit: 0 | other: 0
/matchmaker?tab=swipe      | no overflow      | serious/crit: 0 | other: 0
/matchmaker?tab=saved      | no overflow      | serious/crit: 0 | other: 0
/requests                  | no overflow      | serious/crit: 0 | other: 0
/conversations             | no overflow      | serious/crit: 0 | other: 0
/notifications             | no overflow      | serious/crit: 0 | other: 0
/profile                   | no overflow      | serious/crit: 0 | other: 0

==================== desktop-1280 (1280x800) ====================
/animals                   | no overflow      | serious/crit: 0 | other: 0
/animals/mine              | no overflow      | serious/crit: 0 | other: 0
/animals/new               | no overflow      | serious/crit: 0 | other: 0
/matchmaker                | no overflow      | serious/crit: 0 | other: 0
/matchmaker?tab=swipe      | no overflow      | serious/crit: 0 | other: 0
/matchmaker?tab=saved      | no overflow      | serious/crit: 0 | other: 0
/requests                  | no overflow      | serious/crit: 0 | other: 0
/conversations             | no overflow      | serious/crit: 0 | other: 0
/notifications             | no overflow      | serious/crit: 0 | other: 0
/profile                   | no overflow      | serious/crit: 0 | other: 0
```
