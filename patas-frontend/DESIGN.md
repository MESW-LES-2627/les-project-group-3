# Design: the enamel house plate

Portuguese houses carry enamel plates: the number, the name, "Cuidado com o
cão". Patas gives an animal an address, so every animal's name is on one of these plates.
The reasons are in [ADR 0053](../docs/architecture/adr/0053-visual-identity.md).

Tokens and shared classes live in `src/app/globals.css`. Use them, not raw hex values.

## Colour

| Token | Use |
|---|---|
| `petrol`, `petrol-deep` | Enamel: header, page bands, plates, primary buttons, what is selected |
| `porcelain` | The page |
| `surface` | Cards and fields |
| `mist` | Quiet panels, side panels, the Matchmaker band, hover, the other person's messages |
| `ink`, `muted` | Text |
| `apricot` | Small things only: the one action on petrol, requests to adopt, open or reserved, initials, the Save stamp, the skip link, and drawings. Never the ground of a panel |
| `tongue` | Unread counts and drawings |
| `ok`, `warn`, `danger` | State only, always with an icon or words |

Text goes only on grounds where it reads: `ink` on any light ground, `muted` and `petrol` on
`porcelain`, `surface` or `mist`, white on `petrol`. The allowed pairs are listed
in `tests/unit/lib/palette-contrast.test.ts`; add a pair there before using a new one. The
test checks the palette, not each component, so look at the page too.

## Spacing

| Step | Use |
|---|---|
| `panel` (16 px) | Inside a small panel |
| `card` (20 to 24 px) | Inside a card |
| `stack` (24 px) | Between cards, and from tabs to content |
| `section` (48 px) | Between sections of a page |

Use them as `p-card`, `gap-stack`, `mb-section`. Every page uses the same column as its
band, so content starts under the title; a narrow form stays on the left of that column. The swipe
card is centred on purpose. The home page and empty states are roomier than the scale.

## Type

Sofia Sans for text; Sofia Sans Extra Condensed (`font-sign`) for names and headings, set
tight. Sentence case everywhere: no all-caps labels and no small label above a heading.

## Signature: the plate and its screws

`NamePlate` scales with its font size. Both screws in means settled. During a handover the
left screw is the owner's confirmation and the right one the adopter's; the plate hangs
crooked until both are in. The words beside it always say the same thing.

This is the only thing that moves for show. Other motion answers what a person did, and
all of it respects `prefers-reduced-motion`.

## Building blocks

| Need | Use |
|---|---|
| Anything pressable | `buttonClass(variant, size)` |
| Page opening | `PageBand`, then `PageBody` |
| Tabs that are pages | `LinkTabs` |
| A message with a tone | `Notice` |
| Nothing to show | `EmptyState`, with the next step |
| Waiting | `Loading` |
| A status | `AnimalStatusTag`, `RequestStatusTag` |
| An animal's picture | `AnimalPhoto`; pass `species` so a drawing can stand in |
| Text fields and selects | the `field` class |

## Drawings

`components/brand/animals.tsx` has a dog, a cat and a rabbit that look over an edge, so they
always sit on the bottom of their box. The cat is almost black: keep it off petrol.

## Floor

Body text at 4.5:1 or more, one visible focus ring (apricot on petrol, petrol elsewhere),
targets of at least 40 px, and no sideways scroll at 390 px.
