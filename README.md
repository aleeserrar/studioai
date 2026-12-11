# StudioAI

Runs locally for now (no public deployment): `npm run dev -- -p 3457`, then open http://localhost:3457. `.env.local` holds the Supabase project's two public values.

StudioAI is the web platform built from the Alee desktop assistant. Before first use, every new user goes through three steps at `/welcome`: add their own Anthropic API key (required), choose an avatar, and personalise the assistant. Each user then has:

- **their own avatar**, picked one of three ways:
  - a **character drawn by Claude** from a description, with the user's key (`src/lib/drawAvatar.ts`: Sonnet 5.5 writes an animated SVG in the house style; the SVG is cleaned against an allow-list before use and can be retouched);
  - a **ready-made character** (six SVG illustrations in `public/avatars`, drawn for StudioAI, with blinking eyes);
  - a **photo** whose background is removed in the browser (MediaPipe);
  - **videos**, as in the Alee desktop app: a looping clip at rest and an optional clip played while the assistant thinks or talks (15 s max each). `src/lib/videoAvatar.ts` cuts out every frame in the browser and records a "stacked" clip (colour on top, mask below); `src/components/AvatarVideo.tsx` plays it as a transparent animation with WebGL and cross-fades between the two clips.

  Each avatar has a size, a mirror option and an animation (calm, lively, still) that reacts while it listens, thinks, talks, succeeds or fails.
- **their choice of Claude model**: Haiku 5.5, Sonnet 5.5, Opus 5.5 or Fable 5.2, with Anthropic's prices shown. The 🧠 button sends one question to the next model up. Chat requests enable Anthropic's server-side fallback (`fallbacks: "default"`), so a request a model declines for policy reasons is retried on a suitable model.
- **their own assistant**: name, greeting, language (Darija, French, English, Darija in Arabic script) and model.
- **design reviews**: drop or paste an image, then click 🎨 Design. You get a score out of 10 based on measured facts (palette, WCAG contrast, margins, balance) and a report you can download as a PDF or Markdown.

Next.js 16 (static pages), Supabase (accounts by e-mail, data, files), and Claude through **each user's own API key**. With an account, the key is kept **only on the server**, encrypted in Supabase Vault, and never comes back to the browser: every Claude call goes to the `claude` Edge Function (`supabase/functions/claude/index.ts`), which checks the user's session, reads that user's key with the service role (`api_key_of`, not callable from the browser) and forwards the request to Anthropic, streaming the answer back. The function accepts only the Messages API with the four app models and a model lookup, and only from the app's origins. Saving a key goes through the same function (`/key`), which checks it with Anthropic before storing it; the browser can only get a hint (`my_api_key_hint`, last 4 characters). The function is deployed with "Verify JWT" off because it verifies the token itself. In local mode (no account) the key stays in the browser and calls go straight to Anthropic.

## Run locally

```bash
npm install
npm run dev            # http://localhost:3000
```

Without Supabase variables the app runs in **local mode**: no account, and everything is stored in the browser (IndexedDB).

To try the interface without an Anthropic key, start it with `NEXT_PUBLIC_ALEE_MOCK=1 npm run dev`. Fake responses then come from `/api/mock`, which is disabled in production. Use any key; `sk-ant-bad` simulates a rejected key.

## Claude subscription on your own Mac (local only)

With `STUDIOAI_CLAUDE_CODE=1` in `.env.local`, a StudioAI running on your Mac can answer through Claude Code
(`claude -p`), signed in with your Claude account (Pro or Max), like the Alee Mac app: no API credit needed, within your
subscription's limits. Settings → "Qui répond" switches between the subscription and the API key.

- `src/lib/claudeCode.ts` runs Claude Code (standalone install, or the copy inside the Claude app) and
  `src/app/api/local/v1/messages` turns its output into the Messages API stream the page already reads.
- It only answers with the variable set, on a `localhost` address, to this app's own page (same origin): another site
  open in the browser cannot use it.
- Never set the variable on a hosted server: a Claude subscription is for its owner, not for other people's requests.
  Online, each user brings their own API key.
- If Claude Code is not signed in: run `claude` in Terminal, then `/login`.

## Supabase setup (once)

1. Create a project at supabase.com.
2. In **SQL Editor**, paste and run `supabase/schema.sql`. It creates the tables, the per-user security rules, the private `avatars` and `designs` buckets, and the account-deletion function.
3. In **Authentication → URL Configuration**, set:
   - Site URL: `http://localhost:3457` (or the public address once the site is deployed);
   - Redirect URLs: `http://localhost:3457/**` (add the public address later).
4. In **Authentication → Email Templates → Magic Link**, add the code to the message so users can sign in on another device:
   `Ton code : {{ .Token }}`
5. Optional: for real traffic, set up your own SMTP in **Authentication → SMTP**. Supabase's built-in sender is limited to a few e-mails per hour.

## Deploying later

The site is not deployed at the moment (the Vercel project was deleted). To put it online again on any host that runs
Next.js: set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (never `NEXT_PUBLIC_ALEE_MOCK`), add the
public address to `ORIGINS` in `supabase/functions/claude/index.ts` (and redeploy that function), and add it to the
Supabase Site URL and Redirect URLs.

## Costs and privacy

- Claude: each user pays with their own key. Haiku 5.5 is the cheapest default; Opus 5.5 and Fable 5.2 cost 40 to 80 times more per token. A design review uses Opus 5.5, about $0.10; an avatar drawing uses Sonnet 5.5, about $0.05. Advise users to set a spending limit on their key.
- Photos are cut out on the device. Only the final PNG is sent, to the user's private Supabase folder.
- **Delete my account** removes the user's files, reports and profile.

## Design reviews

Opus 5.5 at high effort, structured JSON output, score computed by the app. Before the call the app measures the image
(`src/lib/analyze.ts`): palette, WCAG contrast against the background and zone by zone (4×4 grid, for text on photos),
margins and their balance, visual weight, symmetry. Claude locates every text block; the app turns the boxes into line
heights on a 390 px phone and finds shared and almost-shared edges. Each issue carries the exact values to change
(before → after). Pictures over ~3.6 MB are sent as JPEG so they stay under Anthropic's 5 MB per image.

Method also follows the Anthropic design plugin (knowledge-work-plugins: design-critique and accessibility-review):
design stage (exploration / refinement / final), first impression in 2 seconds and reading order, the 3 priorities at
the top, WCAG 2.1 criterion on each accessibility issue, contrast measured inside each text block (1.4.3) and, for UI
screens, touch targets measured against 44 × 44 px (2.5.5).
