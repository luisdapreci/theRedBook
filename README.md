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

## Combat Transactions

Apply [supabase/migrations/20261018000000_combat_transactions.sql](supabase/migrations/20261018000000_combat_transactions.sql) before deploying the combat transaction changes. It assigns instance IDs to existing encounters and adds the combat commit RPC. Review the pending migration set before pushing it, and reload active clients after rollout.

Player attacks, Loremaster attacks, hero/foe Protection rolls, and encounter cleanup use atomic commits. Attack rolls are previews until resolved: payment, effects, and logging then commit together. Misses must be resolved too. Failed confirmations retain the same submission for retry while its dialog/card remains open; verify current state before closing and recreating an action after an uncertain save.

The combat RPC checks campaign membership, player ownership of hero changes, record versions, encounter identity, and role-restricted operations. Dice remain client-generated; the server checks their counts, faces, modifiers, and derived results. This is transaction reliability, not an anti-cheat system. Standalone combat-task and Fell Ability activation paths are not yet all transactional.

Run `npx vitest run src/rules/combat.test.ts src/app/campaigns/transactions.test.ts src/components/characters/sheet.interaction.test.tsx` for the focused combat checks, including a complete round, role enforcement, failed log writes, concurrent character changes, and idempotent retries.

## Tasks and Abilities

Combat tasks and supported Fell Ability activations now use the combat transaction RPC, including resource costs, target effects, activation counters, cancellation, and logging. Task failures must be resolved too. Main-action, secondary-action, Might, and opening-volley counters constrain repeat use; the controls expose spell-for-attack substitutions and enemy recovery from Hammering.

Apply [supabase/migrations/20261019000000_flame_of_hope.sql](supabase/migrations/20261019000000_flame_of_hope.sql) before deploying this batch. Flame of Hope uses a narrowly authorized wrapper around the combat transaction: it permits only bounded companion Endurance recovery and rolls that recovery back with the rest of the action. It does not permit arbitrary companion edits.

Cleaving grants a same-round, same-weapon follow-up after a recorded kill from failed Protection, not merely a zero-Endurance knockout. Hollow Steel adds one opening volley, including when the Loremaster allows none, but not when the heroes are surprised. Luminescence prevents recorded Bane-creature ambushes; location, range, visibility, and unidentified creatures still require Loremaster judgment. Continuing fire/smoke consequences are not fully automated.

## Content

`source/` holds the purchased PDFs and is git-ignored. Extracted game data goes to `content/` after manual review; drafts in `content/_drafts/` are git-ignored.
