# Manifest design system

Manifest follows Apple's Human Interface Guidelines, translated to the web,
with Manifest's own brand in place of Apple's palette. This file is the
standard every screen is built and reviewed against. The tokens live in
`src/app/globals.css`; the shared controls live in `src/components/form.tsx`,
`src/components/ui.tsx` and `src/components/sheet.tsx`, and their looks as
class strings in `src/components/styles.ts` (a plain module, so server
components can use them too).

## Colour: Sea glass in Apple's semantic layers

Apple's palette (System Blue, fixed greys) is never used. Every colour is a
token, so light and dark come from the same class names. The palette is Sea
glass: a blue-green primary, a greener success, amber and a deep red, with the
copper kept for the logo alone. Sea glass fixes ten roles in each mode, marked
"Sea glass" below (the focus ring is the primary). Every other value is
derived from them, chosen to keep those roles at 7:1 (WCAG AAA) wherever they
sit, and marked "Derived" here and in `globals.css`. `src/app/globals.test.ts`
computes every pairing from `globals.css`, in both modes.

| Role | Token / class | Light | Dark | From |
| --- | --- | --- | --- | --- |
| Grouped background | `bg` | `#f3f7f6` | `#0f1719` | Sea glass |
| Cards and cells | `surface` | `#ffffff` | `#162124` | Sea glass |
| Primary text | `ink` | `#0e1b1d` | `#e6efee` | Sea glass |
| Secondary text | `ink-soft` | `#41504e` (7.83:1 on the page) | `#a7b6b4` (7.82:1 on a card) | Sea glass |
| Primary: tap here, or this is chosen; the focus ring | `accent` | `#00625e` | `#59b8b2` | Sea glass |
| Text on the primary | `accent-ink` | `#ffffff` (7.22:1) | `#06201d` (7.24:1) | Sea glass |
| Success: done, settled, progress | `ok` | `#005038` | `#77d9b0` | Sea glass |
| Warning | `warning` | amber `#5e4000` | `#efbe66` | Sea glass |
| Danger: real blockers, and the step that confirms a delete | `critical` | `#851b24` | `#ffb2af` | Sea glass |
| Raised background; fills and tracks | `bg-elevated`; `surface-2`, `surface-3` | `#ffffff`; `#e8efed`, `#dde6e3` | `#131c1f`; `#1c292c`, `#253336` | Derived |
| Tertiary (disabled, decoration only) | `ink-faint` | ink at 30% | ink at 30% | Derived |
| Hairlines | `line`, `line-strong` | ink at 10%, 20% | ink at 10%, 20% | Derived |
| Field edges: text fields, selects, text areas, checkboxes | `field-edge` | ink at 50% | ink at 42% | Derived |
| Primary-hue text on the chosen-row wash | `accent-strong` on `accent-soft` | `#00504c` on the primary at 7% | `#7dd0ca` on the primary at 6% | Derived |
| Selected text's highlight | `selection` | the primary at 20% (ink on it 11.9:1) | the primary at 28% (8.1:1) | Derived |
| Status washes | `critical-soft`, `warning-soft`, `ok-soft` | each status colour at 8% | each at 8% | Derived |
| A booked date's tile | `bg-booked`, `text-booked-ink`, `border-booked-edge` | solid ink, white number (17.6:1) | `surface-3`, ink edge and number (11.2:1) | Derived |
| Frosted bars, sheets | `.nav-surface`, `.material-thick` | page at 72%, white at 80% | page at 72%, card at 80% | Derived |
| The logo mark | `brand` | copper `#c1793d` | `#e39a5c` | Logo only |

The washes are thin on purpose. At 12%, a status colour's own text fell to
6.7:1 over `surface-2`; at 8%, its worst place (page, card, `surface-2`, the
timeline band or a chosen row on a card) is 7.15:1 in light mode and 7.29:1 in
dark. A primary wash of 10% or 14% left secondary text in a chosen row at
6.73:1 and 6.07:1; at 7% and 6% it is 7.05:1 and 7.07:1. Chosen states keep their
`border-accent`, so they still read as chosen.

Rules:

- Use tokens only. No hex values in class names and no Tailwind palette
  colours (`gray-*`, `slate-*`, `red-*` and so on). White and black are allowed
  only on a coloured hero (`.hero-surface`: the trip hero, the first-run card,
  the cover preview) and for the dimmed backdrop behind a sheet.
- `ink-faint` is 30%, about 1.9:1. It is for disabled controls and
  decorative glyphs (a separator dot, a dashed outline), never for text a
  person needs to read. Labels, hints, placeholders, timestamps and metadata
  use `ink-soft`. An icon that is the only sign of what a control does, such as
  the trip switcher's chevron, is `ink-soft` too.
- A control's edge is `field-edge`, 3:1 on every surface (WCAG 1.4.11), never
  the hairline. The one exception is the pop-up button (`POPUP_BUTTON_CLASSES`
  in `styles.ts`, the "Whose job?" picker on Checks): it is drawn without a box
  on purpose, as iOS draws one, as text with a wash under a pointer.
- The primary (`accent`) has one job: tap here, or this is chosen. It is a
  filled or outlined control or link text, never a bare dot, a screen's
  eyebrow or an information chip. The `accent` `Chip` tone is an outline, for
  the chosen option only ("Your plan"). The eyebrow in `ScreenHeader` is
  `ink-soft` over a hairline rule.
- `ok` is for something done or settled, and progress towards done. A finding
  that is only good to know, and a chip saying where something came from, are
  neutral (`surface-2` with `ink-soft`).
- Success never shows by hue alone. Primary and success are only 10.8 apart
  (CIEDE2000) in light mode, and 6.9 under tritanopia; 13.8 and 8.0 in dark
  mode. Under 10 is risky for small marks. So `ok` always carries the tick
  (the `ok` `Chip` tone, the checklist's drawn tick) or a word ("done",
  "booked", "left", "3 of 5 packed"). The three uses outside a chip, and their
  second signal: the checklist's tick box (the drawn tick), progress bars (the
  "N of M" words beside them), and the budget bar's booked segment (solid
  against the estimate's stripes, a gap between segments, and the word
  legend).
- `critical` is for real blockers only: a "Fix before you fly" finding, an
  error that stops a save, the storage-limit notice. It always comes with the
  stop shape and words. The one exception is the step that confirms a delete
  (`DestructiveButton` with `confirming`), which carries a bin and words saying
  what goes instead of the stop shape.
- Warnings are amber (`warning`) with the triangle, never the primary: a
  warning must not look like something to tap.
- The status shapes are `.status-critical`, `.status-warning` and
  `.status-ok` (`globals.css`): a stop, a triangle and a tick drawn before the
  text, filled with `currentColor`. Where the text itself is ink, colour the
  shape with `before:text-warning` and the like. The `critical`, `warning` and
  `ok` `Chip` tones and `Field`'s error carry them. `LineIcon` has the same
  drawings as `stop`, `warning` and `tick`.
- Status chips and status text sit on the page, a card, `surface-2` or the
  timeline band (`surface-2` at 40%), all checked at 7:1. Never on
  `surface-3`. A chosen row that holds a status chip sits on a card: straight
  on the page it falls just under 7:1.
- `brand` copper is the logo mark only.
- A booked date's tile is `bg-booked text-booked-ink border-booked-edge`:
  solid ink in light mode; in dark mode a raised `surface-3` tile with an ink
  edge, since a solid ink block would be a bright patch on every booked day.
- The trip hero's gradient runs from the trip's hue to 48 degrees on, in
  OKLCH, from lightness 0.42 (white text at 7.31:1 or more on every hue) to
  0.34. Its chroma is softer in dark mode: 0.09 and 0.085 against 0.13 and
  0.12 (`--hero-chroma-start` and `--hero-chroma-end`). Neither end sits in
  hues 250 to 305 (blue into violet) or 10 to 40 (red to rust, which reads as
  danger): `theme.ts` moves any start from 10 to 40, 202 to 305 or 322 to 352
  onto the hues left, spread evenly. Picked colours take the same skips; a trip
  saved with the old Clay (18) or Plum (330) draws as the new Clay (45) and
  Plum (315). Nothing is drawn over the gradient, and it does not move.
- On a coloured hero (the trip hero, the first-run card and the cover
  preview, each marked `.hero-surface`), actions are white: the focus ring is
  white, fills are black at 10% (20% under a pointer), and text is full white.
  White at 80% only reaches 5.30:1.
- Dark mode follows the phone, or a Light, Dark or Match phone choice on More.
  The choice is stored as `manifest.theme` and set on `<html>` as `data-theme`
  before first paint (`layout.tsx`), and the browser's bar (`theme-color`)
  follows it. Each mode declares `color-scheme`, so the browser's own date
  pickers, drop-downs and scrollbars follow too. The `data-theme="dark"` block
  repeats the dark media block exactly; `globals.test.ts` keeps them identical.

Across cultures:

- The traffic-light order (red stop, amber caution, green go) is the one
  near-universal colour code, so blocker, warning and success are safe to lean
  on.
- In mainland China, Taiwan, Japan and South Korea, money displays often show
  rises in red and falls in green. So words carry money meaning ("left",
  "over"), and over budget is amber, not red.
- Red is festive in places (luck and celebration in China, weddings in India).
  Keep it rare, and always beside the stop shape (a bin on the step that
  confirms a delete) and words, so it reads as a blocker.
- White can mean mourning in parts of East Asia. Near-white surfaces are
  common in apps; ask in testing rather than assume.
- Teal sits on the boundary between blue and green, and some languages
  (Vietnamese, for one) use one everyday word for both. So done always has the
  tick and the word.
- Saffron and orange carry religious meaning in some regions: a reason to test
  with people from the main markets, not to change.

## Type: San Francisco, with Apple's text styles

The font stack is the system face on every platform: San Francisco on Apple
devices (Safari picks the Text or Display cut by size), Segoe UI on Windows,
Roboto on Android. No web font is loaded, and SF is never served as a file:
Apple licenses it for its own platforms only.

| Class | Size | Weight | Tracking | Leading | Use |
| --- | --- | --- | --- | --- | --- |
| `text-display` | 40px | 700 | -0.025em | 1.1 | The trip hero's name on wide screens |
| `text-large-title` | 34px | 700 | -0.025em | 1.1 | A screen's title |
| `text-title-1` | 28px | 600 | -0.02em | 1.2 | Big numbers, hero title on a phone |
| `text-title-2` | 22px | 600 | -0.02em | 1.2 | Prominent card titles |
| `text-title-3` | 20px | 600 | -0.02em | 1.2 | Section titles, empty-state titles |
| `text-headline` | 17px | 500 | 0 | 1.45 | Row and card titles, sheet titles |
| `text-body` | 17px | 400 | 0 | 1.5 | Running text, inputs, primary buttons |
| `text-callout` | 16px | 400 | 0 | 1.5 | Secondary running text |
| `text-subheadline` | 15px | 400 | 0 | 1.45 | Most UI text: rows, secondary buttons |
| `text-footnote` | 13px | 400 | 0 | 1.38 | Field labels, metadata |
| `text-caption` | 12px | 400 | 0.012em | 1.33 | Chips, hints, small print |
| `text-caption-2` | 11px | 400 | 0.012em | 1.33 | Tab labels, map labels; the minimum |

Rules:

- Nothing is smaller than 11px.
- The styles carry their own tracking and leading. Don't add `tracking-*` or
  `leading-*` next to them.
- Weights: titles take theirs from the style. Text from 15px to 17px is 400 or
  `font-medium` (500), never semibold or bold. Captions are 400.
- `font-mono` is for machine data only: flight numbers, booking references,
  airport codes, and numbers lined up in columns. Never for labels, buttons,
  chips, navigation or hints. Plain numbers in text use `tabular`.
- Uppercase is for section headers only: `.section-label` over grouped
  content, and the eyebrow in `ScreenHeader`.
- `font-display` and `font-sans` resolve to the same stack; neither is needed
  in markup.
- Headings (h1 to h3) balance their lines (`text-wrap: balance`, set in
  `globals.css`), so none ends on a one-word line.
- No dash breaks a sentence. A range keeps its en dash, which is correct
  typography ("Mon 14 Dec – Tue 22 Dec", "4–12°C"). An empty value reads
  "None" or "Not set", never a lone dash.

## Layout: the 4pt grid, 44pt targets, continuous corners

- Spacing is a multiple of 4px: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64. In
  Tailwind that means whole steps (`p-1` is 4px, `gap-3` is 12px), never the
  half steps `0.5`, `1.5`, `2.5`, `3.5`, and no arbitrary `[Npx]` value that
  is not a multiple of 4. Hairlines (`h-px`, `w-px`, borders), the sheet
  grabber and the budget bar's 2px gap between segments are the exceptions.
- Every interactive element has a hit area of at least 44 x 44px: give it the
  size (`min-h-11`, `h-11 w-11`), or add `.tap` to a control drawn smaller,
  which centres an invisible 44 x 44 box on it. Links inside a paragraph of
  running text are exempt, as they are on Apple's platforms.
- Radii by role, nested as outer radius minus padding:

  | Class | Radius | For |
  | --- | --- | --- |
  | `rounded-badge` | 6px | Chips, tags, badges, count bubbles |
  | `rounded-button-sm` | 8px | Small buttons |
  | `rounded-control` | 10px | Buttons, list rows, square icon buttons |
  | `rounded-input` | 12px | Text fields, selects, text areas |
  | `rounded-card` | 16px | Cards, panels, disclosures |
  | `rounded-sheet` | 20px | Sheets, dialogs, popovers |
  | `rounded-container` | 24px | The hero, large containers |
  | `rounded-window` | 32px | Window-sized wrappers |
  | `rounded-full` | circle | Avatars, dots, the Add button, round icon buttons, segmented controls, progress bars |

- One containment layer: a form's groups (the When box, disclosures, field
  groups) are the cards, so the form itself does not go in a `Card`.
- Fixed bottom bars pad with `.pb-bar`: `max(16px, env(safe-area-inset-bottom))`.
  The page clears the tab bar with `.pb-safe`.
- A long screen keeps its one next step in reach with `ActionBar`, placed last.
  Below `lg` it is a full-bleed `.nav-surface` bar stacked on the tab bar (the
  shell publishes the bars' heights as `--tab-bar-height` and
  `--header-height`). At `lg` it is a `rounded-sheet` panel floating 24px off
  the bottom. At the end of the page it rests where it rode, and its material,
  hairline and shadow fade out over the last 16px of scroll, as iOS bars do at
  a scroll edge; on a page too short to scroll it is the button alone. While it
  shows, a control scrolled to stays clear of the header and both bottom bars.

## Navigation and structure

- Wide screens use a split view: a sidebar that folds to icons, separated
  from the screen by a hairline. Phones use the frosted tab bar.
- Segmented controls (`Segmented`) are a pill track in `surface-2` (a tinted
  track would read as an action), with the chosen segment raised as a solid
  pill with a soft shadow.
- Sheets (`Sheet`) slide up from the bottom on a phone, over a dimmed
  backdrop, with Apple's grabber (36 x 5px, rounded, ink at 30%), and settle in
  place as a dialog on a wide screen.
- A screen opened from a tab keeps that tab current: Trip settings, a new trip
  and Divert mark Trip; the recap and the legal pages mark More. Folded, the
  sidebar keeps the trip switcher as an icon button.
- A screen opened from another puts its way back above the eyebrow, at the
  leading edge: a chevron and the name of where it goes (`ScreenHeader`'s
  `back`). The `action` slot is for the screen's own actions.
- The trip screen says each thing once. The hero holds the countdown, what is
  left to fix and open warnings, and its Checks button is the screen's one
  way to Checks. Below it come any prompts, the group card, Next up, the
  timeline, what is not on a day yet and the budget, in that order. No stat
  tile or severity strip counts the fixes again.
- Overlays (bars, menus, popovers, sheets) use a material, never an opaque
  fill: `.nav-surface` (72%) or `.material-thick` (80%), each a 20px blur with
  saturation at 180%.

## Motion

- Two curves only: `var(--ease-spring)` = `cubic-bezier(0.25, 1, 0.5, 1)` for
  anything that responds to a touch, and `var(--ease-out)` =
  `cubic-bezier(0.16, 1, 0.3, 1)` for things arriving. Never `linear`,
  `ease-in`, `ease-out` or `ease-in-out`, and never Tailwind's default
  transition curve: any `transition-*` utility gets `duration-300` and
  `ease-[var(--ease-spring)]` beside it.
- Animate transform, opacity, colours and shadows only, never `transition-all`
  and never layout.
- `.press` on every control: scale 1.015 under a pointer (hover-capable
  devices only), an immediate dip to 0.96 at 80% opacity when pressed, and a
  spring back. `.liftable` does the same for tappable cards, plus a lifted
  shadow.
- Focus: a 2px outline in the primary, offset 2px, on everything, text fields
  included (their border also turns to the primary); white on a coloured
  hero. It shows at once, never faded in. Don't remove outlines.
- Motion marks a change of state, never decoration. Nothing loops except a
  loading skeleton. Nothing overshoots: no keyframe goes past 100% or rotates.
  A route change is one short fade (`--dur-micro`) on the main region, with no
  second entrance inside it. Numbers are shown at their values, not counted up.
- Reduced motion turns all of it off (see the end of `globals.css`).

## Components

- Buttons (`form.tsx`): `PrimaryButton` (primary fill, white text, 10px
  radius, 48px tall, full width) for the one thing a screen is for, and only
  one on screen at a time; `SecondaryButton` (primary wash, primary-hue text)
  for supporting actions; `BorderlessButton` (primary-hue text, a wash under a
  pointer) for quiet ones; `DestructiveButton` for deleting or replacing,
  always with a bin before words that say what goes: neutral (`surface-2`
  fill, ink text) while a tap only asks, and red (red wash, red text) on the
  step that confirms it; `RemoveButton` (secondary text, ink on the `surface-3`
  fill under a pointer, never red) for taking one entry out of a list. A link
  styled as a button uses the matching class string from `styles.ts`.
- Overriding a colour by adding a utility next to one already in a class
  string does not work reliably: Tailwind decides which of two same-property
  utilities wins, not the order they are written in. Use the right variant.
- Inputs: `TextInput`, `TextArea`, `Select`. They use 17px text, because
  Safari zooms into any field under 16px. Labels sit above, from `Field`,
  which also shows a validation `error` in the critical tone, with the stop
  shape. A hint or an error sits under the field, outside its label, and
  describes the control (`aria-describedby`), so it is not read as part of
  the control's name. `Field` hands the description to its one child:
  `TextInput`, `TextArea`, `Select` and `Segmented` pass it on to their
  control, and any other child must too. Their edge is `field-edge`, and
  their placeholder is `ink-soft`.
- Disabled, a button has `ink-faint` text on a `surface-3` fill (no fill on a
  borderless or remove button) and the not-allowed cursor.
- Empty states (`EmptyState`): a thin-stroke icon, a bold title, a sentence on
  why it is empty, and a required action that fills it.
- Icons: one set of line icons, `LineIcon` in `src/components/line-icon.tsx`,
  named for what each one depicts (`src/lib/icons.ts`), so data holds a name
  and never a drawing. Each is drawn in a 24 box with a 1.7 stroke, round caps
  and joins, no fills and no text, in `currentColor`, like the tab bar's. An
  icon sits beside a text label that names it and is `aria-hidden`. Country
  flags are the one emoji: no emoji stands in for an icon.
- Picking several from a long list (`InterestPicker`) is a list, not tiles:
  each row is its icon in `ink-soft`, the name over a one-line blurb, and a
  selection circle, with a `field-edge` ring unticked and a drawn check on a
  primary fill ticked. Rows are at least 44px tall, split by hairlines, with no
  border or fill of their own, and run in two columns from `sm` up.
