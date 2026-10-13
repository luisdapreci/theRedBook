import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import en from "../../../messages/en.json";
import { getCoreContent } from "@/content";
import { createCharacter } from "@/rules/character";
import { CampaignHub } from "./campaign-hub";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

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

describe("CampaignHub", () => {
  const render = (role: "loremaster" | "player") =>
    renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en}>
        <CampaignHub
          campaign={{ id: "c1", name: "Tales", joinCode: "ABCD1234", isOwner: role === "loremaster", state: { fellowship: 2, fellowshipMax: 4, eyeAwareness: 3, year: 2965, season: "autumn" } }}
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
  });

  it("hides the join code and Eye Awareness from players", () => {
    const html = render("player");
    expect(html).not.toContain("ABCD1234");
    expect(html).not.toContain("Eye Awareness");
    expect(html).toContain("Autumn 2965");
  });
});
