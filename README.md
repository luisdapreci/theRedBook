# The Red Book Companion

Private companion app for *The One Ring* 2nd Edition (Free League): character builder, dice, combat, journeys, compendium and soundboard. For personal use at one table; book content is never committed to a public location.

Stack: Next.js 16 (App Router) · TypeScript · Tailwind 4 · next-intl (EN/ES) · Supabase (auth, Postgres, Realtime) · Vitest · Vercel.

## Setup

1. `npm install`
2. Create a Supabase project, then copy `.env.example` to `.env.local` and fill in the URL and publishable key.
3. Apply the database schema: `npx supabase login`, `npx supabase link --project-ref <ref>`, `npx supabase db push`.
4. In the Supabase dashboard:
   - **Authentication > Sign In / Providers**: turn off "Allow new users to sign up" (invite-only).
   - **Authentication > URL Configuration**: set Site URL to your Vercel domain and add `http://localhost:3000/auth/callback` and `https://<your-domain>/auth/callback` to Redirect URLs.
   - **Authentication > Users > Invite user**: invite yourself (and later your players).
5. `npm run dev` and sign in at http://localhost:3000 with the invited email.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Dev server |
| `npm run build` | Production build |
| `npm run lint` / `npm run typecheck` / `npm test` | Checks (also run in CI) |

## Deploy

Import the private GitHub repo in Vercel and set the same env vars, with `NEXT_PUBLIC_SITE_URL` set to the production URL.

## Content

`source/` holds the purchased PDFs and is git-ignored. Extracted game data goes to `content/` after manual review; drafts in `content/_drafts/` are git-ignored.
