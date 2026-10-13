import { describe, expect, it } from "vitest";
import { getCoreContent } from "./index";
import { SKILLS } from "@/rules/constants";

const content = getCoreContent();

describe("core content", () => {
  it("parses against the schemas", () => {
    expect(content.cultures).toHaveLength(6);
    expect(content.callings).toHaveLength(6);
    expect(content.distinctiveFeatures).toHaveLength(25);
  });

  it("has unique ids per collection", () => {
    for (const list of Object.values(content)) {
      if (!Array.isArray(list)) continue;
      const ids = list.map((x: { id: string }) => x.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("references existing features, skills and gear", () => {
    const features = new Set(content.distinctiveFeatures.map((f) => f.id));
    const weapons = new Set(content.weapons.map((w) => w.id));
    const shields = new Set(content.shields.map((s) => s.id));
    for (const c of content.cultures) {
      for (const f of c.distinctiveFeatures) expect(features, `${c.id}:${f}`).toContain(f);
      for (const w of [...c.weaponsForbidden, ...(c.weaponsAllowed ?? [])]) expect(weapons, `${c.id}:${w}`).toContain(w);
      for (const s of c.shieldsForbidden) expect(shields, `${c.id}:${s}`).toContain(s);
      expect(Object.keys(c.skills).sort()).toEqual([...SKILLS].sort());
      for (const set of c.attributeSets) expect(set.strength + set.heart + set.wits).toBe(14);
    }
  });
});
