<div align="center">

<img src="public/share-preview.png" alt="The One Ring — Red Book Companion" width="100%" />

<br />

**A private table companion for _The One Ring_ 2nd Edition**
<br />
<sub>Heroes · Dice · Combat · Journeys · Fellowship · Compendium · Maps · Soundboard</sub>

<br />

![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
<br />
![Supabase](https://img.shields.io/badge/Supabase-Auth%20·%20Postgres%20·%20Realtime-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-Deploy-000000?style=for-the-badge&logo=vercel&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-5-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)
![i18n](https://img.shields.io/badge/i18n-EN%20·%20ES-ac473d?style=for-the-badge)

<img src="public/ornaments/thorn-rule.svg" alt="" width="70%" />

</div>

> [!IMPORTANT]
> This is a **private app for a single gaming table**. Book content is used under the owner's personal copies and must **never** be published, committed to a public location or served beyond that table. *The One Ring* is © Free League Publishing / Sophisticated Games; this project is unofficial and unaffiliated.

---

## 📜 Contents

| | | |
| :-- | :-- | :-- |
| ✨ [Features](#-features) | 🎲 [Dice & Rolls](#-dice--rolls) | 🧭 [Journeys & Solo Play](#-journeys--strider-solo-play) |
| 📚 [Source Books](#-source-books) | 🏗️ [Architecture](#%EF%B8%8F-architecture) | 🚀 [Getting Started](#-getting-started) |
| 🗄️ [Database Migrations](#%EF%B8%8F-database-migrations) | 🧪 [Testing](#-testing--quality-gates) | 🔒 [Security & Access](#-security--access) |
| 📖 [Operational Guides](#-operational-guides) | 🎨 [Design](#-design-language) | ⚖️ [Legal](#%EF%B8%8F-legal) |

---

## ✨ Features

<table>
<tr>
<td width="33%" valign="top">

### 🧝 Characters
Guided creation (Core, Lifepaths, Starter pregens), live sheets with autosave, portraits, wounds & conditions, advancement and **heir succession**. Export to the official **fillable PDF** sheet.

</td>
<td width="33%" valign="top">

### 🏰 Campaigns
Gather the Company, share a realtime roll feed, track Fellowship pool, Hope distribution, rests, awards and Fellowship Phases — all as **atomic transactions**.

</td>
<td width="33%" valign="top">

### 🎲 Dice
Feat & Success dice with Hope, Favoured / Ill-favoured, Weary, Miserable and support. **Automatic** or **Physical** mode for every roll in the app.

</td>
</tr>
<tr>
<td valign="top">

### ⚔️ Combat
Opening volleys, stances, engagement, attacks, Protection, combat tasks, Fell Abilities and special damage — Loremaster and player sides, committed atomically.

</td>
<td valign="top">

### 🧭 Journeys & Councils
Core, **Moria**, **Hobbit Walks** and **Strider** journey rules: routes, roles, events, Fatigue, mounts and arrival.

</td>
<td valign="top">

### 🔥 Fellowship
Fellowship Phases with undertakings, Yule, advancement allowances, Strider Mode, Eye Awareness and Patron quests.

</td>
</tr>
<tr>
<td valign="top">

### 📖 Compendium
Accent-insensitive search across cultures, callings, virtues, rewards, adversaries, gear, magic items, tables, lore and guides — with book citations.

</td>
<td valign="top">

### 🗺️ Guides & Maps
**14** bilingual mechanics guides and **21** pannable, zoomable maps of Eriador, the Shire, Moria and adventure sites.

</td>
<td valign="top">

### 🎵 Soundboard
**219** soundtrack cues tagged by mood, people, region and scene. Plays **your own local files** — nothing is uploaded.

</td>
</tr>
<tr>
<td valign="top">

### 🛠️ Tools
Roll odds calculator, culture names & features, encounter tables, book tables and the **Nameless Thing** generator.

</td>
<td valign="top">

### 🌍 Bilingual
Full **English / Español** interface with a locale switcher. Rule source text keeps its original English wording.

</td>
<td valign="top">

### 📱 Installable
Mobile-first, responsive up to 1600 px desktop layouts, installable as a **PWA** on Android, iOS and desktop.

</td>
</tr>
</table>

---

## 🎲 Dice & Rolls

```mermaid
flowchart LR
    A([Roll requested]) --> B{Dice mode}
    B -- Automatic --> C[App rolls dice]
    B -- Physical --> D[Enter faces you rolled<br/>at the table]
    C --> E[Rules engine<br/>Hope · Favoured · Weary · Miserable · Support]
    D --> E
    E --> F[Result card]
    F --> G{Apply?}
    G -- Yes --> H[(Atomic server commit<br/>retry-safe)]
    G -- Cancel --> I([Nothing spent or posted])
    H --> J[[Realtime campaign feed]]
```

| Mode | How it works |
| :-- | :-- |
| 🤖 **Automatic** | Default. The app rolls Feat and Success dice for you. |
| ✋ **Physical** | Roll real dice, then pick each face — Feat **1–10**, **Eye**, **Gandalf rune**; Success **1–6**. The same rules apply. |
| 💾 **Remember on this device** | Makes the chosen mode the default in this browser (not account-wide). |

Physical entry covers character and adversary tests, rerolls, book and encounter tables, Strider oracles, journeys, hoards, wounds, Mirror results and character-creation tables. Missing faces **never** turn into random results, and duplicates require a new physical roll.

---

## 🧭 Journeys & Strider Solo Play

| Ruleset | Highlights |
| :-- | :-- |
| 🏞️ **Core** | Hard-terrain hexes, party roles, per-traveller mounts, limited arrival recovery |
| ⛏️ **Moria** | Chambers and delving events from *Through the Doors of Durin* |
| 🍂 **Hobbit Walks** | Miles, seasonal Fatigue, a TRAVEL roll per event |
| 🧙 **Strider** | One hero, oracles, Noteworthy Encounters, 36 Patron quest prompts, solo Eye tracking, Skirmish **Escape** |

For persisted solo play, create a campaign, link your Strider hero as its owner and use the campaign's journey and Fellowship controls.

---

## 📚 Source Books

<div align="center">

| | Book | | Book | | Book |
| :-: | :-- | :-: | :-- | :-: | :-- |
| 💍 | Core Rules | 🛡️ | Loremaster Screen | 🧙 | Strider Mode |
| 📝 | Errata and FAQ | 🌿 | Rivendell | ⛏️ | Moria |
| 💎 | Realms of the Three Rings | 🌲 | Peoples of Wilderland | 🤍 | Hands of the White Wizard |
| 🏚️ | Ruins of the Lost Realm | 🗡️ | Tales from the Lone-Lands | 🍄 | Hobbit Tales |
| 🧬 | Character Lifepaths | 🏺 | Magical Treasure Index | 📦 | Starter Set |

</div>

Every curated record cites a registered source document with page conventions and SHA-256 fingerprints. See [Source provenance](#-source-provenance) and [CONTENT_AUDIT.md](CONTENT_AUDIT.md).

---

## 🏗️ Architecture

```mermaid
flowchart TB
    subgraph Client["🌐 Browser"]
        UI[React 19 UI<br/>Tailwind 4 · next-intl]
        Store[Zustand state]
        PDF[pdf-lib export<br/>lazy-loaded]
        Audio[Local audio files<br/>in memory only]
    end

    subgraph Server["▲ Next.js 16 on Vercel"]
        Proxy[Auth proxy<br/>getUser validation]
        RSC[Server Components<br/>& Server Actions]
        Content[(Server-only content<br/>content/**/*.json)]
        Rules[Rules engine<br/>src/rules]
    end

    subgraph Supa["⚡ Supabase"]
        Auth[Auth<br/>Google · Email link]
        DB[(Postgres + RLS<br/>transaction RPCs)]
        RT[Realtime]
        Storage[(Private Storage<br/>maps · portraits · sheet templates)]
    end

    UI --> Proxy --> RSC
    RSC --> Rules
    RSC --> Content
    RSC --> DB
    UI <-. live feed .-> RT
    RT --- DB
    Proxy --> Auth
    RSC -- signed URLs --> Storage
    PDF -- authenticated read --> Storage
```

<details>
<summary><b>📁 Project layout</b></summary>

```text
📦 The Red Book Companion
├── 📂 content/            Curated book data (JSON), maps manifest, provenance ledger
├── 📂 docs/source-intake/ Workflow for adding a new source book
├── 📂 messages/           en.json · es.json translations
├── 📂 public/             Icons, ornaments, fonts, share preview
├── 📂 scripts/            PDF extraction, map build, provenance & leak checks
├── 📂 source/             Owner's local PDFs (never committed publicly)
├── 📂 src/
│   ├── 📂 app/            Routes: campaigns · characters · compendium · dice
│   │                      guides · maps · soundboard · tools · login · legal
│   ├── 📂 components/     UI by feature + shared ui/ primitives
│   ├── 📂 content/        Typed, server-only content loaders & search
│   ├── 📂 i18n/           next-intl configuration
│   ├── 📂 lib/            Supabase clients, auth, access control, PDF export
│   └── 📂 rules/          Pure game rules: dice, combat, journeys, fellowship…
└── 📂 supabase/           Migrations, SQL tests, email templates
```

</details>

---

## 🚀 Getting Started

### 1 · Install

```powershell
npm install
Copy-Item .env.example .env.local
```

### 2 · Configure environment

| Variable | Purpose |
| :-- | :-- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key |
| `NEXT_PUBLIC_SITE_URL` | Public HTTPS origin (sign-in links & share metadata) |
| `NEXT_PUBLIC_CHARACTER_PDF_EXPORT_ENABLED` | `true` only after templates are provisioned |

> [!CAUTION]
> Never put a service-role key or OAuth client secret in source control or in any `NEXT_PUBLIC_*` variable.

### 3 · Database

```powershell
npx supabase login
npx supabase link --project-ref <ref>
npx supabase db push --dry-run   # review first
npx supabase db push
```

### 4 · Supabase dashboard

- **Authentication › Sign In / Providers** — allow new sign-ups; keep anonymous sign-ins off and email confirmation on.
- **Authentication › URL Configuration** — Site URL = your domain; redirect URLs `http://localhost:3000/auth/callback` and `https://<domain>/auth/callback`.
- Enable **Google** (see below) and, for email links to arbitrary addresses, configure **custom SMTP**.

### 5 · Run

```powershell
npm run dev
```

Open <http://localhost:3000> and sign in with Google or an email link. Profiles are created automatically; new accounts start as **players**.

<details>
<summary><b>🔑 Google sign-in setup (free tier)</b></summary>

1. In Google Cloud, configure Google Auth Platform branding with only the `openid`, email and profile scopes. Use an **External** audience published **In production** (Testing mode requires listing every test user).
2. Create a **Web application** OAuth client. Add your production origin and `http://localhost:3000` as JavaScript origins. The redirect URI is the **Supabase** callback: `https://<project-ref>.supabase.co/auth/v1/callback`.
3. In **Supabase › Sign In / Providers › Google**, enable the provider with the client ID and secret. Keep nonce checks enabled.
4. Keep the app's `/auth/callback` URLs in Supabase's redirect allow list.
5. Verify an existing account, a brand-new Google account, cancellation, and return-to-requested-page.

No Google SDK is loaded in the browser. Avoid an unrestricted `supabase config push`, which can overwrite hosted auth settings.

</details>

<details>
<summary><b>🎭 Loremaster accounts</b></summary>

Restricted content and the Soundboard require the admin-controlled `app_metadata.account_role = 'loremaster'`. Missing or unknown values mean **player**. Editable `user_metadata` and campaign membership cannot grant account-wide access.

</details>

### ☁️ Deploy

Import the private repo into **Vercel**, set the same environment variables (with `NEXT_PUBLIC_SITE_URL` set to the production URL) and push to `main`.

---

## 🗄️ Database Migrations

Apply in order with `npx supabase db push` after reviewing a `--dry-run`. Transactional features **fail closed** when their migration is missing. Reload open clients after each rollout.

| Migration | Adds |
| :-- | :-- |
| `20261013…` – `20261016…` | Profiles, characters, campaigns, encounters, activities, Eye awareness, map & portrait buckets |
| `20261017000000_campaign_transactions` | Atomic Company actions with retry receipts |
| `20261018000000_combat_transactions` | Atomic combat commits & encounter instance IDs |
| `20261019000000_flame_of_hope` | Bounded companion Endurance recovery |
| `20261020000000_roll_support` | One-use supporter offers paid in Hope |
| `20261021000000_heir_succession` | Transactional heir creation & inheritance |
| `20261022000000_content_visibility` | Player / Loremaster map storage allowlist |
| `20261023000000_character_sheet_templates` | Private bucket for PDF sheet templates |
| `20261024000000_profile_display_names` | Display-name backfill & sync |

---

## 🧪 Testing & Quality Gates

| Command | Purpose |
| :-- | :-- |
| `npm run dev` | 🔧 Development server |
| `npm run build` | 📦 Production build |
| `npm run typecheck` | 🔍 Route type generation + `tsc --noEmit` |
| `npm run lint` | 🧹 ESLint |
| `npm test` | ✅ Vitest suite (rules, UI, PGlite-backed SQL) |
| `npm run test:provenance` | 📑 Source registry, citations & review freshness |
| `npm run leak-check` | 🚨 Ensures book prose never ships in public JS |

```mermaid
flowchart LR
    T[typecheck] --> L[lint] --> V[tests] --> B[build] --> K[leak-check] --> D([🚀 deploy])
```

Database transaction tests run against **PGlite** with the real migrations, constraints and roles — no Docker or live Supabase needed.

---

## 🔒 Security & Access

| | |
| :-- | :-- |
| 🛂 **Auth proxy** | Validates the live session with `getUser()`; revoked sessions land on login without redirect loops. |
| 🧱 **Row-level security** | Character ownership, campaign membership and Loremaster permissions enforced in Postgres. |
| ⚛️ **Atomic RPCs** | Rolls, payments, effects and logs commit together; request IDs prevent double-application. |
| 👁️ **Content visibility** | Every map, guide and lore entry is `player` or `loremaster`; restricted URLs return *not found*. |
| 🔗 **Signed map URLs** | Five-minute expiry, private allowlist, fresh role check. |
| 🎧 **Local-only audio** | Soundboard files never leave the device. |
| 🤫 **No indexing** | Search engines are disabled; share previews show generic branding only. |

> [!NOTE]
> Dice are client-generated and validated server-side for counts, faces and derived results. This is transaction reliability, **not** anti-cheat.

---

## 📖 Operational Guides

<details>
<summary><b>📄 Character PDF export</b></summary>

**Export PDF** at the bottom of the sheet fills the Dwarf, Elf, Hobbit or Men template (chosen by culture) entirely in the browser, using the displayed character including unsaved tracker changes. Fields stay editable; overflow shows `*` with full text on continuation pages. Portraits and roll history are excluded.

**Provisioning (disabled by default):**

1. Apply `20261023000000_character_sheet_templates.sql` (private bucket, authenticated read of exactly four filenames).
2. Upload the four **unaltered** originals from `source/The One Ring Downloads/The One Ring - Character Sheets` with their original filenames. A SHA-256 manifest in `src/lib/character-export/templates.ts` rejects modified files.
3. Set `NEXT_PUBLIC_CHARACTER_PDF_EXPORT_ENABLED=true` and rebuild.
4. Test all four designs, a signed-out denial, and editing an exported field in your PDF reader.

Noto Sans is embedded without subsetting (SIL OFL, see `public/fonts/OFL.txt`). Never make the bucket public or commit the templates.

</details>

<details>
<summary><b>🎵 Soundboard</b></summary>

1. As a Loremaster, open **Soundboard** and choose **Add a folder** or **Add audio files**.
2. Files match by original path, then by unambiguous filename. Use **Choose / Replace file** per track for the rest.
3. **Play**, **Pause**, **Stop**, loop and volume. **Add to queue** builds an *Up next* list; **Next** skips ahead.
4. The mini-player persists across navigation. Reloading, signing out or closing the tab clears files and queue; only volume and loop are saved.

Catalog source: [TheOneRingSoundBoard](https://github.com/luisdapreci/TheOneRingSoundBoard) — 219 tracks, 44 tags, 1,134 associations. To refresh it:

```powershell
node scripts\import-soundboard.mts "C:\path\to\lotr_soundboard.db" <upstream-commit-sha>
```

</details>

<details>
<summary><b>🤝 Supporters, Fellowship Phases & heirs</b></summary>

- **Support** — a hero offers one trained Skill to a named companion; +1d (+2d for Fellowship Focus). 1 Hope is spent only when the supported roll commits. Offers expire after eight hours or with the combat round.
- **Fellowship Phase** — open from Company controls, pick undertakings, then spend points on each sheet. Each Skill / Proficiency rises once per phase; one Valour *or* Wisdom rank.
- **Heirs** — one database transaction creates the heir, transfers selected gear, retires the parent and records the result. Retries return the same heir.

</details>

<details>
<summary><b>🔗 Share previews & installation</b></summary>

- `/share-preview.png` (1200×630) powers Open Graph / Twitter cards. Regenerate with `node scripts/generate-share-image.mts`.
- **Install app** in the home menu opens the native prompt or shows manual steps (Safari: *Share › Add to Home Screen*). Install name: **The One Ring Red Book Companion**. No offline mode.

</details>

<details>
<summary><b>➕ Adding a source book</b></summary>

See the [source intake plan](docs/source-intake/SOURCE_BOOK_PIPELINE.md): coverage packet, approval gates, reusable prompt and backlog. New content goes in `content/<slug>/*.json` with an entry in `src/content/books.ts` and `src/content/sources.ts`.

</details>

### 📑 Source provenance

[`content/provenance/documents.json`](content/provenance/documents.json) fingerprints every source PDF/image and its pagination. [`content/provenance/reviews.json`](content/provenance/reviews.json) records the reviewer, method, evidence pages and a SHA-256 of each curated record.

| Status | Meaning |
| :-- | :-- |
| 🟢 `verified` | Stored claims checked against the source |
| 🟡 `adjudicated` | Explicit, user-approved table ruling — **not** publisher errata |
| 🔴 `discrepancy` · `unresolved` · `unreviewed` | Not approved |

Do not refresh hashes or mark records verified just to silence a failing check.

---

## 🎨 Design Language

<div align="center">

| Parchment | Ink | Blood | Rubric | Gold |
| :-: | :-: | :-: | :-: | :-: |
| ![#fffdee](https://img.shields.io/badge/-%23fffdee-fffdee?style=for-the-badge) | ![#2b2118](https://img.shields.io/badge/-%232b2118-2b2118?style=for-the-badge) | ![#7a1712](https://img.shields.io/badge/-%237a1712-7a1712?style=for-the-badge) | ![#ac473d](https://img.shields.io/badge/-%23ac473d-ac473d?style=for-the-badge) | ![#b08d3c](https://img.shields.io/badge/-%23b08d3c-b08d3c?style=for-the-badge) |

**Cinzel** for titles · **EB Garamond** for prose · ornaments traced from the book's page art

<img src="public/ornaments/thorn-rule.svg" alt="" width="50%" />

</div>

---

## ⚖️ Legal

Public [`/terms`](src/app/terms) and [`/privacy`](src/app/privacy) pages (EN/ES) are reachable without signing in. Have them reviewed by qualified counsel before relying on them. Contact: `luisdapreci@gmail.com`.

<div align="center">

<br />

<sub><i>“Not all those who wander are lost.”</i></sub>

<br />

<img src="public/icons/icon-192.png" alt="" width="48" />

</div>
