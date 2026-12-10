# StudioAI

Live: https://studioai-indol.vercel.app

StudioAI is the web platform built from the Alee desktop assistant. Before first use, every new user goes through three steps at `/welcome`: import an avatar picture, add an Anthropic API key, and personalise the assistant. Each user then has:

- **their own avatar**: a photo whose background is removed in the browser (MediaPipe), with a size, a mirror option and an animation (calm, lively, still). The animation reacts while it listens, thinks, talks, succeeds or fails.
- **their own assistant**: name, greeting, language (Darija, French, English, Darija in Arabic script) and model.
- **design reviews**: drop or paste an image, then click 🎨 Design. You get a score out of 10 based on measured facts (palette, WCAG contrast, margins, balance) and a report you can download as a PDF or Markdown.

Next.js 16 (static pages), Supabase (accounts by e-mail, data, files), and Claude through **each user's own API key**. The key stays in their browser and never reaches our server.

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

- Claude: each user pays with their own key. Expect about $0.002 per message (Haiku 5.5) and about $0.05 per design review (Sonnet 5.5). Advise users to set a spending limit on their key.
- Photos are cut out on the device. Only the final PNG is sent, to the user's private Supabase folder.
- **Delete my account** removes the user's files, reports and profile.
