# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Designers and creative people (graphic designers, agencies, freelancers) who make logos, posters, social posts and
screens. They use StudioAI during their day: to talk with an assistant while they work, and to get a quick, argued
review of a visual before they send it to a client.

## Product Purpose
StudioAI is a working space with an animated AI assistant that has the user's own avatar. In one place the user can
talk with the assistant (text or voice, web search) and drop a design to get a scored review with measured facts and
exact fixes. Both jobs are equal: neither is a side feature. Success: a designer opens it every day and trusts the
review enough to change their design.

## Positioning
- The review is grounded in measurements the app computes on the image (palette, WCAG contrast overall and zone by
  zone, margins and balance, text size on a phone, alignments) and gives exact before → after values, not just opinions.
- The assistant is a character the user owns: drawn by Claude from a description, picked from ready-made characters,
  a cut-out photo, or cut-out videos, animated as it listens, thinks and talks.
- Each user pays with their own Anthropic API key, kept encrypted on the server and never sent back to the browser.

## Operating Context
Desktop browser next to design tools (Figma, Illustrator, Photoshop); images are pasted (⌘V) or dropped. Reports are
downloaded as PDF or Markdown to share. Runs locally for now at http://localhost:3457 (no public deployment).

## Capabilities and Constraints
- Pages: /login (e-mail code or link), /welcome (3 first-run steps: API key required, avatar, personalisation),
  / (assistant + design drop), /reports (list) and /reports/view (one report), /settings (avatar, model, key, account).
- Models: Haiku 5.5, Sonnet 5.5, Opus 5.5, Fable 5.2 with prices shown; reviews use Opus 5.5.
- Assistant languages: Darija (Latin letters), French, English, Darija in Arabic script. Interface chrome is French.
- Stack: Next.js 16 App Router (static pages), React 19, Tailwind v4, Supabase (auth, data, storage, Vault, Edge Function).
- Local mode (no account, browser storage) exists for development.

## Brand Commitments
Name: StudioAI. Nothing visual is fixed (logo, palette, type, avatars' presentation may all change); features must stay.

## Evidence on Hand
Six ready-made avatar SVGs in `public/avatars`; the default Alee picture `public/alee.png`. No testimonials, user
numbers or press: do not invent any.

## Product Principles
1. Two equal jobs, one space: talking and reviewing live side by side, never buried in menus.
2. Facts before opinions: show what was measured, then what to change, with exact values.
3. The user's own character and own key: personal, private, theirs.
4. Calm tool for working designers: it sits next to their design apps for hours.

## Accessibility & Inclusion
WCAG AA contrast (the product itself judges contrast, so it must pass its own test). Right-to-left text for Darija in
Arabic script.
