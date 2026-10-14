import { z } from "zod";
import type { CoreContent } from "@/content/schemas";
import { ATTRIBUTES, COMBAT_PROFICIENCIES, MAX_PROFICIENCY, MAX_SKILL, SKILLS, skillAttribute, type CombatProficiency, type SkillId } from "./constants";
import { rewardChoiceSchema, virtueChoiceSchema } from "./creation";
import type { Character } from "./character";
import { awaken, type FamousItem } from "./treasure";

// Core Rulebook p. 119: cost of reaching each new level/rank (index = new level).
export const EXPERIENCE_COST = [0, 4, 8, 12, 20, 26, 30] as const;
export const MAX_RANK = 6;
export const SESSION_POINTS = 3;

const skillId = z.enum(SKILLS as [SkillId, ...SkillId[]]);

/** Purchases made during one Fellowship Phase. */
export const advancementSchema = z.object({
  phaseId: z.string().min(1).max(60).optional(),
  skills: z.array(skillId).max(SKILLS.length),
  proficiencies: z.array(z.enum(COMBAT_PROFICIENCIES)).max(COMBAT_PROFICIENCIES.length),
  rank: z
    .discriminatedUnion("kind", [
      z.object({ kind: z.literal("valour"), reward: rewardChoiceSchema }),
      /** p. 164: instead of a Reward, awaken the next quality of a Famous Weapon or Armour. */
      z.object({ kind: z.literal("valourQuality"), uid: z.string() }),
      z.object({ kind: z.literal("wisdom"), virtue: virtueChoiceSchema }),
    ])
    .optional(),
});

export type Advancement = z.infer<typeof advancementSchema>;
export type AdvancementIssue = { field: string; code: string; params?: Record<string, string | number> };

const rankRating = (c: Character, kind: NonNullable<Advancement["rank"]>["kind"]) => (kind === "wisdom" ? c.wisdom : c.valour);

export function advancementCost(c: Character, a: Advancement) {
  const skillCost = a.skills.reduce((n, s) => n + (EXPERIENCE_COST[c.skills[s] + 1] ?? Infinity), 0);
  let adventureCost = a.proficiencies.reduce((n, p) => n + (EXPERIENCE_COST[c.proficiencies[p] + 1] ?? Infinity), 0);
  if (a.rank) adventureCost += EXPERIENCE_COST[rankRating(c, a.rank.kind) + 1] ?? Infinity;
  return { skillCost, adventureCost };
}

/** Famous items with a dormant quality that a new VALOUR rank could awaken. */
export const dormantFamous = (c: Character) =>
  c.magicalItems.filter((i): i is FamousItem => i.kind === "famous" && i.qualities.some((q) => !q.active));

/** Virtues a hero may take on reaching WISDOM `newWisdom` (p. 80-81); errata: each Virtue only once. */
export function availableVirtues(content: CoreContent, c: Character, newWisdom: number) {
  // High Elves also choose among the Virtues of the Elves of Lindon (Rivendell p. 12).
  const culture = content.cultures.find((x) => x.id === c.cultureId);
  const cultures = [c.cultureId, ...(culture?.virtuesFrom ?? [])];
  return content.virtues.filter(
    (v) =>
      !c.virtues.some((owned) => owned.id === v.id) &&
      !culture?.virtuesExcluded.includes(v.id) &&
      (v.culture === null || (cultures.includes(v.culture) && newWisdom >= 2)),
  );
}

export function validateVirtueChoice(content: CoreContent, choice: { id: string; skills?: SkillId[]; attribute?: string }, c?: Character): string | null {
  const virtue = content.virtues.find((v) => v.id === choice.id);
  if (!virtue) return "unknown";
  if (virtue.choice === "twoSkills" && new Set(choice.skills ?? []).size !== 2) return "masteryNeedsTwoSkills";
  if (virtue.choice === "attribute" && !choice.attribute) return "prowessNeedsAttribute";
  if (virtue.choice === "skillPerAttribute") {
    const picked = choice.skills ?? [];
    const ok = picked.length === 3 && ATTRIBUTES.every((a) => picked.some((s) => skillAttribute(s) === a));
    if (!ok) return "brokenSpellsNeedsSkills";
  }
  // Errata (p. 83): three Skills with at least one rank each.
  if (virtue.choice === "threeSkills") {
    const picked = choice.skills ?? [];
    if (new Set(picked).size !== 3 || (c && picked.some((s) => c.skills[s] < 1))) return "brokenSpellsNeedsSkills";
  }
  if (virtue.choice === "strengthSkills") {
    const picked = choice.skills ?? [];
    if (new Set(picked).size !== 3 || picked.some((s) => skillAttribute(s) !== "strength")) return "strengthSkillsNeeded";
  }
  return null;
}

export function validateAdvancement(content: CoreContent, c: Character, a: Advancement): AdvancementIssue[] {
  const issues: AdvancementIssue[] = [];
  if (!c.fellowship?.open || c.retired || c.succumbed) issues.push({ field: "phase", code: "phaseRequired" });
  if (a.phaseId && a.phaseId !== c.fellowship?.id) issues.push({ field: "phase", code: "phaseRequired" });
  if (a.skills.some((skill) => c.fellowship?.skills.includes(skill))) issues.push({ field: "skills", code: "oneRankEach" });
  if (a.proficiencies.some((proficiency) => c.fellowship?.proficiencies.includes(proficiency))) issues.push({ field: "proficiencies", code: "oneRankEach" });
  if (a.rank && c.fellowship?.rank) issues.push({ field: "rank", code: "oneRankEach" });
  // p. 119: at most one rank per Skill and per Combat Proficiency each Fellowship Phase.
  if (new Set(a.skills).size !== a.skills.length) issues.push({ field: "skills", code: "oneRankEach" });
  if (new Set(a.proficiencies).size !== a.proficiencies.length) issues.push({ field: "proficiencies", code: "oneRankEach" });
  for (const s of a.skills) if (c.skills[s] >= MAX_SKILL) issues.push({ field: "skills", code: "atMaximum", params: { id: s } });
  for (const p of a.proficiencies) if (c.proficiencies[p] >= MAX_PROFICIENCY) issues.push({ field: "proficiencies", code: "atMaximum", params: { id: p } });

  const rank = a.rank;
  if (rank) {
    const current = rankRating(c, rank.kind);
    if (current >= MAX_RANK) issues.push({ field: "rank", code: "atMaximum", params: { id: rank.kind === "wisdom" ? "wisdom" : "valour" } });
    if (rank.kind === "valourQuality") {
      if (!dormantFamous(c).some((i) => i.uid === rank.uid)) issues.push({ field: "rank", code: "nothingDormant" });
    } else if (rank.kind === "wisdom") {
      const allowed = availableVirtues(content, c, c.wisdom + 1).some((v) => v.id === rank.virtue.id);
      const problem = allowed ? validateVirtueChoice(content, rank.virtue, c) : "virtueNotAvailable";
      if (problem) issues.push({ field: "rank", code: problem });
    } else {
      const reward = content.rewards.find((r) => r.id === rank.reward.id);
      const target = rank.reward.target;
      const kind = target === "armour" || target === "helm" || target === "shield" ? target : "weapon";
      const present =
        (kind === "armour" && c.gear.armour) || (kind === "helm" && c.gear.helm) || (kind === "shield" && c.gear.shield) || (kind === "weapon" && c.gear.weapons.includes(target));
      if (!reward || !reward.appliesTo.includes(kind) || !present) issues.push({ field: "rank", code: "invalidTarget" });
      // p. 79: each Reward can be applied only once to the same piece of gear.
      else if (c.rewards.some((r) => r.id === reward.id && r.target === target)) issues.push({ field: "rank", code: "rewardAlreadyApplied" });
    }
  }

  const { skillCost, adventureCost } = advancementCost(c, a);
  if (skillCost > c.skillPoints) issues.push({ field: "skillPoints", code: "notEnoughPoints", params: { cost: skillCost, have: c.skillPoints } });
  if (adventureCost > c.adventurePoints) {
    issues.push({ field: "adventurePoints", code: "notEnoughPoints", params: { cost: adventureCost, have: c.adventurePoints } });
  }
  return issues;
}

export function applyAdvancement(c: Character, a: Advancement): Character {
  const { skillCost, adventureCost } = advancementCost(c, a);
  const next: Character = structuredClone(c);
  if (next.fellowship) {
    next.fellowship.skills.push(...a.skills);
    next.fellowship.proficiencies.push(...a.proficiencies);
    next.fellowship.rank ||= Boolean(a.rank);
  }
  for (const s of a.skills) next.skills[s] += 1;
  for (const p of a.proficiencies as CombatProficiency[]) next.proficiencies[p] += 1;
  next.skillPoints -= skillCost;
  next.adventurePoints -= adventureCost;
  if (a.rank?.kind === "valour") {
    next.valour += 1;
    next.rewards.push(a.rank.reward);
  } else if (a.rank?.kind === "valourQuality") {
    next.valour += 1;
    const uid = a.rank.uid;
    const item = next.magicalItems.find((i): i is FamousItem => i.kind === "famous" && i.uid === uid);
    if (item) awaken(item, 1);
  } else if (a.rank?.kind === "wisdom") {
    next.wisdom += 1;
    next.virtues.push(a.rank.virtue);
    if (a.rank.virtue.id === "mastery") {
      next.favouredSkills = [...new Set([...next.favouredSkills, ...(a.rank.virtue.skills ?? [])])];
    }
  }
  return next;
}
