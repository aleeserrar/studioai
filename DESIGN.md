# StudioAI — design system

Direction: a familiar, precise AI workspace at the level of Figma and Claude. Calm for designers who keep it open all
day; the user's own character is the only playful element. Light and dark, following the system with a switch
(`localStorage['studioai.theme']`: `light` | `dark` | `system`, applied before first paint by the script in `layout.tsx`).

## Tokens (`src/app/globals.css`)

Every colour is a CSS variable set on `:root` and `.dark`, exposed to Tailwind as `--color-*`.

| Utility | Light | Dark | Use |
|---|---|---|---|
| `paper` | `#f7f7f8` | `#18181b` | app background |
| `surface` | `#fff` | `#212126` | cards, inputs, composer |
| `sunken` | `#f0f0f2` | `#121214` | sidebar, wells, hover fills, segmented controls |
| `ink` / `muted` | `#18181b` / `#5f5f6b` | `#ececf1` / `#a1a1ad` | text |
| `edge` | `#e3e3e8` | `#34343c` | every 1px border |
| `mint` / `mint-dark` | `#0b63ce` / `#0950a8` | `#2a6fd1` / `#3d82e3` | the one accent: primary actions, selection, focus (name kept from the old theme) |
| `accent-soft` | `#e8f1fc` | `#1b2b42` | soft accent fills (active toggles, notices, fixes) |
| `link` | `#0b63ce` | `#7cb4ff` | accent used as text |
| `ok` / `med` / `high` / `low` | green / amber / red / grey | lighter in dark | results only: good, warning, error, low priority |

Blue means "you can act"; green means "this is good". Never use the accent for a score.

## Type

Inter (`next/font`), body 14px, conversation 15px / 1.6. Titles `font-semibold` with `tracking-[-0.02em]`; section
titles are sentence case at 13–15px, no uppercase eyebrows. Numbers in scores and dates use `.tabular`.

## Shape and depth

Radii: 6px (small controls), 8px (buttons, inputs), 12px (cards, composer `rounded-2xl`). Depth comes from 1px
`edge` borders; the only shadow is `shadow-float` on the composer. Focus: 2px accent outline, or a 4px soft ring on
fields.

## Components

- **Shell**: 240px `sunken` sidebar (logo, nav with icons, account, theme switch) from `md`; a 48px top bar on phones.
- **Icons**: `src/components/Icon.tsx`, 24px line icons, stroke 1.75. No emoji in controls or labels.
- **Buttons**: `primary` (accent fill, white text), `btn` (surface + edge), icon buttons 28–36px with `hover:bg-sunken`.
- **Segmented control**: `sunken` track, selected item `surface` + `ring-edge` (theme switch, avatar tabs, login tabs).
- **Assistant**: grid areas `msgs / av / comp`; on `lg` the avatar gets its own 320px column. User messages are
  right-aligned bordered bubbles; answers are plain text with small icon actions (speak, copy), source chips and the
  report button.
- **Scores**: tinted tile (`bg-ok/12 text-ok`, `med`, `high`) with the number in tabular figures.

## Motion

Colour transitions only in the interface. The avatar keeps its own character animation (blink, bob, happy bounce).
