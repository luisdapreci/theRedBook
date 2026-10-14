import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import { getCoreContent } from "@/content";
import { createCharacter } from "@/rules/character";
import { encounterSchema, newFoe } from "@/rules/combat";
import { CampaignHub } from "./campaign-hub";
import { CombatTracker } from "./combat-tracker";
import { ActivitiesPanel } from "./activities-panel";
import { ActivityPanel } from "@/components/characters/activity-panel";
import { StriderPanel } from "@/components/characters/strider-panel";
import { councilSchema, endeavourSchema, journeySchema, type ActivityData } from "@/rules/activities";
import { campaignStateSchema } from "@/lib/campaign";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/app/campaigns/encounter-actions", () => ({ startEncounter: vi.fn(), endEncounter: vi.fn(), runEncounterAction: vi.fn() }));
vi.mock("@/app/campaigns/activity-actions", () => ({ startActivity: vi.fn(), endActivity: vi.fn(), runActivityAction: vi.fn() }));
vi.mock("@/app/characters/actions", () => ({ runCharacterOperation: vi.fn() }));

const content = getCoreContent();
const hero = createCharacter(content, {
  name: "Folco",
  cultureId: "hobbits",
  attributeSet: 0,
  cultureFavouredSkill: "stealth",
  cultureProficiency: "bows",
  extraProficiency: "swords",
  distinctiveFeatures: ["merry", "rustic"],
  callingId: "scholar",
  callingFavouredSkills: ["lore", "riddle"],
  skillRaises: {},
  proficiencyRaises: {},
  weapons: ["bow"],
  armour: null,
  helm: false,
  shield: null,
  usefulItems: [],
  virtue: { id: "confidence" },
  reward: { id: "keen", target: "bow" },
});

describe.each(["en", "es"] as const)("Strider controls (%s)", (locale) => {
  it("renders localized quest, phase and Eye controls", () => {
    const html = renderToStaticMarkup(<NextIntlClientProvider locale={locale} messages={locale === "en" ? en : es} timeZone="UTC" onError={(error) => { throw error; }}>
      <StriderPanel character={{ ...hero, striderMode: true }} content={content} busy={false} onOperation={() => {}} onAward={() => {}} />
    </NextIntlClientProvider>);
    expect(html).toContain(locale === "en" ? "Patron quests" : "Misiones de los Patrones");
    expect(html).toContain(locale === "en" ? "Fellowship Phase" : "Fase de Comunidad");
  });
});

describe("CampaignHub", () => {
  const render = (role: "loremaster" | "player") =>
    renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en}>
        <CampaignHub
          campaign={{ id: "c1", name: "Tales", joinCode: "ABCD1234", isOwner: role === "loremaster", state: campaignStateSchema.parse({ fellowship: 2, fellowshipMax: 4, eyeAwareness: 3, year: 2965, season: "autumn", patrons: ["gandalf"], songs: [{ uid: "song000001", title: "The Road Goes Ever On", kind: "walking" }] }) }}
          me={{ userId: "u1", displayName: "Luis", role, characterId: null }}
          members={[
            { userId: "u1", role: "loremaster", displayName: "Luis", characterId: null, character: null },
            { userId: "u2", role: "player", displayName: "Ana", characterId: "h1", character: hero },
          ]}
          initialRolls={[
            {
              id: 1,
              user_id: "u2",
              character_id: "h1",
              label: "Stealth",
              roll: { options: { rating: 3, tn: 15 }, result: { featDice: [8], featKept: 8, successDice: [6, 2, 4], successValues: [6, 2, 4], total: 20, icons: 1, tn: 15, passed: true, degree: "great" } },
              created_at: "2026-10-13T16:00:00Z",
            },
            { id: 2, user_id: "u2", character_id: "h1", label: "Stealth", roll: { note: "Go quietly, Make haste" }, created_at: "2026-10-13T16:01:00Z" },
          ]}
          myCharacters={[]}
          content={content}
        />
      </NextIntlClientProvider>,
    );

  it("shows LM-only controls to the Loremaster", () => {
    const html = render("loremaster");
    expect(html).toContain("ABCD1234");
    expect(html).toContain("Eye Awareness");
    expect(html).toContain("Folco");
    expect(html).toContain("Great success");
    expect(html).toContain("Go quietly, Make haste");
    expect(html).toContain("Fellowship rating: 3");
    expect(html).toContain("Gandalf the Grey");
    expect(html).toContain("The Road Goes Ever On");
    expect(html).toContain("Run Fellowship Phase");
    expect(html).toContain("Company actions");
    expect(html).toContain("Eye of Mordor");
  });

  it("hides the join code and Eye Awareness from players", () => {
    const html = render("player");
    expect(html).not.toContain("ABCD1234");
    expect(html).not.toContain("Eye Awareness");
    expect(html).toContain("Autumn 2965");
    expect(html).toContain("Gandalf the Grey");
    expect(html).not.toContain("Run Fellowship Phase");
    expect(html).not.toContain("Company actions");
    expect(html).not.toContain("Eye of Mordor");
  });
});

describe.each(["en", "es"] as const)("CombatTracker (%s)", (locale) => {
  const messages = { en, es }[locale];
  const troll = content.adversaries.find((a) => a.id === "stone-troll-chief")!;
  const wight = content.adversaries.find((a) => a.id === "barrow-wight")!;
  const encounter = encounterSchema.parse({
    name: "Trollshaws",
    round: 2,
    modifier: -1,
    foes: [
      { ...newFoe(troll, "trol"), engaged: ["h1"], protection: [{ injury: 16, toughness: true }] },
      { ...newFoe(wight, "wigh"), wounds: 1, snakeLike: true },
      { ...newFoe(wight, "wig2"), out: true },
    ],
  });
  const render = (isLm: boolean) => {
    const errors: string[] = [];
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC" onError={(e) => errors.push(e.message)}>
        <CombatTracker campaignId="c1" isLm={isLm} encounter={encounter} onEncounter={() => {}} party={[{ id: "h1", name: "Folco", character: hero }]} content={content} />
      </NextIntlClientProvider>,
    );
    expect(errors).toEqual([]);
    return html;
  };

  it("gives the Loremaster stats, attacks and fell abilities", () => {
    const html = render(true);
    expect(html).toContain("Stone-troll Chief");
    expect(html).toContain("70/70");
    expect(html).toContain(locale === "en" ? "Calculated" : "Calculado");
    expect(html).toContain(locale === "en" ? "Assisted" : "Asistido");
  });

  it("shows players the foes without their numbers", () => {
    const html = render(false);
    expect(html).toContain("Barrow-wight");
    expect(html).not.toContain("70/70");
  });

  it("offers the Loremaster a start button when there is no fight", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
        <CombatTracker campaignId="c1" isLm encounter={null} onEncounter={() => {}} party={[]} content={content} />
      </NextIntlClientProvider>,
    );
    expect(html).toContain(locale === "en" ? "Start combat" : "Iniciar combate");
  });
});

describe.each(["en", "es"] as const)("activities (%s)", (locale) => {
  const messages = { en, es }[locale];
  const guide = { ...hero, journeyRole: "guide" as const };
  const scout = { ...hero, journeyRole: "scout" as const };
  const live: Partial<ActivityData> = {
    journey: journeySchema.parse({
      from: "Bree",
      to: "Rivendell",
      hexes: 12,
      position: 4,
      phase: "event",
      fatigue: { h1: 2 },
      event: { role: "scout", kind: "mishap", face: 5, terrain: "hard", result: { passed: false, icons: 0, by: "h1" } },
      log: [{ position: 4, kind: "shortCut", passed: true, by: "h1" }],
    }),
    council: councilSchema.parse({ goal: "Ask Elrond", resistance: 6, introduction: { passed: true, icons: 1 }, timeLimit: 7, attempts: 2, successes: 3 }),
    endeavour: endeavourSchema.parse({ goal: "Ford", resistance: 3, timeLimit: 4, risk: "hazardous" }),
  };
  const wrap = (node: ReactNode) => {
    const errors: string[] = [];
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC" onError={(e) => errors.push(e.message)}>
        {node}
      </NextIntlClientProvider>,
    );
    expect(errors).toEqual([]);
    return html;
  };
  const party = [{ id: "h1", name: "Folco", character: scout, armourType: null }];

  it("gives the Loremaster start forms when nothing is running", () => {
    const html = wrap(<ActivitiesPanel campaignId="c1" isLm activities={{}} onChange={() => {}} party={party} season="spring" />);
    expect(html).toContain(locale === "en" ? "Journey" : "Viaje");
    expect(html).toContain(locale === "en" ? "Reasonable request (3)" : "Petición razonable (3)");
    expect(html).toContain(locale === "en" ? "Plenty of time" : "Mucho tiempo");
  });

  it("shows players nothing until something starts", () => {
    expect(wrap(<ActivitiesPanel campaignId="c1" isLm={false} activities={{}} onChange={() => {}} party={party} season="spring" />)).toBe("");
  });

  it("runs a journey event, council and endeavour for the Loremaster", () => {
    const html = wrap(<ActivitiesPanel campaignId="c1" isLm activities={live} onChange={() => {}} party={party} season="spring" />);
    expect(html).toContain("Bree");
    expect(html).toContain(locale === "en" ? "Mishap" : "Contratiempo");
    expect(html).toContain("Folco +3");
    expect(html).toContain(locale === "en" ? "Apply consequences" : "Aplicar consecuencias");
    expect(html).toContain("3/6");
    expect(html).toContain("Ask Elrond");
  });

  it("lets the Guide make the Marching roll and the targeted role face the event", () => {
    const march = { campaignId: "c1", data: { journey: journeySchema.parse({ hexes: 6 }) } };
    expect(wrap(<ActivityPanel character={guide} activities={march} openRoll={() => {}} />)).toContain(locale === "en" ? "Marching roll (TRAVEL)" : "Tirada de marcha (VIAJAR)");
    expect(wrap(<ActivityPanel character={scout} activities={march} openRoll={() => {}} />)).not.toContain("<button");
    const pendingEvent = { campaignId: "c1", data: { ...live, journey: { ...live.journey!, event: { ...live.journey!.event!, result: null } } } };
    expect(wrap(<ActivityPanel character={scout} activities={pendingEvent} openRoll={() => {}} />)).toContain(locale === "en" ? "Face the event" : "Afrontar el evento");
    expect(wrap(<ActivityPanel character={guide} activities={pendingEvent} openRoll={() => {}} />)).toContain(locale === "en" ? "Interaction roll" : "Tirada de interacción");
  });

  it("allows a role-free solo hero to march and each Hobbit to make their event TRAVEL roll", () => {
    const lone = { ...hero, journeyRole: "" as const };
    const solo = { campaignId: "c1", data: { journey: journeySchema.parse({ mode: "strider", hexes: 6, travellers: ["h1"] }) } };
    expect(wrap(<ActivityPanel characterId="h1" character={lone} activities={solo} openRoll={() => {}} />)).toContain(locale === "en" ? "Marching roll (TRAVEL)" : "Tirada de marcha (VIAJAR)");
    const walk = { campaignId: "c1", data: { journey: journeySchema.parse({ mode: "hobbit", hexes: 2, miles: 30, travellers: ["h1", "h2"], phase: "event",
      event: { role: "scout", kind: "hobbitQuiet", face: 5, rolls: { h2: { passed: true, icons: 0, by: "h2" } } } }) } };
    expect(wrap(<ActivityPanel characterId="h1" character={lone} activities={walk} openRoll={() => {}} />)).toContain(locale === "en" ? "Face the event (Travel)" : "Afrontar el evento (Viajar)");
  });
});
