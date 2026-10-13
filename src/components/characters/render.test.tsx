import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import { getCoreContent } from "@/content";
import { createCharacter } from "@/rules/character";
import { CharacterSheet } from "./character-sheet";
import { CreationWizard } from "./creation-wizard";

const content = getCoreContent();
const hero = createCharacter(content, {
  name: "Frerin",
  cultureId: "dwarves",
  attributeSet: 0,
  cultureFavouredSkill: "craft",
  cultureProficiency: "axes",
  extraProficiency: "bows",
  distinctiveFeatures: ["proud", "stern"],
  callingId: "champion",
  callingFavouredSkills: ["athletics", "awe"],
  enemyLore: "orcs",
  skillRaises: {},
  proficiencyRaises: {},
  weapons: ["mattock", "bow"],
  armour: "coat-of-mail",
  helm: true,
  shield: null,
  usefulItems: [{ name: "Rope", skill: "athletics" }],
  virtue: { id: "hardiness" },
  reward: { id: "fell", target: "mattock" },
});

describe.each([
  ["en", en],
  ["es", es],
] as const)("render smoke test (%s)", (locale, messages) => {
  const wrap = (node: React.ReactNode) =>
    renderToStaticMarkup(
      <NextIntlClientProvider locale={locale} messages={messages}>
        {node}
      </NextIntlClientProvider>,
    );

  it("renders the character sheet", () => {
    const html = wrap(<CharacterSheet id="00000000-0000-0000-0000-000000000000" initial={hero} content={content} />);
    expect(html).toContain("Frerin");
    expect(html).toContain(locale === "es" ? "Hachas" : "Axes");
  });

  it("renders the first wizard step", () => {
    const html = wrap(<CreationWizard content={content} />);
    expect(html).toContain(locale === "es" ? "Bárdidos" : "Bardings");
  });
});
