# Content Audit

Source transfer, game mechanics, and expansion coverage for The Red Book Companion.

The original findings below are an audit snapshot, not a certification of every transcribed statistic. Findings distinguish reproducible defects, static-code findings, manual support, and missing content. Repair status is tracked separately here so the original evidence is preserved. Other work occurring during the audit was not reverted.

## Mechanics Guides

Fourteen bilingual guides now cover the core play loop, Loremaster rulings and Strider procedures. F17's general procedure/detail-view gap is addressed for this scope, including oracle-use guidance; the full standalone oracle prompt tables and PDF navigation are not added. This is a reference feature, not a rules-engine repair.

| Guide IDs | Audience | Primary printed-page coverage |
| --- | --- | --- |
| tests-and-success | Both | Core 16-23, 55 |
| combat | Both | Core 93-104 |
| journeys | Both | Core 108-114, 137-138 |
| councils | Both | Core 104-108 |
| conditions-and-recovery | Both | Core 22, 55, 69, 71, 101 |
| fellowship | Both | Core 54-56, 71, 118-123 |
| shadow | Both | Core 55, 136-141 |
| loremaster-adjudication | Loremaster | Core 16-17, 101, 126-134 |
| loremaster-combat | Loremaster | Core 93-99, 101, 135, 142-144 |
| strider-setup | Both | Strider 4-5, 8; Core 20 |
| strider-oracles | Both | Strider 8-13 |
| strider-adventuring | Both | Strider 5, 15-19; Core 20, 110-112, 137 |
| strider-eye | Both | Strider 8, 13-14; Core 170-171 |
| strider-fellowship | Both | Strider 7, 13, 20; Core 118-121 |

The JSON bibliography is authoritative for the exact short ranges used by each rule block. Sources are the local `source/The One Ring - Core Rulebook .pdf`, `source/The One Ring - Loremaster Screen.pdf`, and `source/The One Ring - Strider Mode.pdf`; no revision number is inferred. For the cited Core folios, PDF indices are printed pages plus 4. Inspected Strider folios match PDF indices. The screen's rules occupy PDF pages 1-3 and are identified by the separate `loremaster-screen` book ID. Every rules-bearing block has citations, including worked examples; English and Spanish share the reference structure.

Editorial decisions and checks:

- Core p.55 explicitly grants enhanced support when supporting one's own Fellowship Focus; its example contradicts that direction. The guides follow the explicit rule, not the contradictory example.
- The screen's internal Core cross-references do not always match this supplied Core file. For example, Perilous Areas are on printed Core p.111, while the screen points to p.112. Journey events/targets likewise require the actual Core folios, not the screen labels.
- Strider Despair causes 2 Shadow rather than Core's 1; the distinction and available VALOUR Shadow Tests are explicit. Solo Eye starting adjustments and optional tracking use Strider's values, not the Core company formula.
- Source text and folios were checked during authoring and an editorial pass. Dice glyphs were visually checked on Core pp.99, 101, 112, 134 and 144, plus Strider pp.8 and 17. These cover attack symbols, wound severity, journey outcomes, environmental Endurance loss, adversary symbols and Fortune triggers.
- Spanish terminology follows current app labels. Longer rule descriptions are original summaries, not reproduced book chapters; no purchase identifiers or PDF files are published.

Verification: 30 focused content/search/page tests pass; the full suite passes 479 tests. One existing company-award retry test failed on the first full run, then passed in isolation and on the full rerun without edits to that test or gameplay. TypeScript, ESLint and production build pass; both guide routes are dynamic. The public-bundle check reports zero leaks across 1,586 sampled prose fields.

Browser evidence: the running app redirects signed-out `/guides` requests to `/login?next=%2Fguides`. Auth-mocked local previews of the actual guide pages with production CSS were checked in EN/ES at 390px and 1440px: index, combat and Strider adventuring, 12 combinations, no horizontal overflow/clipped text/broken images, and working native disclosures. Route tests cover both locales for all fourteen guides and authentication before content lookup. Live signed-in navigation/search remains unverified because the shared browser session is signed out; the static preview is not a substitute for that check.

No migrations, dependency changes, gameplay changes or deployment are part of this feature. Contextual tool buttons, printing, favorites and PDF hosting remain outside the agreed scope.

## Repair Progress

The first repair batch changes gameplay code and promotes all nine original expected-failure counterexamples to ordinary passing regression tests in [scripts/content-audit.test.ts](scripts/content-audit.test.ts).

| Findings | Current status |
| --- | --- |
| F03, F04 | Fixed: Protection stores pre-hit Weariness; Knockback uses full damage and pre-hit Endurance, including overkill. Old saved records remain readable. |
| F05 | Fixed across sheet, combat, journey, and environmental wounds: severity ranks fewer injury days as better and handles Favoured/Ill-favoured cancellation. |
| F06 | Fixed: toughness uses the attacking weapon's Injury. Missing required Injury context rejects the action instead of borrowing the defender's weapon statistics. |
| F07 | Fixed: journey events persist a target, manual results require one, another hero cannot overwrite a recorded result, and targetless completion is rejected. |
| F09 | Fixed for modeled sizes: Small Folk applies to human-sized and larger close-combat opponents; the schema now supports explicitly small creatures and ranged attacks remain excluded. Small-creature catalogue classification still needs source-by-source review. |
| F10 | Company short-rest action fixed: it shares the Cram provider's Wisdom without double-counting the owner's benefit. It uses the highest present provider, not stacked copies. Individual sheet rests still lack cross-company context; use the Company rest action for the shared benefit. |
| F13 | Fixed: required and craftsmanship-dependent Banes are checked, including duplicate Bane rejection. |
| F01 | Dwimmerlaik damage immunity, magical/fire exceptions, toughness, and Wound cancellation execute. Bane-of-Undead Wounds cannot be cancelled. The combat batch adds Deadly Voice's conditional Miserable consequences. Activation limits and Black Shadow terminal-state concerns remain open. |
| F02 | Pierce, Heavy Blow, Fend Off, and Shield Thrust now share an enforced icon budget in live attacks. Fend Off and Shield Thrust have round-scoped effects. Unearned Piercing Blows cannot be selected. |
| F11 | Rune-scored Helm, Biting Dart, Gleam of Terror, Foe-slaying, and Straight Flight have executable handling. The task/ability batch adds scoped Cleaving, Flame of Hope, Hammering, Hollow Steel, and Luminescence support; limitations are documented below. |
| F12 | The eighth batch adds melee/thrown attack modes, mode-dependent qualities, the Sure at the Mark stone attack, and separate carried/equipped states for famous gear. Ammunition, physical retrieval, and broader inventory handling remain manual. |
| F17 | Expansion tables, lifepaths, numeric adversary/gear information, and lore metadata now reach the compendium index. Solo oracles, general procedure entries, richer detail views, and PDF navigation remain open. |
| F08 | Atomic commits cover shared company actions, tracked combat, consented supported Skill rolls, and heir succession. The tenth batch adds persisted Fellowship progression limits. Other mutation paths and live multiplayer verification remain open. |
| F14-F16 | Addressed in the fifth batch below: stored terrain, explicit mounts, Hobbit Walks, role-free Strider journeys, solo campaign Fellowship, and independent base TN. Remaining boundaries are explicit. |
| F18 | Partially addressed by the seventh batch: four named core stat blocks, core lore, fourteen playable pregen templates, and verified Starter Set reprint/card references. Remaining source and automation gaps are listed below. |
| F20 | Provenance tracking and the reviewed-record follow-ups are complete at the documented scope: 826 verified records and 8 explicit user-adjudicated adaptations/defaults. Upstream limitations and manual-workflow boundaries remain visible; this is not blanket rules-engine certification. |
| F19 | All expansions always enabled is the approved product policy; selectable book lists are not planned. Independent base TN is already implemented. Revision precedence and preservation of historical calculations remain separate considerations. |
| F20, F22 | Not repaired in these batches. |
| F21 | Approved map, guide and lore visibility is enforced by server routes and search. The storage-policy migration is applied and its allowlist and policy verified in the linked database; live authenticated browser and storage-service verification remain outstanding. Other content collections are outside this batch. |

Validation: all 320 tests pass with no expected failures; TypeScript, ESLint, production build, and the public-bundle leak check pass. The PDF provenance check still verifies 1,412 pages from 26 sources. Focused tests cover combat spending interactions, wound timing/severity, Dwimmerlaik exceptions, journey targets, Cram, equipment validation, and compendium data. Authenticated multiplayer and live database behavior remain unverified. No migrations or deployments were performed.

### Transaction Safety

The second batch addresses F08 for these paths:

- Character operations, advancement, and campaign settings use bounded compare-and-retry writes, preserving unrelated changes made by a winning writer. Failed character writes no longer report unapplied operation events.
- Company rests/awards, Fellowship Phases, Hope distribution, journey-event consequences, and activity completion prepare all effects before making one transactional RPC. A failed hero operation aborts the whole action.
- The database locks and rechecks the campaign, complete party roster, hero versions, and optional activity version. Hero changes, campaign state, activity deletion/update, and the request receipt commit together or all roll back.
- Receipts are scoped to the campaign, request, actor, and intent; players cannot invoke the commit RPC or fabricate receipts. Same-page retries reuse their request ID and return committed results without repeating effects. Replay responses refresh current campaign/activity data rather than replacing the UI with historical state.
- Activity instance IDs bind completion requests to the intended journey/council/endeavour. Existing activities receive IDs in the migration.
- Company and Fellowship forms keep failed submissions, expose retry controls, and reset only after success.

Validation: 341 tests passed, including 14 PostgreSQL-backed transaction/action tests, character stale-write tests, request-ID tests, and a visible UI retry test. PGlite executes the repository's actual schema migrations and RLS helpers in an isolated database. Tests cover rollback after a late constraint failure, stale character/campaign versions, roster mismatches, permission denial, lost responses, replay, failed undertakings, and journey completion/event consequences. These are deterministic interleaving tests, not a live multi-connection stress test.

Rollout: [supabase/migrations/20261017000000_campaign_transactions.sql](supabase/migrations/20261017000000_campaign_transactions.sql) was applied to the linked Supabase project at the user's request. A subsequent dry run confirmed that the remote database is up to date. See [README.md](README.md) for rollout and focused test commands. Live authenticated multi-client behavior remains unverified.

Remaining F08 boundaries: combat actions combining rolls/resource payments/effects, encounter teardown, heir creation/retirement, and cross-page retry identity are not yet covered by the shared transaction API. Absolute manual tracker edits remain explicit set operations. Reloading discards pending client request IDs; verify state before resubmitting after a reload. These limitations are not hidden by the passing tests.

Dependency check: PGlite 0.5.9 is development-only, and the targeted GitHub advisory scan reported no known vulnerabilities. `npm audit` reports five high-severity findings in the existing ESLint/fast-glob/micromatch/braces chain (GHSA-vfj7-8cjw-p6xm), not in PGlite. npm proposes a breaking downgrade of eslint-config-next; no unrelated downgrade or forced audit fix was applied.

### Combat Batch

The third batch extends the transaction boundary to player attacks, Loremaster attacks, hero/foe Protection rolls, and encounter teardown. Resource payments (Hope, limited Virtue/Mirror uses, Fellowship, and Hate where applicable), resulting damage/conditions/Wounds, and the roll-log entry commit together. Failed log inserts roll back the action, and replayed request IDs do not repeat its effects.

Player attacks remain previews until resolved, including misses. Special Damage and reroll choices are captured with the roll, and failed submissions are locked for retry. The server derives results from the submitted dice and current rules rather than trusting client damage totals. It validates shared icon costs and rejects stale round, encounter, pending-test, or applicable roll context. The player commit cannot modify another hero, increase Fellowship, or advance/end the encounter; Loremaster actions remain role-restricted. Dice are still client-generated, so this is not a proof of fair randomness or a full anti-cheat mechanism.

Implemented rule effects:

- Fend Off increases the acting hero's Parry for the round; Shield Thrust checks shield use, Strength, eligible distinct targets, and icon costs, then imposes a die penalty rather than Weariness. Both expire on the next round.
- Biting Dart and Gleam of Terror reduce Hate/Resolve on hits. Foe-slaying makes Bane Protection Ill-favoured and produces an automatic Wound when the attack already imposes Ill-favoured Protection. Straight Flight ignores complication dice without cancelling unrelated penalties or positive advantages.
- Enemies retain their start-of-round Hate/Resolve for Weariness timing. Spending the last point does not immediately make subsequent rolls Weary that round.
- The Ruins Denizen of the Dark variant that explicitly favors all rolls now also affects Protection in darkness. Attack-only variants remain attack-only.
- Deadly Voice daunts Miserable heroes even on successful tests; failed Miserable tests apply the Black Breath consequences, including the Black Shadow on an Eye. Miserable status is evaluated when the test's consequences are resolved.

Validation: 358 tests pass, with clean TypeScript, ESLint, and production build. Tests include a database-backed player attack, Loremaster response, hero Protection, round advance, and cleanup; duplicate requests; a concurrent character change; rejected player authority; rollback on log failure; and UI tests proving previews do not spend resources and locked retries reuse the same request ID. Pre-migration encounters also stay off the legacy write path. These remain isolated PostgreSQL/deterministic-interleaving tests rather than a live multiplayer stress test.

Rollout: [supabase/migrations/20261018000000_combat_transactions.sql](supabase/migrations/20261018000000_combat_transactions.sql) was applied to the linked Supabase project at the user's request. A subsequent dry run confirmed that the remote database is up to date. Reload active clients after the application rollout. Live authenticated multi-client behavior remains unverified. Failed-request identity currently lasts while the relevant dialog/card remains mounted; inspect state before recreating a request after closing/reloading following an uncertain save.

At the end of the third batch, standalone tasks/Fell Abilities, action economy, and five enchanted qualities remained open. The fourth batch below addresses those paths. Supporter's resource accounting, heir succession, cross-page retry identity, and the Black Shadow death-state distinction remain open. The alternate expansion workflows and source-import gaps still require subsequent batches.

### Tasks and Abilities

The fourth batch makes all eight current combat-task controls and supported tracker Fell Ability activations transactional. Payment, effects, counters, cancellation, and logging commit together; failed rolls still pay their declared costs. Task stance/target checks happen before payment. Royalty Revealed is paid once per combat, and Battle offers a concrete next-attack benefit with an icon-limited set of companions.

Fell Ability support covers the tracker's Shadow tests/spells, fear and sunlight losses, Snake-like Speed, Deathless/Dwimmerlaik, triumph effects, elemental attacks, Devilry's immediate damage, and Drain. Might of the Firstborn cancellation spends both sides' costs without applying the cancelled effect. Opening group effects such as Black Breath happen only in the first round and do not stack just because multiple creatures share the ability. Deadly Voice, Devilry, environmental losses, and Drain have their explicit round limits. Combat Sorcerer can substitute for an attack; its explicitly once-per-round variant is marked in source data. Wind-like Speed is now passive rather than a paid readiness action.

Action state now tracks ordinary hero main actions, granted secondary tasks, foe attacks, opening volleys, and recovery actions. Royalty Revealed, Baruk Khazad!, Dwarf-friend, and Deadly Archery have secondary-task exceptions. Battle attack/defence benefits are consumed by the next relevant attack; round-scoped action counters reset at the next round.

The remaining five core enchanted qualities now have the following supported behavior:

- Cleaving records the attacking hero/weapon on pending Protection and grants one same-round follow-up against a different engaged opponent after a confirmed kill. A zero-Endurance defeat is not automatically treated as a kill. Manual Loremaster kill adjudications outside the Protection path do not automatically generate an entitlement.
- Flame of Hope restores capped Endurance to the wielder and active companions on a hit. A new SQL wrapper verifies the equipped active quality and bounds every companion change to Endurance recovery; altered Hope or unrelated fields are rejected. Healing, payment, attack effects, and the receipt/log are one transaction.
- Hammering marks a surviving foe knocked down when the actual Endurance loss reaches the threshold. Standing consumes its next main action; the foe cannot attack or substitute an attack with a spell while knocked down.
- Hollow Steel provides one extra opening volley, even if the configured ordinary allowance is zero, except when the heroes are surprised. Opening allowances and hero surprise are explicit Loremaster controls.
- Luminescence prevents a recorded ambush by matching Bane creatures. Bane matching uses adversary family and explicit tags, including the Large Spider's new spider tag. Active/equipped status is checked. It does not infer unseen enemies or physical map distances.

Validation: 370 tests pass, including task and ability replay, player-authority rejection, rollback when one target cannot accept a test, bounded companion recovery, unrelated-companion-field rejection, Royalty/Battle limits, opening group effects, Cleaving/Hammering/Hollow Steel/Luminescence, and task-preview UI behavior. TypeScript, ESLint, and production build pass. Tests remain isolated PostgreSQL/deterministic-interleaving checks; live authenticated multiplayer behavior is unverified.

Rollout: [supabase/migrations/20261019000000_flame_of_hope.sql](supabase/migrations/20261019000000_flame_of_hope.sql) was applied to the linked Supabase project at the user's request. A subsequent dry run confirmed that the remote database is up to date. Reload active clients after the application rollout. Live authenticated multi-client behavior remains unverified.

Remaining boundaries include ongoing burning and smoke-imposed stance consequences, spatial/visibility adjudication, off-tracker actions, supporter's resource accounting, manual kill-to-Cleaving adjudication, stored-versus-equipped item distinctions, heir succession, and retry identity after closing/reloading the relevant controls. These are not claimed solved by the passing tests. Journey workflows are addressed below; remaining source imports and map data integration are still open.

### Journeys and Solo Play

The fifth batch addresses the supported portions of F14-F16:

- Core journeys store hard-terrain distance for duration and forced-march Fatigue. Per-hero mount Vigour is selected explicitly and subtracted once at completion. Arrival TRAVEL and Herbal Remedies have separate used flags and a recovery budget limited to that journey's remaining Fatigue; rests and herbal recovery keep that budget synchronized. Ranger exemptions include forced marching and check equipped famous shields/helms.
- Hobbit Walks use miles, one event below 50 miles and two from 50 miles, seasonal Fatigue, and a separate TRAVEL result for every traveller at each event. Arrival does not grant a second TRAVEL reduction. Remaining Walk Fatigue can recover at an ordinary Prolonged Rest without treating older core-journey Fatigue as Shire Fatigue.
- Strider journeys require one active traveller, omit the target die and party-role gates, and use all 42 imported event-detail rows to select a skill or Noteworthy Encounter. Failed Despair queues 2 Shadow. Noteworthy Encounters retain manual outcome adjudication rather than inventing a skill test.
- A campaign with one active Strider hero uses Fellowship base 3 plus normal bonuses. The existing persisted campaign pool supports refresh, spending, Hope distribution, Fellowship Phases, and transaction receipts. The solo player owns the campaign, links their hero, and uses its owner controls; no second person is required.
- Base TN 18/20 is independent of Strider character benefits in creation and details. Existing characters without an explicit value retain their previous default. TN 18 alone does not grant extra creation points or the Strider feature.
- Player journey rolls are bound to their linked participating hero and applicable role. Loremaster manual entry remains available. Event consequences and arrival still commit through the existing atomic campaign RPC.

Validation: the current worktree passes 392 tests, TypeScript, ESLint, and the production build. The public-bundle check scanned 1,203 phrases from 52 content files against 29 public files and found zero leaks. Focused coverage includes EN/ES rendering, individual Hobbit rolls, winter recovery, the 49/50-mile threshold, solo event details, independent TN, arrival budgets, player identity checks, and PostgreSQL-backed Hobbit/Strider/Fellowship workflows with replay. The full count includes concurrent authentication tests, which this batch did not edit.

Rollout: no new database migration is required; the previously applied transaction migrations remain prerequisites. Reload active clients after the application rollout. Live authenticated multi-client behavior remains unverified.

At the end of the fifth batch, Patron quests, dedicated Skirmish escape, solo Eye updates, and the Grey Wizard modifier remained open; the sixth batch below addresses those paths. Perilous areas are still manually triggered, not detected from mapped locations, and map selection does not automatically choose journey rules. Solo play still uses a one-hero campaign for its persisted journey and Fellowship lifecycle. Pregen import remains open. Journey skill rolls retain the existing sheet payment/logging path; only consequences and arrival are covered by the shared transaction boundary.

### Strider Completion

The sixth batch addresses the remaining supported Strider controls from F15:

- All six starting Patrons have six source-referenced quest prompts, paraphrased from Strider pp. 5-7. The solo panel supports choosing a quest number or rolling a Success die; the tables are also searchable in the compendium.
- Skirmish escape uses the existing attack transaction. It requires a ranged weapon, Strider mode, Skirmish stance, and an available close-quarters action. It removes the Skirmish die penalty while retaining Gain Ground and other modifiers. Success removes the hero from engagements without damage, Wounds, or weapon-on-hit effects; failure keeps them engaged. Both consume payment, prepared dice, and the main action. Escaped heroes cannot keep attacking or be selected for enemy attacks and Fell Abilities in that encounter.
- Solo starting Eye and later resets include the Grey Wizard Lifepath modifier. Character operations add actual Shadow gained outside combat to Eye, including capped gains. The server checks current encounter membership; escaping restores outside-combat tracking even while other heroes remain in the encounter.
- Non-combat sheet rolls automatically record an Eye without the old second confirmation. Fortune's Eye reduces awareness by 1; Ill-fortune's Eye adds 2; Revelation resets it. Delta operations preserve concurrent changes during version retries instead of writing a stale absolute score.
- The saved solo phase suspends automatic Eye updates through Fellowship. Switching back to the Adventuring Phase resets the starting score. Magical successes expose an explicit 0-3 visibility choice because the source distinguishes subtle magic from overt effects; overt magic can raise Eye during combat but not Fellowship.

Validation: 413 tests pass, including EN/ES solo controls, quest lookup/search, automatic Eye recording, phase resets, actual Shadow gains, escape success/failure, action consumption, and a PostgreSQL-backed player escape with replay and post-escape Eye updates. TypeScript, ESLint, and production build pass. The public-bundle scan checked 1,203 phrases from 52 content files against 29 public files with zero leaks.

No new database migration is required. This batch has not been committed or pushed. Live authenticated browser workflows and multi-client stress behavior remain unverified; the database tests run against isolated PostgreSQL with actual migrations and authenticated roles.

Remaining boundaries: quest interpretation and progress are narrative, not an automated quest state machine. Magical visibility, safe-place/dramatic Eye exceptions, and off-sheet or NPC events require explicit judgment. Standalone Eye/oracle updates use version retries but do not have combat-style request receipts after an uncertain response or reload. The raw tracker remains an explicit manual override. Mapped peril detection, pregen/source imports, and a campaign-free solo journey/Fellowship lifecycle remain separate work.

### Source Imports

F20 follow-up: the original import behavior described below is superseded for the named Core foes by official errata and inherited abilities; Elwen's distinct fog effect remains. New Balin/Bilbo imports now include their missing virtues using the explicitly approved Core-version policy, with a visible note. Existing saved characters are not retroactively rewritten.

The seventh batch extends the curated source library without treating reprints as new, duplicate content:

- Added the Wight-king (core p. 195), Búrzgul and Ash (p. 199), and Lady Elwen (pp. 228-229), plus concise core lore for their locations and relationships and Talandil's role at Fornost. Numerical stat blocks and distinct ability texts are preserved. Búrzgul's icon-triggered poison, Ash's Ill-favoured fire variant, and Elwen's fog effect have distinct IDs so they cannot silently inherit a different generic effect.
- Added six templates from The One Ring - Pregens and eight original Starter Set sheets. Skills, proficiencies, Favoured marks, attributes, TNs, Valour/Wisdom, traits, useful items, and equipment were extracted from the source PDFs; graphical marks were read from rendered blue ink and checked against representative sheets. Tests compare all fourteen templates with printed Endurance, Hope, Parry, TNs, and Load where printed.
- The new-character page offers the templates in EN/ES. The server accepts only a known template ID, checks authentication, and constructs the character from trusted data. Starter Set templates use TN 18 without Strider benefits and retain their absent Calling rather than inventing one. Higher-ranked Bilbo and Balin are not forced through starting-character purchase limits.
- Starter Set Sting retains its printed Injury 20 rather than using the Treasure Index variant. Bilbo's printed Damage 1/Injury 12 rocks have a separate Starter Set Brawling/ranged profile; this is not a rewrite of the general core unarmed profile. Balin's named axe and mail use the existing matching reward effects.
- All five Starter Set adventures now resolve through document/page references to the existing Hobbit Tales compendium entries. Selected Shire references and all 23 numerical war-gear cards are also linked to canonical entries. Filtering by Starter Set includes these entries without duplicating their IDs or statistics.

#### Screen and Card Equivalence

| Source | Comparison and status |
| --- | --- |
| Starter Set: The Adventures, pp. 5, 10, 16, 20, 25 | The five adventures already have curated Hobbit Tales entries. Added explicit original-source references, not duplicate prose. Full adventure text and every scene are not reproduced. |
| Starter Set: The Shire | Setting content is substantially represented by the Hobbit Tales lore collection. Verified and linked the Tale of Years (p. 5) and Bywater (p. 13); this is not a page-by-page equivalence claim for the entire book. |
| Starter Set: The Rules | Its printed TN rule is 18 minus Attribute, unlike the core default of 20. Templates preserve that difference. The app continues to use its core/expansion rules engine, not a separate complete introductory-rules mode. |
| War Gear Cards, PDF pp. 2-46, even pages | All 15 weapon, five armour/helm, and three shield profiles match canonical gear numerically. Tests cover Damage, Injury, alternate two-handed Injury, Protection, Parry, and Load; references point to the relevant card. |
| Stance and Journey Cards, PDF pp. 1-8 | Four copies each of stance and role summaries. Their tasks, modifiers, and role Skills correspond to existing combat/journey controls. Spatial eligibility and the Rearward party/enemy-count condition remain table adjudications, not newly automated here. |
| Loremaster Screen, PDF p. 1 | Conditions, Special Successes, combat advantages/complications, Special Damage, and endeavour risk categories map to existing rules and controls. Narrative consequences remain adjudicated. |
| Loremaster Screen, PDF p. 2 | Injury sources/severity, rest, first aid, dying recovery, and council structure map to existing operations. The screen's when-to-roll advice remains guidance rather than an automated decision. Existing errata-aware code remains authoritative where summaries omit details. |
| Loremaster Screen, PDF p. 3 | Journey targets, event ranges, base Fatigue and marching distances have explicit regression comparisons. Shadow-source and misdeed amounts can be entered in the Shadow controls, but dedicated searchable severity menus are still absent. Perilous-area location detection remains open. |

Validation: 435 tests pass; TypeScript, ESLint, production build and public-bundle privacy checks pass. The privacy scan checked 1,218 phrases from 57 content files against 29 public files and found zero leaks. An unchanged company retry test failed during the first full run, then passed in isolation and on subsequent full runs; it was not modified. New tests cover template totals and references, all fourteen imported character sheets, trusted-ID/auth rejection, EN/ES selection and failed-save retention, reprint search, and card/screen numerical equivalence. The sheet checks caught and corrected Regin's Enemy-lore identifier.

Remaining boundaries: F18 is not fully closed. The revised Hobbit Tales sheets add Callings and other details and are not substituted for the original Starter Set templates. Portraits and full backstories are not reproduced. The magic ring's narrative effect, Ash's Savage Assault, the Wight-king's darkness, and Elwen's fog separation are not claimed fully automated. F20 applies the official poison/fire-fear errata and replaces Elwen's incomplete Unliving shorthand with the inherited Undead abilities. Core gear/errata calculations remain authoritative where older printed weapon totals omit a modifier. Unknown-response retries of new-character creation can create another copy, as with ordinary creation. Fillable-PDF import/export and exhaustive source equivalence remain separate work.

No new migration is required. This batch is uncommitted and unpushed. The authenticated creation action is tested with mocked persistence; live signed-in browser creation has not been verified.

### Equipment and Support

The eighth batch addresses equipment-use boundaries in F12 and adds explicit support labels for Fell Abilities:

- A shared attack resolver distinguishes melee, ranged, and thrown use. Throwable spears use ranged stance rules, relevant Virtues, and ranged Enchanted Rewards when thrown; close-combat qualities are excluded from that attack. Thrown use does not gain two-handed Injury/Heavy Blow or Fend Off, and server commits reject incompatible modes. The mode is included in the committed intent and replayed transaction.
- The combat panel offers a mode selector for throwable weapons and clears two-handed use when switching. Roll previews, Special Damage choices, server dice verification, and hit effects use the same mode. Rearward melee attacks are rejected; thrown spears can use ranged openings and Skirmish escape where otherwise eligible.
- Selecting thrown use for Unarmed represents a thrown stone. Sure at the Mark makes the ranged roll Favoured and permits a Piercing Blow on the rune at Injury 12. Ordinary punches and stones without that Virtue retain the core no-Piercing rule. The separately imported Starter Set rock profile remains edition-specific.
- Famous items have a separate optional carried flag. Carried but unequipped items contribute Load, starting Eye, and active curses without granting worn armour/shield benefits or becoming available attack weapons. Stored items do not contribute those values. Unequipping keeps an item carried; clearing Carried also clears Equipped. The UI exposes both controls.
- Legacy famous items without a carried field retain the old interpretation: equipped means carried, unequipped means stored. New discoveries and heirlooms can remain carried even when their armour/shield slot is occupied. A carried famous shield prevents Endurance of the Ranger's Fatigue exemption even when not wielded; worn-helm checks remain separate.
- Every imported Fell Ability receives a conservative support label in the combat tracker and compendium: Calculated, Assisted, or Reference only, with EN/ES tooltips. Calculated is reserved for explicit passive rule paths. Controls, conditional effects and partially represented consequences are Assisted. Unknown abilities and unimplemented named variants default to Reference only, never automatic support.

Validation: 443 tests pass. TypeScript, ESLint and production build pass; the public-bundle check scanned 1,218 phrases from 57 content files against 30 public files with zero leaks. Focused tests cover mode-dependent qualities, stone Piercing, two-handed reset, carried/equipped UI state, Load/curses/Eye, legacy items, Ranger shields, source-specific support labels, and PostgreSQL-backed thrown-spear effects and replay.

Remaining boundaries: this does not track ammunition or automatically remove/recover a thrown weapon; the table must handle physical availability and retrieval. Ordinary war gear still uses its existing inventory/worn fields rather than a new universal inventory model. Passive narrative details such as sheathed-glow visibility remain adjudicated. The support taxonomy currently covers Fell Abilities, not every Virtue, Reward, undertaking, or adventure trigger, and a label is not certification of an entire source. Supporter Hope accounting, broader named-ability automation, phase allowances and heir succession remain separate work.

No new database migration is required. Reload clients after rollout so they send attack modes and understand the new inventory flag. This batch has not been committed or pushed. Live signed-in multi-client workflows remain unverified by the isolated PostgreSQL and UI tests.

### Supporter Accounting

The ninth batch addresses the supporter identity and Hope-payment gap noted in the earlier repair sections:

- Support applies to Skill rolls only (core pp. 20-21), not attacks or Protection. A supporter must be a different participating hero, able to act and spend Hope, with at least one rank in the declared supporting Skill. The table still judges whether that Skill and the circumstances permit support.
- The supporting hero's owner, or the campaign Loremaster, grants a one-use offer for a specific recipient and recipient Skill. Offering does not spend Hope. Offers are revocable, expire after eight hours, and are bound to the current encounter/round when granted during combat. Players cannot authorize spending another hero's Hope merely by selecting them.
- The recipient chooses an available offer in the roll dialog. The server derives +1d, or +2d when the recipient is the supporter's Fellowship Focus, rather than trusting a free bonus toggle. Focus IDs are accepted; legacy exact names qualify only when unambiguous in the Company. Reversing the Focus relationship does not grant the bonus.
- The supported commit locks and rechecks the roster, current hero versions, offer, author authorization, eligibility and context. It permits exactly one Hope to leave the supporter and rejects unrelated supporter-field changes. The recipient's roll costs, log entry, offer consumption, and any recorded journey/council/endeavour progress commit together. Combat-task support wraps the existing combat transaction and includes its effects and action counters.
- Both successful and failed rolls pay their declared costs. Lost-response retries reuse the request receipt; a consumed offer cannot fund another request. Log-insert failure rolls back both heroes' payments, offer consumption and activity progress. Revoked offers and a concurrently exhausted Hope pool fail without charging either hero.
- Supported rolls stay previews until committed, and manual follow-up controls such as First Aid are unavailable until payment succeeds. The sheet exposes EN/ES offer/revoke controls and receives offer changes through Realtime. Combat-task logs include the supporter identity and supporting Skill.

Validation: 454 tests pass; TypeScript, ESLint and production build pass. The public-bundle check scanned 1,218 phrases from 57 content files against 30 public files and found zero leaks. PostgreSQL tests cover author permission, direct-write denial, exact payment, altered supporter fields, Focus bonuses, failed-roll costs, revocation, concurrent Hope spending, lost responses, supported combat tasks, and rollback/retry of a supported Hobbit journey roll. UI tests cover offering without immediate payment and locked preview retries in addition to EN/ES labels.

Rollout: [supabase/migrations/20261020000000_roll_support.sql](supabase/migrations/20261020000000_roll_support.sql) was applied to the linked Supabase project at the user's request. A subsequent dry run confirmed that the remote database is up to date. Reload clients after the application rollout. Support commits fail closed if the migration is absent in another environment. Live authenticated multi-client behavior remains unverified.

Remaining boundaries: the Loremaster's judgment of supporting-skill relevance is not automated. Fellowship Focus still uses the existing single field; this does not implement Three is Company's second structured Focus or all harm consequences. First Aid and other manual post-roll adjudications remain separate controls. The standalone dice calculator is still a calculator, not a resource-authorizing workflow. Dice remain client-generated, and live signed-in multiplayer behavior remains unverified by these isolated tests.

### Fellowship Progression and Heir Safety

The tenth batch addresses persistent progression allowances and one-time succession:

- A Company Fellowship Phase now has a persisted identity and an explicit end. Its opening recovery, Yule aging/Skill points, and selected undertakings commit together through the existing campaign transaction. Replaying the request returns its receipt; a different start request cannot reopen an already open phase. Choices are locked at opening. Ending the phase closes participating heroes' advancement allowances in the same transaction.
- Each hero records purchased Skills, Combat Proficiencies, and the shared Valour-or-Wisdom allowance. Separate purchases and reloads cannot buy a second rank in the same ability or both Valour and Wisdom. Server submissions carry the phase ID and stale phase requests are rejected. Legacy heroes must open a phase before advancing; no earlier purchases are inferred from old records.
- Raise an Heir, Heal Scars, Recount a Story, and Visit the Treasury require the current phase's allowance and consume it only on success. Raise an Heir cannot repeatedly add five reserve points within one phase. Company choices govern linked heroes; unlinked heroes can open/end a sheet phase and use its single implemented undertaking allowance. Speak No Evil remains a separate once-per-phase Elf-land benefit, not an undertaking (Realms p. 8).
- The sheet cannot open or close an independent phase for a linked hero. Phase status/end controls are localized in EN/ES, and the separate repeatable Yule-point shortcut was removed. Explicit point awards and manual tracker edits remain manual overrides.
- Heir creation authenticates the parent's owner, checks readiness and selected heirlooms, and validates the resulting ordinary and famous weapons/shields against the heir's culture. Famous qualities restart with only the first active. Inherited items remain carried; only one famous item per occupied armour/shield/helm slot is equipped. Custom gear notes transfer with the items.
- The succession RPC locks the parent, verifies its version and owner, derives transfers from its actual inventory, inserts the heir, removes the transferred items/Rewards/notes, retires the parent, and records a durable succession receipt atomically. Any failure rolls everything back. A parent can have only one successor, and actor/request/intent checks prevent reuse for a different creation. Receipts survive character deletion.
- The wizard retains a per-parent request ID in browser storage when available. A lost-response retry returns the same heir; a different request cannot create a second successor. Browser storage is not required for database uniqueness. The wizard does not persist the entire draft. Campaign links are not automatically moved to the heir.

Validation: 465 tests pass, including PostgreSQL-backed phase start/end/replay, serialized purchase limits, undertaking payment, stale-phase rejection, linked-sheet reset denial, succession owner checks, stale-parent rejection, forbidden gear, rollback on a late receipt failure, and lost-response server-action retries. Tests compare database cultural restrictions with every current culture/weapon/shield and compare database inheritance with the TypeScript result. EN/ES UI tests cover restored phase status and close retries. TypeScript, ESLint and production build pass. The public-bundle scan checked 1,218 phrases from 57 content files against 30 public files with zero leaks. The local app starts and redirects a signed-out character-page visit to login. Live authenticated multi-client behavior remains unverified.

Rollout: [supabase/migrations/20261021000000_heir_succession.sql](supabase/migrations/20261021000000_heir_succession.sql) has been applied to the linked project after reviewing the pending migration set. A subsequent dry run confirmed the remote database is up to date. Heir creation fails closed without this migration in other environments. Reload clients after rollout.

Remaining boundaries: narrative undertaking outcomes, location/permission adjudication, Mirror visitor/Focus eligibility, and broader phase-limited Virtue permissions are not certified by this batch. The current succession workflow requires a ready, named heir and a parent not already marked retired or succumbed; it is not a historical/imported succession tool. Existing manual edits and direct owner-editable character documents remain outside an anti-cheat guarantee. Phase tests use deterministic PostgreSQL interleavings, not a live multi-connection stress test.

## Findings

Priority P1 means an ordinary supported workflow can produce materially incorrect game state or outcomes. P2 means a narrower rules error, a substantial completeness gap, or a limitation that needs to be explicit. "Reproduced" refers to the audit counterexamples; "Static" means the relevant source rule and consuming code were inspected, without an authenticated multiplayer reproduction.

### P1: Incorrect Outcomes

**F01. Ringwraith defenses exist as text but do not govern damage. Reproduced.**

- Source: Hands of the White Wizard, p. 136. Dwimmerlaik protects against ordinary damage and Wounds, with exceptions and a special zero-Endurance procedure.
- Imported text retains this rule, but `damageFoe` subtracts ordinary damage and does not inspect Dwimmerlaik. `hitFoe` has no damage-source classification for ordinary weapons, magical weapons, or fire.
- An ordinary five-damage attack removes five Endurance from a Ringwraith. The player should not have to know to undo the tracker result.
- Evidence: [combat.ts](src/rules/combat.ts#L274), [adversaries.json](content/white-wizard/adversaries.json#L208).
- Related gap: Deadly Voice's extra consequences for Miserable heroes are not represented by the generic `onFail` shadow-attack metadata. The Black Shadow has a counter and cure controls, but its terminal result becomes ordinary `dying`, not a distinct death state.

**F02. Hero Special Damage does not conserve Success icons. Static.**

- Source: Core, p. 99; errata, p. 2. Each Special Damage expenditure consumes an icon.
- The hero hit dialog preselects Piercing when all rolled icons could reach the threshold, yet still lets all those icons buy Heavy Blows. Its Piercing checkbox can also be enabled independently of a valid triggering result.
- Example: a sword hit on 9 with one icon can default to Piercing and also apply one Heavy Blow using that same icon.
- Fend Off and Shield Thrust are reminders, not applied effects. Fend Off has no temporary Parry state in the character/encounter model.
- Evidence: [roll-dialog.tsx](src/components/characters/roll-dialog.tsx#L376), [roll-dialog.tsx](src/components/characters/roll-dialog.tsx#L577), [combat-state.ts](src/rules/combat-state.ts#L5).
- The adversary dialog already tracks `iconsLeft`; the hero side should meet the same standard. Explicit Loremaster overrides can remain, but should be separate from calculated outcomes.

**F03. A hit makes its own Protection test prematurely Weary. Reproduced.**

- Source: Core, p. 99. When a hit newly makes the target Weary, its Protection test precedes that Weariness.
- `takeHit` deducts Endurance immediately. The pending Protection record does not preserve the pre-hit condition, and `buildRoll` derives Weariness from the reduced Endurance.
- A hero one Endurance above Load who takes two damage receives a Weary Protection roll incorrectly.
- Evidence: [operations.ts](src/rules/operations.ts#L617), [combat-state.ts](src/rules/combat-state.ts#L16), [rolls.ts](src/rules/rolls.ts#L292).

**F04. Knockback can restore Endurance that should not remain. Reproduced.**

- Source: Core, p. 99. Halve the attack's Endurance loss, rounding up.
- `lastDamage` records only the loss remaining after Endurance is clamped to zero. Knockback then halves that truncated loss.
- With 5 Endurance and an attack inflicting 12 damage, the correct halved loss is 6, leaving 0. The app restores the hero to 2 Endurance.
- Evidence: [operations.ts](src/rules/operations.ts#L617), [operations.ts](src/rules/operations.ts#L666).

**F05. Wound-severity dice use the wrong ordering. Reproduced.**

- Source: Core, pp. 86 and 101. Tough as Old Tree-roots chooses the better injury result; fewer recovery days are better.
- Severity is generated with the ordinary action-roll selector, where a higher number is better. Between 2 and 8, the supposedly beneficial choice becomes an eight-day injury instead of two days. Deadly Wound has the inverse problem for numeric results.
- This pattern appears in combat, direct wounds, journey wounds, and environmental injuries.
- Evidence: [combat.ts](src/rules/combat.ts#L587), [roll-dialog.tsx](src/components/characters/roll-dialog.tsx#L416), [activities-panel.tsx](src/components/campaigns/activities-panel.tsx#L202).
- Use a severity-specific ordering, as environmental Endurance-loss rolls already do, rather than reusing action success ordering.

**F06. Hideous Toughness can use the defender's weapon Injury. Static.**

- Source: Core, p. 99; revised Hideous Toughness in errata, p. 2.
- The hit form sends `injury: null` for a non-Piercing attack. If that hit triggers Hideous Toughness, `damageFoe` falls back to `adv.attacks[0].injury`: the defender's attack, not the attacking hero's weapon.
- The attacking weapon's Injury must survive the request even when the original hit was not Piercing. Otherwise the forced Protection TN changes with the monster's equipment.
- Evidence: [combat.ts](src/rules/combat.ts#L279), [roll-dialog.tsx](src/components/characters/roll-dialog.tsx#L619).

**F07. Loremaster-entered journey results can omit target consequences. Static.**

- Source: Core, p. 112; Moria, p. 37. Several events specifically injure or burden their target.
- The manual event buttons record `by: ""`. The consequence workflow derives the target only from `event.result.by`, so it becomes `null` for those results.
- Target-specific Wounds, Shadow, and the additional Mishap Fatigue can disappear, although the event itself is completed and ordinary company Fatigue is applied.
- Evidence: [activities-panel.tsx](src/components/campaigns/activities-panel.tsx#L181), [activities-panel.tsx](src/components/campaigns/activities-panel.tsx#L220), [activities.ts](src/rules/activities.ts#L318).
- Store who faces an event separately from who enters its result; require a target before applying target-specific consequences.

**F08. Shared actions are not consistently atomic or conflict-safe. Static; multiplayer reproduction outstanding.**

- Character mutations read and rewrite the entire JSON document without a version predicate. Simultaneous damage, Hope spending, or advancement can overwrite each other.
- Company operations perform separate character writes and then a campaign write. `applyToHeroes` ignores database update errors; journey completion ignores its returned operation errors before deleting the journey.
- Retrying an interrupted completion can duplicate already-applied changes. Conversely, a partial failure can discard the activity before all heroes receive its consequences.
- Evidence: [actions.ts](src/app/characters/actions.ts#L65), [hero-updates.ts](src/app/campaigns/hero-updates.ts#L33), [activity-actions.ts](src/app/campaigns/activity-actions.ts#L43), [fellowship-actions.ts](src/app/campaigns/fellowship-actions.ts#L15).
- Encounter and activity reducers already use optimistic concurrency; Fellowship spending has an atomic database function. Extend those protections to complete game actions, including resource payment, result application, and logging.

### P2: Rules Fidelity

**F09. Small Folk misses ordinary larger opponents. Reproduced.**

Core p. 85 grants the Hobbit's close-combat Parry bonus against a creature larger than the Hobbit. The implementation requires the adversary's `size` to be `large`, which means greater than human-sized in this data model. An ordinary human-sized Orc receives no Small Folk penalty. The schema needs relative size, not just the engagement-capacity distinction. Evidence: [combat.ts](src/rules/combat.ts#L147), [schemas.ts](src/content/schemas.ts#L204).

**F10. Cram does not grant company-wide short-rest recovery. Static.**

Core p. 81 grants additional short-rest Endurance to the owner and company, based on the owner's Wisdom. The reducer looks only at the resting hero's own Cram and Wisdom; the company action sends the same plain `shortRest` operation to everyone. Lembas, by contrast, does have a company-context path. Evidence: [operations.ts](src/rules/operations.ts#L239), [company-actions.ts](src/app/campaigns/company-actions.ts#L19).

**F11. Several enchanted qualities are reminders rather than active mechanics. Rune-scored Helm reproduced; remaining items statically traced.**

The content includes 23 Enchanted Rewards. Substantial numeric support exists for improved ordinary Rewards, Mithril, Rune-scored Armour, Weapon, and Shield. However, Biting Dart, Cleaving, Flame of Hope, Foe-slaying, Gleam of Terror, Hammering, Hollow Steel, Luminescence, Rune-scored Helm, and Straight Flight do not have corresponding operational handling in the inspected rules/consumer paths.

Some effects legitimately need narrative adjudication. Others have definite mechanical consequences: a Rune-scored Helm currently does not prevent Weary combat-task rolls, and Foe-slaying does not impose its Protection consequence. Preset items such as the Helm of Hadda therefore import successfully without delivering all their properties. Label manual effects explicitly. Evidence: [enchanted-rewards.json](content/core/enchanted-rewards.json#L2), [rolls.ts](src/rules/rolls.ts#L292), [roll-dialog.tsx](src/components/characters/roll-dialog.tsx#L468).

**F12. Weapon use and equipment state are underspecified. Spear enchantment rejection reproduced.**

- FAQ p. 5 permits ranged Enchanted Rewards on a spear, applicable when thrown. `qualityFits` checks `ranged` and ignores `thrown`, rejecting those designs.
- The attack request has no melee/thrown mode. Ordinary spears have `thrown: true` but `ranged: false`, so throwing cannot correctly select stance, Fierce Shot, or ranged-quality behavior.
- Sure at the Mark's thrown-stone rule has no dedicated stone attack in the gear data or attack analyzer.
- Famous gear has `equipped` but no separate carried/stored state. Its Load, Eye contribution, and curses are tied to that single flag. Carrying a weapon without wielding it cannot be represented distinctly.
- `rangerExempt` checks ordinary shield/helm fields, overlooking equipped famous shields/helms. Forced-march Fatigue also bypasses that exemption in journey completion.
- Evidence: [treasure.ts](src/rules/treasure.ts#L149), [gear.json](content/core/gear.json#L2), [rolls.ts](src/rules/rolls.ts#L12), [activities.ts](src/rules/activities.ts#L302).

**F13. Required Banes are not validated. Reproduced.**

Enchanted Reward data records `bane: "required"` and craftsmanship-conditional requirements. The item validator checks allowed Bane types and maximum counts, but never enforces those requirements. An Elven Biting Dart bow with no Bane is accepted. Evidence: [treasure.ts](src/rules/treasure.ts#L170), [enchanted-rewards.json](content/core/enchanted-rewards.json#L8).

**F14. Journey calculations lack route-level inputs. Static.**

- Core p. 111 adds days for hard-terrain hexes. `journeyDays` supports `hardHexes`, but neither the journey schema nor its callers supply that information.
- Peril is a manual event count, not a location. A marching result can skip across a perilous area or reach the destination before the UI offers the peril controls.
- Mount Vigour is derived from living standard and subtracted by every ordinary arrival operation. There is no per-hero mount possession/use flag to distinguish an unmounted hero from one with an appropriate mount.
- Events have a road/hard-terrain modifier, but that single event field is not a route model and does not fix total travel time.
- Evidence: [activities.ts](src/rules/activities.ts#L109), [activities.ts](src/rules/activities.ts#L356), [activity-actions.ts](src/app/campaigns/activity-actions.ts#L53), [operations.ts](src/rules/operations.ts#L409).

**F15. Strider Mode is a partial toolkit, not a complete solo workflow. Static.**

The app supports TN 18, 15 creation points, the Strider feature, Skirmish modifiers, Telling/Lore/Fortune/Revelation tables, and milestone awards. Missing or disconnected pieces include:

- The expanded solo Journey Events table and Patron quest tables are not in the Strider content schema/import.
- Source pp. 3 and 16-19 remove journey roles; the app retains role-gated marching and event rolls and Loremaster-only activity controls.
- The solo Fellowship score is displayed as a base value, but there is no separate persisted solo pool. The ordinary company rating excludes Strider heroes.
- Gain Ground exists, but the distinct Skirmish escape resolution is not exposed as such.
- Solo Eye changes include manual controls and some prompts, rather than a complete event-driven implementation. The solo starting calculation also omits the Lifepath Grey Wizard modifier used by the company calculation.
- Evidence: [strider.ts](src/rules/strider.ts#L50), [strider-panel.tsx](src/components/characters/strider-panel.tsx#L27), [activity-panel.tsx](src/components/characters/activity-panel.tsx#L37), [fellowship.ts](src/rules/fellowship.ts#L33), [schemas.ts](src/content/schemas.ts#L158).

**F16. Hobbit Walks is imported as tables, not as a journey ruleset. Static.**

Hobbit Tales p. 16 uses one Shire event, or two for a particularly long walk, seasonal Fatigue values, and its own recovery guidance. The app offers its tables in Tools but only core/Moria journey modes in the activity reducer. Choosing a Shire map does not select Hobbit Walks. TN 18 for the supplied Hobbit pregens is also not independently supported: the character model couples the lower base TN to Strider Mode. Evidence: [tables.json](content/hobbit-tales/tables.json), [activities.ts](src/rules/activities.ts#L109), [character.ts](src/rules/character.ts#L232).

### P2: Content Completeness

**F17. The compendium is a lossy projection, not a full rules reference. Missing expansion tables reproduced.**

- All 53 generic expansion roll tables are omitted from its index; only the three regional encounter tables are indexed.
- Lifepath backstories/events, solo oracles, and general core procedures do not become searchable rules entries.
- Adversaries lose their numeric stat blocks in the compendium projection. Weapons, armour, and shields are indexed with empty descriptions, so their numeric game information is absent there too.
- Lore regions/tags are not included in the search projection. Several useful source fields exist but are not searchable.
- The results page does not open a richer detail view or a referenced PDF page. Users must find the original book themselves.
- Evidence: [search.ts](src/content/search.ts#L27), [compendium/page.tsx](src/app/compendium/page.tsx#L64).

**F18. Some extracted sources and core named content never reach curated data. Static.**

The three Starter Set books, both pregen collections, screen, reference cards, and printable forms have text drafts but no dedicated loader entries. The four culture-themed character sheets have no text drafts or PDF form import/export path. Core adventure material is also selective: the Wight-king, Burzgul, Ash, and Elwen stat blocks are absent as named adversary entries, and there is no core lore collection. The screen/cards may legitimately duplicate rules elsewhere; their absence is not automatically a missing rule, but no equivalence audit is recorded. Evidence: [sources.ts](src/content/sources.ts#L56), [sources.ts](src/content/sources.ts#L115), [adversaries.json](content/core/adversaries.json).

**F19. Expansion selection and revision precedence are global. Static.**

Product decision: all expansions must always be enabled for every character and campaign. Global book availability is intentional, not a missing feature; core-only modes and per-campaign or per-character enabled-book lists are not planned. Independent base TN 18/20 is already implemented. This decision does not select a different revision policy or resolve whether future rule updates should change existing characters' calculations; current replacement behavior remains unchanged. The paragraph below preserves the original audit finding.

All books are merged for every character and campaign. There is no persisted enabled-book list, independent short-campaign TN setting, or versioned rules profile. Realms replaces the Rivendell culture/virtues; Hands replaces selected Ruins material. These are documented code choices, not accidental duplicates, but a table cannot select the original versions or a core-only campaign. Derived character values are recalculated under the current global content. Evidence: [sources.ts](src/content/sources.ts#L72), [sources.ts](src/content/sources.ts#L107), [index.ts](src/content/index.ts#L7), [campaign.ts](src/lib/campaign.ts#L29).

**F20. Provenance cannot yet demonstrate curated accuracy record by record. Static.**

Update: the provenance model and record-level review ledger now address the traceability gap; see [F20: Provenance and Record Review](#f20-provenance-and-record-review). The following paragraph preserves the original finding.

`sourceRef` stores a book ID and one positive page number. It does not identify the actual file, printing, PDF-page offset, source hash, erratum, reviewer, or superseded record. Both sample Treasure Indexes share the same book ID and page numbers; their prose distinguishes them, but structured provenance does not. Several maps have no page/file provenance in the manifest. The Moria source itself contains unresolved `page XX` references: those are upstream limitations, not automatically import errors. Evidence: [schemas.ts](src/content/schemas.ts#L11), [famous.json](content/treasure-index/famous.json#L2), [maps.json](content/maps.json).

**F21. Authentication does not separate player knowledge from Loremaster knowledge. Static.**

Update: the approved classifications now govern guide listings/detail URLs, related links, compendium guide/lore inputs, and map listings/signing. Account-wide access uses fresh admin-controlled account metadata, defaults to player, and is independent of campaign roles. The new [storage migration](supabase/migrations/20261022000000_content_visibility.sql) replaces broad authenticated reads with exact approved object paths and a fresh database role check; it has been applied to the linked project. A subsequent dry run confirmed no pending migrations, and a database query verified the 8 player-visible / 13 Loremaster-only map entries and replacement policy. PostgreSQL tests cover manifest parity, players, Loremasters, anonymous access, unknown paths and role spoofing. New signed map links last five minutes, but remain shareable bearer links until expiry; older one-hour links are not revoked. Other compendium collections and live authenticated browser/storage-service behavior remain outside the verified boundary. The paragraph below records the original audit baseline.

Maps and the compendium require sign-in, but all invited users can access Loremaster maps and adventure summaries. The map storage policy grants reads to every authenticated user; neither map metadata nor lore entries have a visibility classification. This matches a private-table access model but does not protect campaign secrets. Evidence: [maps/page.tsx](src/app/maps/page.tsx#L18), [20261015000000_maps_bucket.sql](supabase/migrations/20261015000000_maps_bucket.sql#L7), [compendium/page.tsx](src/app/compendium/page.tsx#L15).

**F22. Spanish UI coverage should not be confused with Spanish game-content coverage. Measured and statically traced.**

Culture names, calling names, some expansion virtue names, and map titles have Spanish overrides. The inspected top-level content arrays have no Spanish rules-text overrides; lore schemas have no Spanish fields. The compendium uses the English names/text directly rather than the localization helpers. Changing locale therefore does not produce a Spanish rules reference. Evidence: [localize.ts](src/lib/localize.ts#L1), [search.ts](src/content/search.ts#L19), [schemas.ts](src/content/schemas.ts#L373).

## F20: Provenance and Record Review

The [source registry](content/provenance/documents.json) identifies all 31 supplied PDFs and both map PNGs by exact relative filename and SHA-256, with PDF page counts and known printed-page offsets. Printing numbers remain explicitly unknown rather than being inferred from filenames. The music workbooks and homebrew DOCX are outside this curated rules/map registry.

All curated citations now identify a specific document and distinguish printed folios from one-based PDF locations. The two sample Treasure Indexes and the two pregen collections no longer collapse into their book-family IDs. Range validation rejects reversed/inconsistent spans. Thirty-nine Core records and the Moria Orc Drummer link their exact Errata/FAQ pages. Eight explicit supersession/republication links preserve the existing Realms-over-Rivendell and Hands-over-Ruins choices without introducing duplicate legacy rules or changing revision precedence. The map manifest records every source, including ordered spread pages, endpapers and unpaginated images, and now drives the renderer directly. Map generation verifies the source hash and output dimensions before writing.

The [review ledger](content/provenance/reviews.json) records an explicit outcome for each source-bearing record and reference alias, including composite tables/guides and all maps. Each entry contains the checked scope, method, AI reviewer identity, timestamp, source evidence and a canonical hash of the entire curated record. Dependency hashes include linked errata and superseded files even when those files are not the primary reviewed pages. Changing a record or its source invalidates the recorded evidence in CI. Unsourced nested values are covered by their enclosing record's hash; a first-page citation alone is never taken as proof that all fields match.

### Audit outcome

| Outcome | Records | Meaning |
| --- | ---: | --- |
| Verified | 826 | The stored claims and recorded scope were checked, including explicit warnings where the supplied source remains incomplete. |
| Adjudicated | 8 | Six local defaults/rulings and two Core-version pregen adaptations were explicitly approved by the user; these are not publisher-verified rules or errata. |
| Discrepancy | 0 | The 36 prior discrepancies were addressed through 34 source-backed corrections and two approved adaptations. |
| Unresolved | 0 | Every initially unresolved record now has a bounded evidence-based resolution or an explicit user ruling. Upstream source defects are still documented. |
| Unreviewed | 0 | No inventoried record was silently left without an assessment outcome. |
| Total | 834 | Source-bearing records, composite tables/guides, reference aliases and map entries; not a count of individual rules or PDF pages. |

The initial pass left 68 records unresolved. The follow-up checked all 30 reference aliases against the exact stored target fields and source passages, and regenerated and visually inspected all 21 maps, including their bilingual captions. Alias reviews now fingerprint their target records as dependencies. Map verification covers manifest identity, dimensions, framing, orientation and local derivation, not every publisher cartographic claim or the current hosted storage object. The Lindon line map and Ruins regional map received more precise EN/ES captions without changing asset IDs, source pages, dimensions or access classifications.

Eleven content records were resolved by additional evidence or narrower, source-supported wording. Starter Rules printed p. 17 / PDF p. 19 explicitly classifies a thrown stone under Brawling. Other changes remove unsupported Stone Toad, Ring-lore and hidden-loyalty assertions; preserve ambiguity in the Breredon song and Aragorn scenario; distinguish identification of Isildur's first two treasures from his unrecorded casket; omit the disputed Isengard year; and explicitly disclose the missing fire interval, Ghash severity and Roadwarden passage. No new interval, severity or extra staff power was invented. A `verified` warning about missing source information does not resolve the missing rule itself.

The unresolved follow-up's six approved rulings are unchanged:

| Record | Approved local ruling |
| --- | --- |
| Poor standard of living | Treasure 0 as an application default, not an explicit printed starting-wealth entry |
| Wood-wight | Claws attack rating 3 despite the omitted printed rank |
| Worm-wight | Bite Injury 20 instead of the printed 204 |
| Wailing Horror | Attack spelling "Bite" instead of the printed "ite"; statistics unchanged |
| Moria Orc-band leader | Complete numbered bands 1-3, 4-6 and 7-10, retaining Eye/Gandalf outcomes |
| Tangling Roots | Loss of one Success die on ATHLETICS until a Prolonged Rest |

These are stored as `adjudicated`, with exact approved fields and rationale; schema validation rejects presenting a ruling as source-verified. Two additional adjudicated records are the Core-version adaptations for Balin and Bilbo described below. Publisher pages returned HTTP 403 during the supplementary errata check, so no unverified web-search assertion was promoted to authoritative errata. The ledger's `checked`, `notes`, `evidence`, `recordDependencies`, `ruling` and optional proposed `corrections` provide the record-by-record boundary. **All previously open reviewed-record outcomes are now addressed at the stated scope. Upstream defects remain documented, and this does not certify missing content or every executable rule.**

### Discrepancy follow-up

All 36 discrepancy records were revisited after correction, including any dependent reviews. The dagger's related card citation was rechecked against the newly exposed erratum, rather than having its dependency hash refreshed without review. Five additional Moria fire profiles were checked against Core's Special Damage rule because they share the same formerly incorrect fire resolver.

| Area | Correction |
| --- | --- |
| Core Nameless Thing generator | Corrected all six Eye/Gandalf endpoint pairs, including weakest/strongest statistics and the Fell Ability endpoints; deterministic generator tests exercise the resulting profiles. |
| Core/Moria adversaries | Applied the Craven, Orc-poison and Fear of Fire errata; restored the named Undead, Orc and Wolf inherited abilities. Elwen's bespoke fog effect remains distinct. |
| Realms | Restored Mirror timing/expiry, Elf-land eligibility, the Elf-lord Wound-loss exception, and the precise Deception/Breath of Smoke conditions. |
| Hands | Corrected optional Fiery Blow, Saruman's enthrallment instructions, nested encounter probabilities, passive Lore recognition, mutually exclusive revelation choices and overwhelming-odds wording. |
| Expansion lore and tables | Corrected the 2965 West-gate scene, Jack's unfinished third quest, Snava's curses, tainted draughts, Arcinyas/Frecana motivations, rumour polarity and required rerolls. |
| Virtues, culture and gear | Restored Bree-pony's return choice, Elf-lights' target restriction and Woodmen's later adventuring years; exposed Dagger's already implemented Pierce exception in curated text and search. |
| Starter pregens | Restored all missing virtues under the user's explicit choice to use current Core versions, not pretend the original Starter wording is identical. |

Fiery Blow now costs one Success icon for each selected use, sharing the attack's budget with other special results. The server rejects overspending, attempts without icons and attacks without the option. All six fire attacks use the corrected resolver; EN/ES controls expose the count and preserve it on uncertain-save retry. This does not alter the separate retaliatory Flame of Udun ability. The inherited Deathless integration also rejects cancellation of Bane-of-Undead Wounds, restoration of fatal Bane damage and healing at merely reduced Endurance; existing round-start Hate handling is preserved.

Balin now has Dark for Dark Business, Dour-handed and Durin's Way; Bilbo has Brave at a Pinch, Mastery and Sure at the Mark. Both adaptations are separately `adjudicated`, with exact virtue-list values and dependencies on the selected Core definitions. Printed attributes, ranks, favoured marks and base derived totals remain intact. The warning is visible in the picker before creation and is saved in character notes. Current Core effects are tested, including Bilbo's Favoured stone attacks and rune-only Piercing Blows. No previously saved character is automatically granted these virtues.

These are source/data corrections plus fixes to directly coupled executable mechanics, not a new complete automation layer. Cauthlin/Saruman's compelled-attack consequences, Osklhug's stance condition, Ghost Bird's escape timing, and narrative choices remain manual or assisted where no dedicated state/action workflow exists. The prior bilingual Fellowship introduction correction and Hollow Steel category verification remain in place.

Review distinguishes semantic comparison from text extraction and source-location validation. The 30 Treasure Index items were compared against populated PDF widget annotations: ordinary extracted page text contains only the blank form labels. Strider's numbered table rows were compared with the PDFs, and Eye/Gandalf assignments were checked on rendered pages 8, 11 and 14. All fourteen pregen front sheets were rendered to inspect numerical values, skill/proficiency dots and favoured marks rather than relying on flattened text.

Confirmed source limitations remain explicit. Moria's unresolved `page XX` references are attached to the affected source pages as upstream limitations, not labelled as import errors. Rendered Lone-lands pages confirm that the Wood-wight's attack rank is actually omitted and the Worm-wight's Injury actually prints as `204`; the curated rank `3` and Injury `20` are user rulings, not alleged extraction repairs or publisher errata. Hobbit Tales' Tangling Roots notation and Hands' conflicting Isengard dates are also recorded upstream. Source-location checks alone do not certify map accuracy or cross-edition reprint equivalence.

Verification is reproducible with `npm run test:provenance`. The ordinary suite validates registry integrity, every citation's document/page/offset, complete ledger coverage and fingerprints, and rejects approval based only on location checks. With local purchased files present, it also verifies file hashes and PDF page counts. The separate extracted-text audit was run against all 26 existing PDF drafts (1,412 pages). Local-source tests skip explicitly when the purchased files are absent; a CI pass without them is not fresh source verification.

Initial F20 validation: **516 tests passed across 43 files**; TypeScript, ESLint, the production build and patch whitespace checks passed. That public-bundle check found **0 leaks** across 1,586 sampled prose fields.

Unresolved follow-up validation: **45 focused provenance/content/search tests passed**, plus the separate local PDF extraction comparison. TypeScript, lint on changed TypeScript files, the production build and patch whitespace checks passed; the new public-bundle check found **0 leaks** across 1,587 sampled prose fields. All 21 maps were regenerated from fingerprinted sources and visually reviewed, preserving dimensions and approved access classifications. The six approved ruling values are pinned by regression tests, and all 30 aliases have checked target-record dependencies. The full suite was not rerun for this follow-up. No database changes, source-PDF publication, hosted map replacement or deployment were performed.

Discrepancy follow-up validation: **537 tests passed across 44 files**, including persistence tests, all local source/provenance checks, deterministic generator/combat regressions, both UI locales, retry preservation and the pregen warning. TypeScript, ESLint, production build and patch whitespace checks passed. The public-bundle check found **0 leaks** across 1,597 sampled prose fields. No migrations, source-PDF publication or deployment were performed. Reload clients when deploying the corrected action semantics; existing saved foes remain readable, but historical outcomes and already-created characters are not retroactively rewritten.

## Overall Verdict

**This is a substantial companion for a knowledgeable table, but not yet a faithful digital implementation of the whole source library.**

The strongest layer is PDF text extraction, which was verified against the actual files. Structured cultures, creation costs, basic dice, many virtues, common combat calculations, core/Moria journeys, councils, treasure construction, and campaign bookkeeping are meaningful implementations, not just placeholders.

The weakest boundaries are between rule descriptions and executable effects, between individual rolls and complete persisted actions, and between maps/adventure summaries and playable scenario state. A Loremaster with the books can use the app productively, but must know when its automation is incomplete or wrong. A new group cannot safely assume that a listed virtue, enemy ability, or expansion is fully handled.

No unsupported overall "percentage complete" is assigned: one missing immunity or spend constraint matters more than dozens of imported names.

## Original Verification

| Check | Observed result | What it establishes |
| --- | --- | --- |
| Source inventory | 36 files: 31 PDFs, 2 PNGs, 2 XLSX workbooks, 1 DOCX | All attached source groups accounted for |
| PDF-to-draft comparison | 26 documents, 1,412 pages, exact extracted-text matches | Existing raw text drafts are not stale relative to the source files |
| PDFs without text drafts | Homebrew Middle-earth map and four fillable culture sheets | Known unextracted text/form sources; map has a separate rendering path |
| Original tests | 300 passed | Existing implementation baseline |
| Suite with audit evidence | 302 passed, 9 expected failures, 311 total | Baseline plus a passing fixture check, passing provenance check, and nine confirmed counterexamples |
| Typecheck and lint | Passed | Audit additions conform to the current project checks |
| Production build | Passed | No gameplay changes were needed to produce the audit |
| Public-bundle leak check | 1,203 phrases from 52 content files checked against 29 public files; 0 matches | No sampled long-form book text detected in the built public assets |

At the original audit baseline, nine cases were marked `it.fails`: a green baseline run meant the documented source expectation still failed. They have now been converted to ordinary passing regressions as described in Repair Progress. The private PDF comparison skips when the source folder is absent, such as in CI.

Run the evidence with:

```sh
npx vitest run scripts/content-audit.test.ts --reporter=verbose
```

Not verified: authenticated browser flows, live database migrations/RLS execution, concurrent multiplayer behavior, availability/quality of all deployed map objects, every illustrated/underlined PDF datum, or every curated stat and prose claim. Exact raw text matching does not validate the manual JSON transcription that follows it. No production data, migrations, or deployments were changed.

## Transfer Pipeline

1. **Original documents:** private, ignored source files. Office documents and images are outside the PDF text extractor.
2. **Extraction:** [scripts/extract-pdf.mts](scripts/extract-pdf.mts) emits page-numbered JSON and text drafts. It reads only the selected directory, not subdirectories recursively; nested downloads require `SOURCE_DIR`. This audit independently walked all source directories.
3. **Curation:** selected tables, stats, abilities, and short summaries are manually represented in 52 content JSON files. Drafts are not loaded by the app. No automated importer-to-golden-data reconciliation was found.
4. **Registration:** [src/content/sources.ts](src/content/sources.ts) explicitly imports curated files and defines replacement decisions.
5. **Merging:** [src/content/index.ts](src/content/index.ts) concatenates arrays, merges objects, and keeps the first scalar. It does not reconcile records by ID or apply errata automatically.
6. **Validation:** Zod checks record shapes and book IDs; tests check IDs, references, attributes, and table-face coverage. These checks are valuable but do not establish source fidelity for each field.
7. **Rules/UI:** [src/rules/rolls.ts](src/rules/rolls.ts), [src/rules/combat.ts](src/rules/combat.ts), [src/rules/activities.ts](src/rules/activities.ts), and related modules interpret only the effects they explicitly know about. Many other effects remain strings.
8. **Persistence:** character, encounter, activity, and campaign documents are separate records; their update boundaries do not always match a single game action.
9. **Maps:** [scripts/build-maps.mts](scripts/build-maps.mts) renders selected PDF pages or PNGs to WebP full images and previews. Files must be uploaded separately to the private bucket, then signed URLs feed the image viewer. This is independent of the text/content pipeline.

### Curated Inventory

| Collection | Count |
| --- | ---: |
| Cultures | 12 |
| Callings | 6 |
| Virtues | 65 |
| Ordinary Rewards / Enchanted Rewards | 6 / 23 |
| Distinctive Features | 26, including Strider and Fairy-blood |
| Weapons / armour-and-helm entries / shields | 16 / 5 / 3 |
| Adversaries | 125 |
| Patrons | 13 |
| Lore summaries | 251 |
| Generic expansion roll tables | 53 |
| Regional encounter tables / core Revelation examples | 3 / 10 |
| Preset artefacts and wondrous items / famous-item templates | 32 / 12 |
| Curses / living standards | 9 / 6 |
| Lifepath backstories / Major Events | 36 / 12 |
| Map manifest entries | 21 |

Strider's nested oracle tables and the Nameless Thing generator are additional structures, not part of the 53 generic roll tables. Counts measure records, not verified game coverage.

## Source Coverage

"Implemented" below means meaningful executable support exists, subject to the findings above. "Reference" means the app offers summaries/tables or reminders requiring adjudication. "Draft only" means extraction exists but no dedicated runtime import was found. All 31 PDFs are represented by the rows below; grouped rows state their document count.

| Source | Transfer and current representation | Important boundary |
| --- | --- | --- |
| Core Rulebook | 6 cultures, 6 callings, 42 virtues, gear, Rewards, curses, 21 adversaries, 6 patrons, encounter/generator data; extensive rules modules | Core mechanics are substantial but have P1 defects; named adventure foes and core lore are incomplete |
| Character Lifepaths | 36 backstories for the six core cultures; 12 events affecting experience, TNs, skills, living standard, and other values | No extension of the supplied backstory tables to the six supplement cultures; source itself covers six |
| Rivendell | Elrond patron imported; High Elf material taken from Realms instead | Revised-only policy, not a selectable original version |
| Realms of the Three Rings | 2 cultures, 8 virtues, 13 adversaries, 1 additional patron, 3 tables, 53 summaries, map | Tree-people, several virtues, Elf-land recovery, Mirror, and tonic support; much location/adventure behavior is reference-only |
| Moria: Through the Doors of Durin | 1 culture, 2 virtues, 4 patrons, 32 adversaries, 3 Mithril qualities, 10 treasures, 23 tables, 52 summaries, map | Delvers, underground distance/events, some hazards and Moria-madness implemented; Seeking/Renown, supplies, vertical routing, and site changes remain manual |
| Peoples of Wilderland | 3 cultures, 13 virtues, 4 summaries | Strong character integration: Furious, Hound, Herbal Remedies, Forest Harrier, Skin-coat, etc.; still inherits shared combat/gear limitations |
| Hands of the White Wizard | 18 adversaries, Saruman patron, Shadow track/tallies, 10 tables, 1 treasure, 24 summaries, maps | Voice of Wisdom, ward, progression controls, and Black Shadow have code; Ringwraith defenses and conditional abilities are incomplete; plot progress is not a scenario engine |
| Ruins of the Lost Realm | 25 adversaries, 1 treasure, 2 tables, 48 summaries, maps | Selected shared material is superseded by Hands; landmark exploration and schemes need the book and manual tracking |
| Tales from the Lone-Lands | 12 adversaries, 2 treasures, 2 tables, 17 summaries, five maps | A few adventure-specific hooks/undertakings exist; there is no linked adventure/scene/outcome runner |
| Hobbit Tales | 4 adversaries, Fairy-blood, 13 tables, 53 summaries, four maps | Reference coverage is extensive; Hobbit Walks and pregens are not complete workflows |
| Strider Mode | Oracles, 10 milestones, thresholds, creation changes, some solo roll/combat support | No expanded solo journey tables or Patron quest import; incomplete solo campaign lifecycle |
| Starter Set: The Rules | Draft only as a source collection; overlapping core rules implemented elsewhere | No separately selectable Starter rules profile |
| Starter Set: The Shire | Draft only as a source collection | Hobbit Tales overlap is not a recorded replacement/equivalence mapping |
| Starter Set: The Adventures | Draft only | No adventure content registration or ready-to-run encounters from this book |
| Loremaster Screen | Draft only | Some summaries duplicate implemented core rules; no imported screen view or checked rule-by-rule equivalence |
| Errata and FAQ | Extracted; corrections manually incorporated across JSON and TypeScript | Many corrections are honored, but FAQ spear support is missed and there is no per-correction checklist |
| Starter Set printable maps: Eriador and Shire (2 PDFs) | Rendered through the map pipeline | Viewable maps, not route data |
| Starter Set Pregen Characters | 16-page text draft | No pregen templates/importer or independent pregen TN policy |
| Downloadable Pregens | 12-page text draft | No pregen templates/importer |
| Starter Set Stance/Journey Cards and War Gear Cards (2 PDFs) | Text drafts | No card interface; overlapping data needs reconciliation with core and errata |
| Journey Log | Text draft; the app has its own journey tracker | No printable/PDF log round-trip or route sketch model |
| Blank Magical Treasure Index | Text draft; the app has individual item editing/generation | No campaign-level source-form index import/export |
| Sample Treasure Indexes: Erebor and Lone-lands (2 PDFs) | 18 artefact/wondrous templates and 12 famous templates | Shared structured source ID; several qualities only remind rather than execute |
| Four fillable culture character sheets (4 PDFs) | No text drafts or form transfer | App sheets represent many fields independently; no field-by-field PDF round-trip audit/import/export |
| Homebrew Middle-earth Map | Direct PDF rendering registered | No geographic or mechanical layer |

### Other Sources

| Non-PDF source | Observed representation |
| --- | --- |
| Two annotated Loremaster PNG maps | Both registered and rendered; no structured landmark/hex import |
| The Hobbit soundtrack workbook | Four worksheets: Complete Database, Tracks, Tags, Track Tags; no runtime ingestion |
| The Lord of the Rings recording workbook | Same four-sheet organization; no runtime ingestion |
| Combat Cheat Sheet document | Readable combat-sequence/engagement reference; no DOCX import or registered rules source |

The soundboard is explicitly a non-linked, coming-soon module in [src/app/page.tsx](src/app/page.tsx#L16). Its mention in the README is not evidence of an implemented audio feature. The workbooks contain metadata, not playable audio assets by themselves.

## Map Fidelity

The two attached images correspond to `landmarks` and `landmarks-merp` in [content/maps.json](content/maps.json#L5). Their legends use different numbered catalogues: 38 entries in the first image and 46 in the second. A number is therefore meaningful only within that particular map/version, not as a universal landmark ID.

Both maps present three land classifications, impassable terrain, perilous areas, and a scale of 20 miles per hex. In the app these are pixels. No machine-readable hex geometry, land classification, route, passability, peril boundary, landmark coordinate, or map-to-lore relationship was found.

The viewer provides pan, zoom, pinch, keyboard navigation, and preview/full-resolution switching. This is useful reference support, but not journey planning. Selecting Moria, Shire, or a MERP-enhanced map does not alter journey rules or import encounters. MERP additions should remain explicitly identified as external/homebrew provenance rather than silently becoming TOR canon.

For meaningful game integration, each map needs its own scale and coordinate calibration, with stable landmark IDs, per-map marker numbers, source references, and separate official/homebrew layers. Journey rules should consume route segments; they should not infer rules from image colors at play time.

## Playability

| Gameplay area | What works now | What still needs the table |
| --- | --- | --- |
| Hero creation | Culture/calling choices, previous-experience budget, ordinary equipment eligibility, common Virtue/Reward, lifepaths | Ruleset selection, pregens, some cross-feature validation |
| Action resolution | Feat/Success dice, Favoured cancellation, Hope/Inspiration, Weary/Miserable, degrees, many bonuses | Supporter's actual identity/payment; some narrative and item effects; trusted client-entered outcomes |
| Combat | Stances, target stats, common attacks, Hate budget, queued tests, many Fell Abilities, conditions | Correct P1 handling; action economy/engagement eligibility; multiple special qualities; thrown weapon mode |
| Journeys | Core and Moria marching/events, party Fatigue, roles, manual peril counts, arrival controls | Actual routes, terrain duration, individual mounts, reliable manual target assignment, Strider/Hobbit variants |
| Councils/endeavours | Resistance, corrected time limits, progress, attitude modifiers, some virtues | Narrative stakes/allowed skills, risk consequences, richer failure/success outcomes; activity rerolls are disabled |
| Fellowship | Recovery, Yule aging/points, selected undertakings, songs, shared pool and patrons | Consistent phase-level budgets, atomic writes, manual undertaking outcomes, company-wide cross-hero effects |
| Advancement/heirs | Costs, caps and per-request rank checks, reserve points, inherited gear | A persisted phase allowance; parent/transfer eligibility and post-inheritance equipment validation; atomic one-time succession |
| Shadow/Eye | Shadow/scars, madness flaws, optional Eye thresholds, Revelation tools, selected expansion tracks | Consistent event-driven Eye changes across all mutation paths and complete terminal-condition handling |
| Treasure | Hoards, Blessings, item templates, craftsmanship, awakening, many numeric qualities | Full quality execution, mandatory Banes, ranged uses, carried-versus-equipped distinction, narrative curse tracking |
| Adventures/settings | Searchable short summaries, named foes, random tables, maps | Scene relationships, discoveries, secrets, factions, triggers, objective state, consequences and persistent location changes |
| Solo play | Character changes, oracles and milestone controls | Complete self-contained solo journey/Fellowship/encounter workflow |

A digital companion does not need to automate narrative judgment. It does need to make its boundary clear: an effect should be either calculated correctly, presented as an explicit manual task, or marked unsupported. Currently those states are not reliably distinguished.

## Further Risks

These are additional code-level observations, not separate reproduced counterexamples:

- Adversary Weariness checks current Hate/Resolve rather than recording whether the round began at zero. Spending the final point can affect later rolls in that same round prematurely.
- Denizen of the Dark affects attack construction, while `foeProtectionRoll` has no lighting input despite source wording covering all rolls.
- The hero's Superior Reinforced shield helper supports a Bane argument, but ordinary derived Parry calls it without that context.
- Rerolls from Cirdan, Foresight, and Mirror are suppressed for activity rolls. Valid journey/council/endeavour use cannot update the recorded activity result through those controls.
- `fellowshipFocus` is one free-text string, not a relationship to one or two heroes. Three is Company's second Focus and cross-hero consequences are not structurally modeled.
- Advancement validates one purchase request, not the total purchases in one recorded Fellowship Phase. Many phase-limited actions remain repeatable manual operations.
- Heirlooms are applied after creation validation. A transferred item is not revalidated against the heir's culture, and successful insertion is not atomically tied to retiring the parent.
- There is no persistent custom-adversary catalogue behind the Nameless Thing generator; the encounter API accepts registered `adversaryId` values. Generated threats cannot simply become fully functional encounter participants.

## Recommendations

1. **Repair calculated outcomes first.** Prioritize F01-F08 and convert the expected-failure probes to passing regression tests. Add interaction tests for icon allocation and manual journey targeting.
2. **Introduce one game-action boundary.** A committed roll/action should validate context, spend resources, apply effects, and record its result once, with conflict handling. Keep explicit manual overrides for the Loremaster.
3. **Classify every mechanic.** Add an audited status such as automated, assisted/manual, reference-only, or unsupported to virtues, qualities, Fell Abilities, undertakings, and rules variants. This is more useful than a blanket "expansion supported" label.
4. **Keep all expansions enabled.** Do not add selectable book lists or core-only profiles. Document errata/revision precedence and decide separately whether future rule updates should migrate existing characters or preserve historical calculations. Base TN and journey mode remain independent settings.
5. **Make source identity unambiguous.** Record the document and revision, printed/PDF pages, and replacement lineage. Build a golden ledger for every numerical stat block, culture array, table face, and erratum; give underlining and icon-dependent facts explicit visual checks.
6. **Complete alternate workflows.** Implement Strider journeys and solo Fellowship, Hobbit Walks, and pregen templates before advertising those sources as fully represented. Do not use Strider Mode merely to obtain TN 18.
7. **Connect the reference layers.** Add full stat/detail views and indexing for existing tables/lifepaths/oracles, then connect maps, landmarks, foes, treasures, and adventure summaries using stable IDs and visibility rules.
8. **Model expansion state deliberately.** Moria needs discovery/supply/site context; Hands needs conditional enemy and campaign effects; adventure books need scenes, secrets, triggers, and consequences. Summaries can remain concise without discarding those relationships.
9. **Then complete optional presentation features.** Spanish rules content, PDF form exchange, printable logs/cards, and soundboard metadata ingestion are separate workstreams. None should block correction of game-changing outcomes.

## Acceptance Criteria

A claim that the app faithfully represents a book or expansion should require:

- Every source mechanic/content group is accounted for as implemented, manual/reference, superseded, or deliberately omitted, with a reason.
- Representative source-derived end-to-end scenarios pass, including edge cases and interactions with the core rules.
- All automatic effects use the correct trigger, recipient, duration, resource cost, and timing.
- Rolls and their payments/consequences cannot be duplicated or lost during retry or concurrent use.
- Players see only authorized campaign knowledge, while the Loremaster can explicitly reveal material.
- No item, map, or source label implies a level of support the workflow does not provide.

The current app meets parts of these criteria, but not the complete set. Its useful next milestone is reliable, clearly scoped assisted play, not merely a larger content count.
