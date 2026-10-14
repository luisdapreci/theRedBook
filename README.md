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

## Transaction Safety

Apply [supabase/migrations/20261017000000_campaign_transactions.sql](supabase/migrations/20261017000000_campaign_transactions.sql) before deploying the transaction-enabled app. Review pending migrations first with `npx supabase db push --dry-run`, then apply the reviewed set with `npx supabase db push`. The new shared-action code fails closed if the migration is missing; there is no non-transactional fallback.

Company rests/awards, Fellowship Phases, Hope distribution, journey events, and activity completion commit through one PostgreSQL transaction. The RPC checks the Loremaster, company membership, and record versions before writing. Retry receipts prevent the same request from applying twice. Activity instance IDs prevent a completion request from affecting a replacement journey. Deploy during a quiet session and reload open clients afterward so they use the new request IDs and activity identities.

Character operations and campaign settings retry conflicting writes against fresh records. This preserves unrelated concurrent changes; absolute tracker edits still mean "set this value", not "add a delta". Same-page shared-action retries retain their request IDs, including after a lost response. Reloading the page discards pending client request IDs, so check the resulting state before repeating an action after a reload.

Run `npx vitest run src/app/campaigns/transactions.test.ts src/app/characters/actions.test.ts src/lib/action-request.test.ts src/components/campaigns/company-panel.test.tsx` for focused verification. Tests use development-only PGlite with the actual schema migrations, PostgreSQL constraints, and authenticated roles. They do not connect to Supabase or require Docker. Concurrent-writer tests use deterministic interleavings; they do not replace live multi-connection/load testing.

## Content

`source/` holds the purchased PDFs and is git-ignored. Extracted game data goes to `content/` after manual review; drafts in `content/_drafts/` are git-ignored.
