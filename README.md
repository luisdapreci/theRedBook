# The Red Book Companion

Private companion app for *The One Ring* 2nd Edition (Free League): character builder, dice, combat, journeys, compendium and soundboard. For personal use at one table; book content is never committed to a public location.

Stack: Next.js 16 (App Router) · TypeScript · Tailwind 4 · next-intl (EN/ES) · Supabase (auth, Postgres, Realtime) · Vitest · Vercel.

## Physical dice

Dice-based actions offer **Automatic** and **Physical dice** modes. Automatic is the initial default. A mode change applies to the current action; **Remember on this device** makes it the default across pages and later visits in this browser. It is not an account-wide setting. If browser storage is unavailable, the current choice remains usable and a notice explains that it cannot be remembered.

In Physical mode, roll at the table and enter each face in the labeled dice table, then choose **Calculate**. Feat dice offer 1-10, the Eye, and the Gandalf rune; Success dice offer 1-6, with the Success icon on 6. The app applies the same rules as automatic rolls, including Favoured/Ill-favoured, Hope, support, Weary, Miserable, and Shadow-side symbols. Fixed Feat results are shown rather than entered; magical tests do not request a Feat die.

The option covers character and adversary tests, authorized rerolls, book/encounter tables, Strider oracles and quests, journeys and chambers, hoards and blessings, the Nameless Thing generator, wounds/injuries, Mirror results, and character-creation dice tables. Required follow-up dice are requested in sequence. Duplicate creature results require another physical roll, not an automatic replacement. Missing or invalid faces never become random results.

Cancel discards the unfinished action without posting a roll, spending resources, or applying its consequences. Already completed rolls remain in history, and existing **Apply** controls still govern applying a completed result. If the underlying action changes while entering dice, restart with the updated context. Campaign consequences are revalidated server-side and committed through the existing atomic, retry-safe action flow.

Physical results use the normal result cards and campaign feed, without a separate label. Random name/trait suggestions, the ten-example Revelation suggestion picker, and internal IDs are unchanged. Actual book Revelation dice tables and the six-entry lifepath culture table do support physical entry.

## In-app confirmations

Character, campaign, combat, fellowship, portrait and treasure confirmations use a shared, localized popup instead of browser alerts. Actions run only after **Confirm**; **Cancel** or Escape dismisses the popup without changes. Keyboard focus starts on Cancel, stays inside the popup, and returns to the initiating control after dismissal. The popup fits narrow screens and scrolls for longer messages. Browser-managed installation prompts remain unchanged.

## Searchable dropdowns

All dropdowns use a shared parchment-and-red search menu rather than the device's native picker. Search ignores case and accents and includes option-group names. Arrow keys navigate available options, Home/End jump to the first/last result, and Enter selects. Escape or clicking outside cancels without changing the value; Tab continues through the form. Long options wrap in a scrollable, viewport-constrained menu. Search and empty-result messages follow the English/Spanish locale.

Use `SearchableSelect` from `src/components/ui/searchable-select.tsx` with ordinary `option`/`optgroup` children for single-choice dropdowns. It retains the actual select element for labels, disabled choices, controlled/default values, form resets and GET submission. Before hydration, the native picker remains usable.

## Account display names

Greetings use the account's `display_name`, `full_name` (including Google sign-in), or `name` metadata, in that order, before falling back to the saved profile name and email username. Blank metadata names are ignored. Apply [the display-name migration](supabase/migrations/20261024000000_profile_display_names.sql) with the normal Supabase migration workflow to backfill existing profiles and synchronize future account-name changes for campaign member lists. Profile names retain their 60-character limit; profiles without account-name metadata keep their existing names.

## Expired or revoked sessions

The authentication proxy validates the live Supabase session with `getUser()`, matching the content-access check. A still-signed JWT alone does not establish that its session exists. Invalid sessions reach the login page instead of looping between login and home; refreshed or cleared session cookies are preserved on redirects. Sign in again when a session has expired or been revoked.

## Character PDF export

The **Export PDF** button and its accompanying guidance appear at the bottom of the character sheet. The action fills the Dwarf, Elf, Hobbit or Men template automatically from culture. It runs in the browser using the displayed character, including pending tracker changes; it neither forces a save nor confirms that autosave succeeded. Finish editing details before exporting. Unsupported cultures produce an error rather than selecting the wrong design.

Original form fields stay editable. Overflow fields show `*`, with their complete values on continuation pages, alongside notes, additional equipment and fellowship details. Values follow the app's English/Spanish setting; the original template's printed English labels do not change. Portraits, transient combat/roll history and internal bookkeeping are excluded. This is not a backup/import format. Generated PDFs are downloaded locally and are not uploaded or stored by the app.

### Private-table provisioning

Export is disabled by default. The owner confirmed that the copies are owned and the app is internal to one table; this is not evidence of a broader redistribution license. No publisher hosting grant was independently verified. Provision only copies you are authorized to use in this private deployment; do not publish templates, put them in Git/public assets, or expand access without reviewing permissions.

1. Apply `supabase/migrations/20261023000000_character_sheet_templates.sql` through your normal migration process. It creates a private `character-sheet-templates` bucket with authenticated read access to exactly four filenames and no ordinary-user write policy.
2. As an authorized administrator, upload the four **unaltered** originals from `source/The One Ring Downloads/The One Ring - Character Sheets` into that bucket's root. Keep their original filenames. Never make the bucket public. The SHA-256 manifest in `src/lib/character-export/templates.ts` rejects wrong or modified files.
3. Set `NEXT_PUBLIC_CHARACTER_PDF_EXPORT_ENABLED=true` in the deployment environment and rebuild. Keep signups restricted to your table; never expose service-role credentials to the browser.
4. Check all four designs in your deployment, including a signed-out denial, and open/edit/save an exported text field and checkbox in your normal PDF reader.

The app requests templates through authenticated Supabase Storage only when exporting. No runtime access to `source/` is needed. Missing templates, access failures, unsupported glyphs and generation errors are shown with retry rather than downloading partial results.

PDF writing uses lazy-loaded `pdf-lib` and `@pdf-lib/fontkit`. Noto Sans is embedded without subsetting so supported characters remain available when editing the downloaded form. The font comes from the Noto project's `hinted/ttf/NotoSans/NotoSans-Regular.ttf`; its SIL Open Font License is retained in `public/fonts/OFL.txt`. This font license does not license the character-sheet artwork.

Run focused checks with `npx vitest run src/lib/character-export src/components/characters/export-character-button.test.tsx src/components/characters/sheet.interaction.test.tsx src/components/characters/sheet.test.tsx src/rules/character.test.ts src/rules/sheet-mechanics.test.ts src/proxy.test.ts`, then typecheck, lint, build and leak-check. Local-original tests verify the four hashes, fill both languages, reopen editable fields and render with PDF.js. They explicitly skip when the original PDFs are absent; synthetic-form, mapping, UI and storage-policy coverage still runs in CI.

Hosted-template access and manual editing in your chosen PDF reader must still be checked after provisioning. Automated edit/save/reopen and PDF.js rendering do not certify every PDF reader. Only the licensed font and its notice bypass the authentication proxy; the character sheets remain private.

## Link sharing previews

Open Graph and Twitter large-image cards use the app's localized name and description with a public 1200x630 PNG at `/share-preview.png`. The image contains only generic branding, not private table content. Signed-out links still redirect to login, which inherits the same preview; no crawler bypass is granted for characters or campaigns. Search indexing remains disabled.

English and Spanish use separate social descriptions (80–125 characters) and default meta descriptions (120–160 characters), with length checks in the metadata tests. The short in-app tagline is unchanged.

Set `NEXT_PUBLIC_SITE_URL` to the public HTTPS deployment origin before building (currently `https://the-red-book-companion.vercel.app`), never localhost in production. If unset, sharing metadata uses that production domain. The preview image uses fixed English branding; metadata follows the existing English/Spanish locale resolution.

Regenerate the committed image with `node scripts/generate-share-image.mts`. It uses `public/icons/icon-512.png`, the app's parchment/rubric/gold palette, and its Cinzel and EB Garamond font families. Generation requires network access to download the SIL Open Font License fonts from the Google Fonts repository; serving the committed PNG requires no font downloads. After deployment, verify that `/share-preview.png` returns HTTP 200 with `image/png` without signing in and that the final login HTML includes `og:image` and `twitter:card`. Platforms cache previews; request a refresh in their sharing debugger after deploying updates.

## Install the web app

Browser tab icons are explicitly declared in the root layout metadata: `/icon.svg` with `/icons/icon-192.png` as a PNG fallback. Keep these `icon` entries alongside the `apple` entry so the rendered page includes `rel="icon"`, not only `rel="apple-touch-icon"`. Both assets are public and available before sign-in.

The Android install name is **The One Ring Red Book Companion**. Both manifest name fields use this full name so the launcher does not fall back to "Red Book"; launchers may visually truncate long labels. Existing installations may take time to refresh the name after deployment.

Choose **Install app** on the home screen's main menu (**Instalar aplicación** in Spanish). When the browser makes a native installation prompt available, the button opens it directly. Otherwise, it shows manual installation instructions, including Safari's Share > Add to Home Screen flow on iPhone/iPad. Installation availability is controlled by the browser and requires HTTPS (or localhost for development).

The button hides in standalone mode and after the browser reports a completed installation. Dismissing a prompt does not reuse the consumed event; users can use the browser menu or a fresh prompt when the browser offers one. Install prompt capture persists across client-side navigation. The manifest includes 192px and 512px PNG icons generated from the existing app icon. Installation does not add offline support; normal sign-in and network requirements still apply.

## Responsive Layout

The app stays mobile-first. From 1024px, the main workspaces expand up to 1600px with wider gutters. Home, character and campaign libraries add desktop card columns; Compendium and Guides use multi-column results. The dice roller places results beside its controls, guide details place procedures beside the quick reference, and wide character/campaign views use additional panel columns. Maps use a desktop thumbnail rail beside the viewer.

Character creation, campaign forms and sign-in remain constrained for comfortable input, and guide prose keeps a readable line length. Below the desktop breakpoints, content retains its stacked layout and reading order. No desktop-only navigation or gameplay behavior is introduced.

## Public legal pages

`/terms` and `/privacy` provide English/Spanish Terms of Service and Privacy Policy pages. Both bypass session validation and can be opened without signing in, including when authentication is unavailable. All existing gameplay routes remain protected. A shared footer links to both pages from the sign-in screen and the rest of the app.

The text covers account and campaign data, Supabase/Vercel/Google, uploaded portraits, cookies and browser preferences, local-only soundboard audio, and requests to `luisdapreci@gmail.com`. Review the text with qualified legal counsel and confirm it matches actual hosting, retention, and operating practices before relying on it as a published policy. Keep both translations and the revision date in sync when practices change.

## Soundboard

The native `/soundboard` page is available to **Loremaster accounts** (`app_metadata.account_role = 'loremaster'`) through the home card. Players cannot open the route or receive its catalog. The interface follows the Companion's English/Spanish and responsive layouts; soundtrack titles retain their original names.

The metadata catalog comes from [TheOneRingSoundBoard](https://github.com/luisdapreci/TheOneRingSoundBoard/tree/0c1e594677496cbf36c9126c7467c295e17c25e7): 219 tracks, 44 tags across Mood, People (source: Race), Region and Scene, and 1,134 associations. Track-name search and selected categories combine with AND. Ordering matches the source's film/disc/track ordering, with a track-ID tie-breaker. The 84 Hobbit entries have missing film/disc/track metadata in the source: these values remain null and sort first, rather than being invented. Original folder paths provide context for these tracks.

### Using your own audio

1. Open Soundboard as a Loremaster and choose **Add a folder** or **Add audio files**. You can add the two soundtrack folders separately. Browsers without folder selection can use the multiple-file picker.
2. Original paths are matched first, then filenames only when unambiguous. Existing assignments are retained; the selection summary reports matched, duplicate, ambiguous, unmatched and unsupported files.
3. Use **Choose file** or **Replace file** on an individual track for renamed or ambiguous recordings. The original expected path appears in that control. Unmatched catalog entries cannot play until a file is assigned.
4. Press **Play**. The mini-player stays available while navigating to characters, campaigns, dice, and other pages. Pause retains the position; Stop rewinds to the beginning. Only one track plays at a time, with optional looping and volume control.
5. Use **Add to queue** to play tracks in order. Adding a track starts playback when no track has started or the last track has finished. Otherwise it joins **Up next** in the mini-player, where you can remove individual entries (including repeated tracks) or **Clear queue** without interrupting the current track. **Next** skips to the next queued track. **Play** on a track plays it immediately without changing the queue. Pause and Stop hold the queue until you press Play or Next. Loop repeats the current track until disabled or skipped with Next.

Audio stays on the device: **no recordings are bundled, uploaded, stored in Supabase, or transmitted to other players**. Use recordings you are authorized to use. There is no Python backend to run.

Files, their assignments, and the queue are held only in memory. A full reload, sign-out, account change, or closing the tab clears them; navigating within the app does not. Clear local library stops playback, empties the queue, and releases all assignments. Replacing a local file updates its queued entries and stops it if currently selected. Only volume and loop preferences are saved in browser storage (default: 50% volume, looping off); reloading never starts playback automatically. Browser storage failures show a warning while controls continue to work for the current session.

Actual format support depends on the browser. If playback fails, the queue pauses: retry with Play, skip with Next, or replace the file with a supported, undamaged recording. On mobile browsers that ignore programmatic volume, use the device's volume buttons. Background playback can also be limited by the operating system. Saved playlists, mixing and synchronized playback are not included.

### Updating and checking metadata

With Node 24 and a separately obtained SQLite metadata database, run:

```powershell
node scripts\import-soundboard.mts "C:\path\to\lotr_soundboard.db" <upstream-commit-sha>
npx vitest run src\lib\soundboard src\components\soundboard\soundboard.test.tsx src\app\soundboard\page.test.tsx scripts\import-soundboard.test.ts
npm run typecheck
npm run build
npm run leak-check
```

The importer reads SQLite without modifying it, records its SHA-256 and upstream revision, and rejects malformed records or broken associations rather than silently dropping them. New tag IDs/categories require corresponding contract and EN/ES label updates. The catalog is loaded server-side after authorization and is not imported into the public JavaScript bundle. No database or storage migration is required.

Automated coverage includes import fidelity, matching, controls, errors, cleanup, role restrictions, navigation/locale persistence and preferences-only storage. Media behavior is mocked in component tests; it does not certify real browser decoding or audible playback. Live anonymous redirect was checked, but authenticated browser playback/mobile verification remains outstanding: Google rejected sign-in in the integrated test browser. Verify selecting a local recording, playing it, navigating between pages, switching language, pausing/stopping, and signing out in your normal browser.

## Mechanics Guides

The authenticated `/guides` library contains fourteen English/Spanish guides: seven shared Core references, two Loremaster references and five Strider guides. Each has an always-visible quick reference, expandable procedures, common mistakes, worked examples and related guides. Filter by audience, ruleset or mechanic, or find guides through Compendium search. Audience labels do not restrict access.

Rules are summarized from the supplied Core Rulebook, Loremaster Screen and Strider Mode. Citations beside each rule distinguish printed book pages from PDF locations; the screen uses PDF pages because its internal page labels refer back to Core. Both languages cite the supplied English editions. The app does not host the PDFs or add gameplay automation.

Guide data uses a separate server-only loader and is excluded from character/campaign payloads and public JavaScript. Authoring requires complete Spanish text, valid citation targets and related-guide links. Run `npx vitest run src/content/content.test.ts src/content/search.test.ts src/app/guides/guides.test.tsx` for focused checks, then the normal typecheck, lint, tests, build and leak-check gates. See [CONTENT_AUDIT.md](CONTENT_AUDIT.md#mechanics-guides) for source discrepancies and verification limits.

## Source Provenance and Accuracy Review

Every curated citation identifies a document in [the source registry](content/provenance/documents.json), its printed or PDF page convention, and its one-based PDF location. The registry fingerprints the supplied PDFs/images with SHA-256 and records pagination offsets. `printing: null` explicitly means unknown: a filename or hash is not evidence of a publisher's printing number. Errata and superseded source records can be linked separately without changing global revision precedence.

The two sample Treasure Indexes have distinct document IDs, including in Compendium citations. Pregen sheets identify their own PDFs rather than the Core/Starter book alone. [The map manifest](content/maps.json) is also the renderer's single source of truth for source documents and ordered PDF pages; PNG maps use an empty page list. Rendering refuses changed source hashes or dimensions.

[The record review ledger](content/provenance/reviews.json) stores a reviewer, method, checked fields, evidence pages and source hashes, and the SHA-256 of each complete curated record. `sourceHashes` freezes all dependencies, including linked errata and superseded documents; `evidence` identifies the pages actually used in the assessment. Reference aliases also use `recordDependencies` to freeze the exact target records they were compared against, so changing a target invalidates its related-source review.

`verified` means the stored claims and recorded scope were checked, including any explicit warnings about incomplete source rules. It does not establish an unspecified mechanic merely because its warning is accurate. `adjudicated` records a separate, explicit user-approved ruling, including the exact field values, rationale and recording date; it must never be counted as publisher verification. `discrepancy`, `unresolved`, and `unreviewed` are not approval. An AI-assisted review is not human sign-off. Nested unsourced fields inherit their containing record's review; composite tables and guides are fingerprinted in full. The ledger does not certify every rule's executable implementation.

Run `npm run test:provenance` to validate document references, page ranges/offsets, map origins, complete review coverage and review freshness. These checks run in the normal CI suite without purchased files. When `source/` is present, the same command also verifies every registered file hash and PDF page count; without it that local-file test is explicitly skipped. Run `npx vitest run scripts/content-audit.test.ts -t "local source audit"` to additionally compare the extracted page text with the original PDFs. Neither check substitutes for semantic or visual review: PDF widgets, skill dots and die glyphs can be absent from extracted text.

When editing content, review the changed record and update its ledger entry deliberately. The record fingerprint is SHA-256 of UTF-8 JSON with object keys sorted recursively (array order preserved, no whitespace); source evidence must retain the exact registry hash. A changed source or record invalidates its old evidence. Do not refresh hashes or mark records verified merely to silence a failing check. Preserve unresolved upstream issues, such as Moria's `page XX` references, separately from import defects. See [F20](CONTENT_AUDIT.md#f20-provenance-and-record-review) for the current audit outcome and limits.

Approved rulings are not inferred from existing values. Obtain explicit user approval before adding a `ruling`; validation requires `adjudicated` status and checks that every approved value still matches its record. Six rulings preserve existing local values. Two additional approved adaptations use current Core virtues for the Balin and Bilbo Starter templates instead of claiming their original Starter wording is identical. These choices are not publisher errata.

Where established, pending `corrections` contain record-relative JSON pointers, proposed values and reasons. They are audit recommendations, not automatically applied patches; resolve rule-version and gameplay implications before applying them.

The discrepancy follow-up applies official errata and inherited abilities to the named Core adversaries and Orc Drummer, and corrects the six Nameless Thing Eye/Gandalf endpoints. Dagger's already implemented Pierce exception is now explicit in its curated text and search results.

Fiery Blow is an optional special-damage result, not automatic fire damage on every hit. Each selected use costs one Success icon and may be repeated; the server and EN/ES combat controls enforce the shared icon budget for all six affected attacks. Attack `fire` stores the available severity; `fieryBlows` in a committed foe action stores the selected count, defaulting to zero. Retaliatory Flame of Udun remains a separate ability. Deathless cannot cancel Bane-of-Undead Wounds or restore fatal Bane damage, and cannot be used to heal a merely injured foe.

New Balin/Bilbo imports include all three virtues under the approved Core policy, while retaining their printed attributes, skill ranks, favoured marks and base totals. The adaptation is shown before creation and saved in character notes. Existing saved characters are not rewritten. Reload clients when deploying these corrections; source-driven behavior changes apply to subsequent encounter actions. More complex spell consequences and narrative decisions remain manual or assisted where no dedicated workflow exists.

## Adding a Source Book

See the [source intake plan](docs/source-intake/SOURCE_BOOK_PIPELINE.md) for the proposed hybrid workflow, book-level coverage packet, approval gates, reusable AI prompt and implementation backlog. It reuses the existing source registry and review ledger, and permits explicitly scoped reference releases without claiming unimplemented gameplay support. Intake tooling is planned, not yet implemented.

## Setup

1. `npm install`
2. Create a Supabase project, then copy `.env.example` to `.env.local` and fill in the URL and publishable key.
3. Apply the database schema: `npx supabase login`, `npx supabase link --project-ref <ref>`, `npx supabase db push`.
4. In the Supabase dashboard:
   - **Authentication > Sign In / Providers**: turn on "Allow new users to sign up". Keep anonymous sign-ins disabled and email confirmation enabled.
   - **Authentication > URL Configuration**: set Site URL to your Vercel domain and add `http://localhost:3000/auth/callback` and `https://<your-domain>/auth/callback` to Redirect URLs.
   - Enable Google using the steps below. For email links to reach arbitrary player addresses, configure custom SMTP; Supabase's built-in mail service restricts recipients and is not suitable for general signups.
5. `npm run dev` and sign in at http://localhost:3000 with Google or an email link. New accounts and profiles are created automatically; no administrator invitation or manual user creation is needed.

Anyone who reaches the app URL can now register; the URL is not an invitation token or access secret. Authentication is still required, new accounts default to player access, and existing character ownership, campaign membership and Loremaster restrictions remain in place. Player-visible shared content becomes available to anyone who signs up.

For an existing deployment, enable **Allow new users to sign up** in the hosted Supabase dashboard and deploy the updated app. The local `supabase/config.toml` setting does not update the hosted project automatically. No database migration is required: the existing auth-user trigger creates profiles.

## Google Sign-In (Free Tier)

Google OAuth does not require custom SMTP, a paid domain, or a Supabase upgrade. Free-plan usage limits still apply. Email links remain available as a fallback, subject to Supabase's email delivery restrictions.

1. Create a Google Cloud project and configure Google Auth Platform branding and audience. Use only the `openid`, email and profile scopes. For access without manually adding test users, use an **External** audience and publish the consent screen to **In production**. Testing mode still requires each Google account to be added as a test user; satisfy any Google publishing requirements shown in the console.
2. Create an OAuth client of type **Web application**. Add the production app origin and `http://localhost:3000` as authorized JavaScript origins. The authorized redirect URI is **the Supabase callback**, not the app callback: `https://vqiicarewasxelhxrumz.supabase.co/auth/v1/callback` for the linked project (replace the project ref for other deployments).
3. In Supabase **Authentication > Sign In / Providers > Google**, enable Google and enter the client ID and client secret. Keep nonce checks enabled. Store the secret only in Supabase or secure deployment tooling, never in source control, chat, or `NEXT_PUBLIC_*` variables.
4. Enable **Allow new users to sign up**. Google sign-in creates new accounts automatically, without custom SMTP or the Admin API. Existing users should choose the Google account with the same verified email as their app account. Never expose an admin/service-role key in browser code.
5. Keep the app's `/auth/callback` URLs in Supabase's redirect allow list. The server action uses the requesting origin so the PKCE verifier and callback stay in the same browser origin during local development and production.
6. Verify both an existing account and a Google account that has never used the app can sign in, cancellation returns to login, and successful sign-in returns to the requested page. Also verify a new email address can request and redeem a link when custom SMTP is configured. Provider credentials, a real Google account and email delivery are required for these end-to-end checks.

The Google button uses Google's official mark from https://developers.google.com/identity/images/g-logo.png. No Google SDK or additional package is loaded in the browser. Avoid an unrestricted `supabase config push`: review config drift and provider credentials first so deployment does not overwrite hosted authentication settings.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Dev server |
| `npm run build` | Production build |
| `npm run lint` / `npm run typecheck` / `npm test` | Checks (also run in CI) |

`npm run typecheck` generates Next.js route types before running TypeScript, so it works on a fresh checkout without first running the dev server or a production build.

## Deploy

Import the private GitHub repo in Vercel and set the same env vars, with `NEXT_PUBLIC_SITE_URL` set to the production URL.

## Navigation Performance

Routes share a localized, reduced-motion-aware loading skeleton so dynamic navigation can show feedback while server data loads. Character and campaign detail loaders use React's request-scoped `cache` to share work between page rendering and metadata; private records are not cached across requests or users. Independent authentication/profile and record reads run concurrently, with existing access checks and realtime behavior preserved.

Run `npm test -- "src/app/loading.test.tsx" "src/app/characters/[id]/page.test.tsx" "src/app/campaigns/[id]/page.test.tsx"` for loading-feedback and query-scheduling regressions. These unit tests do not measure production latency or exercise React's server-render cache lifetime.

After deployment, measure authenticated first and repeat transitions through characters, campaigns, compendium and maps. Compare click-to-feedback and click-to-usable time, server response time, transferred page data and JavaScript under the same network conditions. Check Vercel compute/Supabase region alignment before changing deployment settings. No production speedup percentage has been established yet.

## Transaction Safety

Apply [supabase/migrations/20261017000000_campaign_transactions.sql](supabase/migrations/20261017000000_campaign_transactions.sql) before deploying the transaction-enabled app. Review pending migrations first with `npx supabase db push --dry-run`, then apply the reviewed set with `npx supabase db push`. The new shared-action code fails closed if the migration is missing; there is no non-transactional fallback.

Company rests/awards, Fellowship Phases, Hope distribution, journey events, and activity completion commit through one PostgreSQL transaction. The RPC checks the Loremaster, company membership, and record versions before writing. Retry receipts prevent the same request from applying twice. Activity instance IDs prevent a completion request from affecting a replacement journey. Deploy during a quiet session and reload open clients afterward so they use the new request IDs and activity identities.

Character operations and campaign settings retry conflicting writes against fresh records. This preserves unrelated concurrent changes; absolute tracker edits still mean "set this value", not "add a delta". Same-page shared-action retries retain their request IDs, including after a lost response. Reloading the page discards pending client request IDs, so check the resulting state before repeating an action after a reload.

Run `npx vitest run src/app/campaigns/transactions.test.ts src/app/characters/actions.test.ts src/lib/action-request.test.ts src/components/campaigns/company-panel.test.tsx` for focused verification. Tests use development-only PGlite with the actual schema migrations, PostgreSQL constraints, and authenticated roles. They do not connect to Supabase or require Docker. Concurrent-writer tests use deterministic interleavings; they do not replace live multi-connection/load testing.

## Content Visibility

Maps, guides and lore entries require an explicit `visibility` of `player` (available to players and Loremasters) or `loremaster` (Loremaster-only). Missing or invalid values fail schema validation. Guide `audience` remains a separate intended-reader label, not an access-control decision.

The approved classification includes 8 player-visible and 13 Loremaster-only maps, 12 player-visible and 2 Loremaster-only guides, and 4 player-visible and 251 Loremaster-only lore entries. Shared core and all Strider guides are player-visible; the two dedicated Loremaster guides are restricted. The general Wilderland lore is player-visible. The remaining lore and maps retain their approved conservative Loremaster-only classification; this does not claim every restricted entry contains spoilers.

Guide and map routes, related-guide links, and compendium guide/lore results enforce these labels before searching, counting, rendering, or signing map URLs. Restricted direct URLs return not found. Content access uses the fresh Supabase user's admin-controlled `app_metadata.account_role`: only the exact value `loremaster` grants access to restricted content; missing and unknown values default to player. Editable `user_metadata` and campaign membership cannot grant account-wide access. Campaign ownership and permissions are unchanged.

Apply [supabase/migrations/20261022000000_content_visibility.sql](supabase/migrations/20261022000000_content_visibility.sql) before rollout in other environments, after reviewing `npx supabase db push --dry-run`. It has been applied to the linked project; a subsequent dry run confirmed no pending migrations, and a database query verified the 8 player-visible / 13 Loremaster-only map entries and replacement policy. It replaces the broad signed-in map storage read policy with a private allowlist and a fresh database account-role check, covering both full images and previews. Unknown map objects are denied even to Loremasters. Map classification changes require a corresponding allowlist migration; the PostgreSQL regression checks parity with the JSON manifest.

New map URLs expire after five minutes. Signed URLs are bearer links and can be shared until expiry; previously issued one-hour URLs are not revoked by this migration. Role changes affect new requests, not copies or previously delivered content. The scope is classified maps, guides and lore entries: other compendium collections, including adversaries, tables and treasures, are not newly classified or restricted by this batch.

Run `npx vitest run src/content/content.test.ts src/lib/content-access.test.ts src/lib/map-storage.test.ts src/app/guides/guides.test.tsx src/app/maps/maps.test.tsx` for classification, spoofed-role, route, search and PostgreSQL storage-policy checks. Live signed-in browser and hosted storage-service verification remain outstanding.

## Combat Transactions

Loremaster adversary cards have a labeled Remove button in the header, separate from the Out checkbox, with a minimum 44px touch target. Removal still requires confirmation; use Out to keep a defeated adversary in the encounter.

Apply [supabase/migrations/20261018000000_combat_transactions.sql](supabase/migrations/20261018000000_combat_transactions.sql) before deploying the combat transaction changes. It assigns instance IDs to existing encounters and adds the combat commit RPC. Review the pending migration set before pushing it, and reload active clients after rollout.

Player attacks, Loremaster attacks, hero/foe Protection rolls, and encounter cleanup use atomic commits. Attack rolls are previews until resolved: payment, effects, and logging then commit together. Misses must be resolved too. Failed confirmations retain the same submission for retry while its dialog/card remains open; verify current state before closing and recreating an action after an uncertain save.

New encounters begin with opening volleys (round 0). Only eligible ranged attacks can be saved in this phase; melee attacks and combat tasks, including Battle, wait until the Loremaster selects **To close quarters**. The sheet disables these unavailable actions and explains exhausted or surprised volleys. Battle uses the hero's main action; its next-attack advantage remains available in the next round. Known server rejections are shown with their actual reason instead of the generic uncertain-save warning; unexpected receipt/RPC failures are logged server-side without roll or character payloads.

The combat RPC checks campaign membership, player ownership of hero changes, record versions, encounter identity, and role-restricted operations. Dice remain client-generated; the server checks their counts, faces, modifiers, and derived results. This is transaction reliability, not an anti-cheat system. Standalone combat-task and Fell Ability activation paths are not yet all transactional.

Run `npx vitest run src/rules/combat.test.ts src/app/campaigns/transactions.test.ts src/components/characters/sheet.interaction.test.tsx` for the focused combat checks, including a complete round, role enforcement, failed log writes, concurrent character changes, and idempotent retries.

## Tasks and Abilities

Combat tasks and supported Fell Ability activations now use the combat transaction RPC, including resource costs, target effects, activation counters, cancellation, and logging. Task failures must be resolved too. Main-action, secondary-action, Might, and opening-volley counters constrain repeat use; the controls expose spell-for-attack substitutions and enemy recovery from Hammering.

Apply [supabase/migrations/20261019000000_flame_of_hope.sql](supabase/migrations/20261019000000_flame_of_hope.sql) before deploying this batch. Flame of Hope uses a narrowly authorized wrapper around the combat transaction: it permits only bounded companion Endurance recovery and rolls that recovery back with the rest of the action. It does not permit arbitrary companion edits.

Cleaving grants a same-round, same-weapon follow-up after a recorded kill from failed Protection, not merely a zero-Endurance knockout. Hollow Steel adds one opening volley, including when the Loremaster allows none, but not when the heroes are surprised. Luminescence prevents recorded Bane-creature ambushes; location, range, visibility, and unidentified creatures still require Loremaster judgment. Continuing fire/smoke consequences are not fully automated.

## Journeys and Solo Play

Journey creation offers Core, Moria, Hobbit Walks, and Strider rules. Core duration uses stored hard-terrain hexes. Select each traveller's mount explicitly; its Vigour is applied once at journey completion. Arrival recovery is limited to the latest journey's remaining Fatigue and cannot be repeated.

Hobbit Walks track miles, seasonal Fatigue, and each traveller's TRAVEL roll per event. There is no second arrival TRAVEL roll. Strider journeys use one active hero without assigned party roles, with imported event details and manual resolution for Noteworthy Encounters.

For persisted solo play, create a campaign, link your Strider hero as its owner, and use the campaign's journey and Fellowship controls. With one active Strider hero, Fellowship is base 3 plus bonuses; the usual pool refresh, Hope distribution, and Fellowship Phase controls apply. Base TN 18/20 is a separate character setting, so a short-campaign or pregen TN does not grant Strider benefits.

The solo panel includes 36 Patron quest prompts, selectable or rolled, also indexed in the compendium. In an active encounter, a Strider hero in Skirmish stance can select a ranged weapon and attempt Escape. A successful committed roll leaves combat without damage; a failure still uses the action and roll costs. Escaped heroes are excluded from subsequent enemy targeting.

Solo Eye updates automatically for non-combat sheet rolls and actual Shadow gains. Fortune/Ill-fortune and Revelation apply their Eye effects, and starting Eye includes the Grey Wizard modifier. The open Fellowship Phase is the single source for solo phase status, advancement and automatic Eye tracking. Use **Manage Fellowship Phase** to reach recovery controls; ending the phase resets and resumes Eye tracking. The old independent solo-phase toggle is no longer used. Magical visibility remains an explicit 0-3 choice after magical successes. Manual tracker edits and narrative exceptions remain overrides, not inferred rules.

Run `npx vitest run src/rules/treasure.test.ts src/rules/combat.test.ts src/app/campaigns/transactions.test.ts src/components/characters/sheet.interaction.test.tsx src/content/search.test.ts` for focused Strider verification. Standalone Eye updates do not have combat-style replay receipts; inspect the score before repeating an uncertain save.

This batch requires no new migration beyond the transaction migrations above. Perilous areas remain manual, map selection does not select a ruleset, and a campaign-free solo lifecycle is not implemented. See [CONTENT_AUDIT.md](CONTENT_AUDIT.md) for remaining source and workflow gaps.

Run `npx vitest run src/rules/activities.test.ts src/rules/moria.test.ts src/rules/character.test.ts src/rules/fellowship.test.ts src/app/campaigns/transactions.test.ts src/components/campaigns/campaign-hub.test.tsx` for focused verification.

## Supporter Accounting

A hero can offer one-use support to a named campaign companion's Skill roll using one of their own trained Skills. Only that hero's owner or the Loremaster may authorize the offer. The recipient selects it in the roll dialog; the supporter spends 1 Hope when the roll commits, not when the offer is made. Support gives +1d, or +2d when the recipient is the supporter's Fellowship Focus. Attacks and Protection do not accept support.

Offers can be revoked, expire after eight hours, and are tied to the encounter/round when made during combat. Supported commits atomically record payment, the roll, offer consumption, and tracked activity/task effects. Retrying the same committed request cannot charge twice. The table must still approve the relevance of the supporting Skill and the circumstances.

Apply [supabase/migrations/20261020000000_roll_support.sql](supabase/migrations/20261020000000_roll_support.sql) before deploying supporter accounting. It has been applied to the linked project, and a subsequent dry run confirmed the database is up to date. For other environments, review pending migrations with `npx supabase db push --dry-run` before applying the reviewed set. Reload clients after rollout. Without the migration, support offers and commits are unavailable; they do not fall back to free bonuses.

Run `npx vitest run src/rules/fellowship.test.ts src/app/campaigns/transactions.test.ts src/components/characters/sheet.interaction.test.tsx` for focused consent, payment, retry and UI verification.

## Fellowship Progression and Heirs

Start a Fellowship Phase from the Company controls, choose its undertakings, then make advancement purchases on each hero's sheet. The "Fellowship Phase: spend points" button is disabled outside an open Fellowship Phase. The phase stays open until explicitly ended. Its identity, selected undertakings, recovery and purchase allowances persist across reloads. Each Skill and Combat Proficiency can rise once per phase; only one Valour or Wisdom rank may be purchased. Linked heroes cannot reset these allowances through the standalone sheet controls.

Unlinked heroes can open/end a phase on their sheet. Raise an Heir, Heal Scars, Recount a Story and Visit the Treasury share its single implemented undertaking allowance; Company heroes use their recorded choices. Speak No Evil is a separate once-per-phase Elf-land benefit. Yule points are awarded at phase opening, not by a second advancement-panel button. Narrative eligibility and outcomes remain adjudicated.

If a hero joins a campaign with an earlier standalone phase still open, the campaign lists that hero and blocks starting another phase. Follow the sheet link and **End Fellowship Phase** under Rest & recovery; detaching the hero is not required. Company-owned phases still require the Loremaster's company controls. Undertaking buttons use the same eligibility rules as the server, so a second undertaking or an already completed choice is disabled rather than offered and then rejected. In standalone play, the first undertaking action consumes that phase's choice; Recount a Story must be chosen instead of, not after, raising an heir.

Creating a ready, named heir requires the parent's owner and a parent not already marked retired or succumbed. The server validates inherited gear against the heir's culture. One database transaction creates the heir, transfers selected items and their Rewards/notes, retires the parent, and records the result. Failed transactions leave everything unchanged. Replaying the same request returns the same heir; another request cannot create a second successor. A per-parent browser request ID survives reload when storage is available, but the creation draft is not persisted. Choose the heir in campaign membership separately after creation.

Apply [supabase/migrations/20261021000000_heir_succession.sql](supabase/migrations/20261021000000_heir_succession.sql) before rollout. Review pending migrations with `npx supabase db push --dry-run` before applying the reviewed set. This migration has been applied to the linked project, and a subsequent dry run confirmed the remote database is up to date. Heir creation fails closed without it; reload clients after rollout. Existing historical phases and purchases are not reconstructed.

Run `npx vitest run src/rules/advancement.test.ts src/rules/fellowship.test.ts src/rules/treasure.test.ts src/app/campaigns/transactions.test.ts src/components/campaigns/company-panel.test.tsx src/components/characters/sheet.interaction.test.tsx` for focused checks. PostgreSQL tests cover rollback, ownership, stale versions, retry receipts, cultural restrictions, and persistent phase allowances. Live signed-in multiplayer behavior remains unverified.

## Campaign freshness and audit safeguards

Campaigns refresh their server snapshot when the realtime channel connects or reconnects, when the page is restored, and when the tab becomes visible. Refreshed state, heroes, rolls, encounters and activities replace their initial cached values without remounting the whole hub. Connection and campaign-save failures are displayed with retry. The top Fellowship counter is the **current** rating; the calculated rating below explains what the next pool refresh will use.

Dice previews and execution share one Feat-dice count, including cancelled modifiers, forced faces and Magical success. Each generated hoard has a claim ID: collecting its share disables that result, and the most recent 100 claim IDs are retained in the character JSON to make uncertain-save retries idempotent. Rolling a new hoard creates a new claim; ordinary narrative Treasure awards are unchanged. Older characters receive an empty claim history when parsed; no database migration is required.

The Compendium has 60-entry pages, preserves search/type/book filters in navigation, and resets pagination on a new search. Invalid page numbers are normalized and out-of-range pages are clamped. A bilingual notice distinguishes original English rule entries from localized guides and controls.

Audit regressions are covered by `src/components/characters/audit-regressions.test.tsx`, `src/components/campaigns/campaign-hub.interaction.test.tsx`, the guide-page tests, and the PostgreSQL campaign transaction tests. These local checks do not replace a signed-in, two-account browser retest after deployment.

## Equipment and Ability Support

The combat panel distinguishes melee and thrown use for throwable weapons. Mode selection controls stance modifiers, ranged or close-combat qualities, Special Damage, and the server-validated attack. Choosing thrown use for Unarmed enables the core stone attack, including Sure at the Mark's rune-only Piercing Blow. Physical weapon retrieval and ammunition remain manual.

Famous gear has separate Carried and Wielded/Worn controls. Carrying preserves Load, starting Eye contribution, and active curses; wielding or wearing enables combat benefits. Putting an item away clears both states. Existing records without a carried flag retain their previous equipped/stored behavior.

Fell Abilities display Calculated, Assisted, or Reference only in the tracker and compendium, with a tooltip explaining the boundary. These labels do not claim complete automation for every Virtue, Reward, or source book.

Run `npx vitest run src/rules/combat.test.ts src/rules/treasure.test.ts src/rules/activities.test.ts src/app/campaigns/transactions.test.ts src/components/characters/sheet.interaction.test.tsx` for focused verification. No new migration is required; reload clients after deployment.

## Content

`source/` holds the purchased PDFs and is git-ignored. Extracted game data goes to `content/` after manual review; drafts in `content/_drafts/` are git-ignored.

New hero creation includes fourteen source-locked templates: six from The One Ring - Pregens and eight from the original Starter Set sheets. Selecting a template creates a normal editable character. Starter templates retain TN 18 without Strider mode; their absent Callings and blank starting equipment are preserved. Bilbo and Balin retain their printed ranks and named equipment profiles. Revised Hobbit Tales sheets are not silently substituted for the original Starter versions.

During character creation, Mastery only offers skills not already favoured by culture, calling, family heritage, or an adding Major Event. Changing earlier choices clears conflicting Mastery selections so replacement skills can be chosen. Major Events that remove favoured status still apply after Mastery.

The core catalogue now includes the Wight-king, Búrzgul, Ash and Lady Elwen. Their source-specific ability descriptions are preserved, but not every special trigger or narrative effect is automated. Starter Set adventure reprints and gear cards link to canonical compendium entries, and those entries can be found with the Starter Set filter. See the Source Imports section of [CONTENT_AUDIT.md](CONTENT_AUDIT.md) for the screen/card comparison and remaining gaps.

Run `npx vitest run src/content/content.test.ts src/content/search.test.ts src/app/characters/actions.test.ts src/components/characters/sheet.interaction.test.tsx` for focused source-import verification. No new database migration is required.
