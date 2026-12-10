# StudioAI

Live: https://studioai-indol.vercel.app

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

Next.js 16 (static pages), Supabase (accounts by e-mail, data, files), and Claude through **each user's own API key**. Claude calls go straight from the browser to Anthropic, never through our server. By default the key stays in the browser; a user can choose to keep it with their account (encrypted in Supabase Vault, read and written only through the `get_my_api_key` / `save_my_api_key` functions, each limited to the signed-in user) so it follows them to every device. The copy on a device is removed at sign-out.

## Run locally

```bash
npm install
npm run dev            # http://localhost:3000
```

Without Supabase variables the app runs in **local mode**: no account, and everything is stored in the browser (IndexedDB).

To try the interface without an Anthropic key, start it with `NEXT_PUBLIC_ALEE_MOCK=1 npm run dev`. Fake responses then come from `/api/mock`, which is disabled in production. Use any key; `sk-ant-bad` simulates a rejected key.

## Supabase setup (once)

1. Create a project at supabase.com.
2. In **SQL Editor**, paste and run `supabase/schema.sql`. It creates the tables, the per-user security rules, the private `avatars` and `designs` buckets, and the account-deletion function.
3. In **Authentication → URL Configuration**, set:
   - Site URL: your Vercel address (for example `https://alee.vercel.app`);
   - Redirect URLs: add `https://alee.vercel.app/login` and `http://localhost:3000/login`.
4. In **Authentication → Email Templates → Magic Link**, add the code to the message so users can sign in on another device:
   `Ton code : {{ .Token }}`
5. Optional: for real traffic, set up your own SMTP in **Authentication → SMTP**. Supabase's built-in sender is limited to a few e-mails per hour.

## Deploy on Vercel

This repository is connected to the Vercel project: every push to `main` deploys the site.


1. Push this folder to a GitHub repository.
2. In Vercel, choose **Add New → Project**, then import the repository.
3. Add these environment variables (from Supabase **Project Settings → API**; both values are public):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
4. Deploy. Do **not** set `NEXT_PUBLIC_ALEE_MOCK`.

## Costs and privacy

- Claude: each user pays with their own key. Haiku 5.5 is the cheapest default; Opus 5.5 and Fable 5.2 cost 40 to 80 times more per token. A design review uses Sonnet 5.5, about $0.05. Advise users to set a spending limit on their key.
- Photos are cut out on the device. Only the final PNG is sent, to the user's private Supabase folder.
- **Delete my account** removes the user's files, reports and profile.

## Design reviews

Opus 5.5 at high effort, structured JSON output, score computed by the app. Before the call the app measures the image
(`src/lib/analyze.ts`): palette, WCAG contrast against the background and zone by zone (4×4 grid, for text on photos),
margins and their balance, visual weight, symmetry. Claude locates every text block; the app turns the boxes into line
heights on a 390 px phone and finds shared and almost-shared edges. Each issue carries the exact values to change
(before → after). Pictures over ~3.6 MB are sent as JPEG so they stay under Anthropic's 5 MB per image.
