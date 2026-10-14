import type { CoreContent } from "@/content/schemas";
import { deriveStats, type Character } from "./character";
import type { HeirContext } from "./creation";
import { famousByRef, famousRef, type MagicalItem } from "./treasure";

// Core Rulebook p. 56-57: Raising and creating an heir.

/**
 * Items that can be passed on as Heirlooms: war gear upgraded with Rewards,
 * Marvellous Artefacts / Wondrous Items, and Famous Weapons or Armour.
 * Ids: an ordinary weapon id, "armour" | "helm" | "shield", or `famous:<uid>` / `item:<uid>`.
 */
export function heirloomOptions(c: Character): string[] {
  const targets = new Set(c.rewards.map((r) => r.target));
  const out: string[] = [];
  for (const w of c.gear.weapons) if (targets.has(w)) out.push(w);
  if (c.gear.armour && targets.has("armour")) out.push("armour");
  if (c.gear.helm && targets.has("helm")) out.push("helm");
  if (c.gear.shield && targets.has("shield")) out.push("shield");
  for (const i of c.magicalItems) out.push(i.kind === "famous" ? famousRef(i.uid) : `item:${i.uid}`);
  return out;
}

export function heirContext(content: CoreContent, parent: Character): HeirContext {
  return {
    reserve: parent.heir.reserve,
    standard: deriveStats(content, parent).standardOfLiving,
    favouredSkills: parent.favouredSkills,
    heirlooms: heirloomOptions(parent),
  };
}

/** Hand the chosen Heirlooms to a freshly created heir. Famous gear restarts with only its first quality awake. */
export function applyHeirlooms(heir: Character, parent: Character, ids: string[]): Character {
  const next = structuredClone(heir);
  const addRewards = (target: string) => {
    for (const r of parent.rewards.filter((x) => x.target === target)) {
      if (!next.rewards.some((x) => x.id === r.id && x.target === target)) next.rewards.push({ ...r });
    }
  };
  for (const id of ids) {
    if (id === "armour") {
      next.gear.armour = parent.gear.armour;
      addRewards("armour");
    } else if (id === "helm") {
      next.gear.helm = true;
      addRewards("helm");
    } else if (id === "shield") {
      next.gear.shield = parent.gear.shield;
      addRewards("shield");
    } else if (id.startsWith("item:") || famousByRef(parent, id)) {
      const uid = id.startsWith("item:") ? id.slice(5) : id.slice("famous:".length);
      const item = parent.magicalItems.find((i) => i.uid === uid);
      if (!item) continue;
      const copy: MagicalItem = structuredClone(item);
      if (copy.kind === "famous") {
        copy.qualities = copy.qualities.map((q, i) => ({ ...q, active: i === 0 }));
        // Don't double up a slot the heir already filled with ordinary gear.
        const taken = (copy.slot === "armour" && next.gear.armour) || (copy.slot === "helm" && next.gear.helm) || (copy.slot === "shield" && next.gear.shield);
        copy.equipped = !taken;
        copy.carried = true;
      }
      next.magicalItems.push(copy);
    } else {
      if (!next.gear.weapons.includes(id)) next.gear.weapons.push(id);
      addRewards(id);
    }
  }
  return next;
}
