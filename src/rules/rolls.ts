import type { CoreContent } from "@/content/schemas";
import { COMBAT_PROFICIENCIES, skillAttribute, type SkillId } from "./constants";
import { deriveStats, type Character, type Derived } from "./character";
import { EYE, GANDALF, type RollOptions, type RollResult } from "./dice";

export type ShadowSource = "dread" | "greed" | "sorcery" | "misdeed";

export type RollRequest =
  | { kind: "skill"; skill: SkillId }
  | { kind: "valour" }
  | { kind: "wisdom" }
  | { kind: "shadow"; source: ShadowSource; spirit?: boolean }
  | { kind: "protection"; injury: number }
  | { kind: "attack"; weaponId: string; parry: number; twoHanded?: boolean; targetMight?: number };

export type RollChoices = {
  spendHope?: boolean;
  /** Invoking a Distinctive Feature (p. 67). */
  inspired?: boolean;
  supported?: boolean;
  /** Index into character.usefulItems. */
  usefulItem?: number;
  magical?: boolean;
  desperateCourage?: boolean;
  bonusDice?: number;
  penaltyDice?: number;
  favoured?: boolean;
  illFavoured?: boolean;
  tn?: number;
};

export type Note = { code: string; params?: Record<string, string | number> };

export type BuiltRoll = {
  options: RollOptions;
  notes: Note[];
  /** Why a Magical success is available for this roll, if it is. */
  magicalSource?: string;
  usefulItems: number[];
  hopeCost: number;
  shadowCost: number;
};

const has = (c: Character, virtueId: string) => c.virtues.some((v) => v.id === virtueId);

function base(content: CoreContent, c: Character, d: Derived, req: RollRequest, notes: Note[]): RollOptions {
  const culture = content.cultures.find((x) => x.id === c.cultureId);
  const blessing = culture?.blessing.id;
  const favour = (code: string) => notes.push({ code: `favoured.${code}` });

  switch (req.kind) {
    case "skill": {
      const favoured = c.favouredSkills.includes(req.skill);
      if (favoured) favour("skill");
      return { rating: c.skills[req.skill], tn: d.tn[skillAttribute(req.skill)], favoured };
    }
    case "valour": {
      const favoured = blessing === "stout-hearted";
      if (favoured) favour("stoutHearted");
      return { rating: c.valour, tn: d.tn.heart, favoured };
    }
    case "wisdom": {
      const favoured = blessing === "hobbit-sense";
      if (favoured) favour("hobbitSense");
      return { rating: c.wisdom, tn: d.tn.wits, favoured };
    }
    case "shadow": {
      // p. 137-139: Dread is resisted with VALOUR, Greed, Sorcery and contrite Misdeeds with WISDOM.
      const valour = req.source === "dread";
      const o: RollOptions = valour ? { rating: c.valour, tn: d.tn.heart } : { rating: c.wisdom, tn: d.tn.wits };
      let bonus = 0;
      const favourWith = (code: string) => {
        o.favoured = true;
        favour(code);
      };
      const addDie = (code: string) => {
        bonus += 1;
        notes.push({ code: `bonus.${code}` });
      };
      if (valour && blessing === "stout-hearted") favourWith("stoutHearted");
      if (!valour && blessing === "hobbit-sense") favourWith("hobbitSense");
      if (req.source === "greed" && blessing === "hobbit-sense") addDie("hobbitSenseGreed");
      if (req.source === "dread" && has(c, "against-the-unseen")) {
        favourWith("againstTheUnseen");
        if (req.spirit) addDie("againstTheUnseenSpirit");
      }
      if (req.source === "dread" && has(c, "strength-of-will")) addDie("strengthOfWill");
      if (req.source === "sorcery" && has(c, "untameable-spirit")) addDie("untameableSpirit");
      o.bonusDice = bonus;
      return o;
    }
    case "protection": {
      const o: RollOptions = { rating: d.protection, tn: req.injury };
      if (has(c, "stone-hard") && !d.miserable) {
        o.favoured = true;
        favour("stoneHard");
      }
      const closeFitting = c.rewards.filter((r) => r.id === "close-fitting" && ((r.target === "armour" && c.gear.armour) || (r.target === "helm" && c.gear.helm))).length;
      if (closeFitting) {
        o.modifier = 2 * closeFitting;
        notes.push({ code: "modifier.closeFitting", params: { value: o.modifier } });
      }
      return o;
    }
    case "attack": {
      const weapon = content.weapons.find((w) => w.id === req.weaponId);
      const o: RollOptions = { rating: 0, tn: d.tn.strength + req.parry };
      notes.push({ code: "attackTn", params: { strength: d.tn.strength, parry: req.parry } });
      if (!weapon) return o;
      if (weapon.proficiency === "brawling") {
        // p. 67: Brawling uses the highest Combat Proficiency and loses (1d).
        o.rating = Math.max(...COMBAT_PROFICIENCIES.map((p) => c.proficiencies[p]));
        o.penaltyDice = 1;
        notes.push({ code: "penalty.brawling" });
      } else {
        o.rating = c.proficiencies[weapon.proficiency];
      }
      if ((has(c, "dragon-slayer") && (req.targetMight ?? 1) >= 2) || (has(c, "sure-at-the-mark") && weapon.ranged)) {
        o.favoured = true;
        favour(has(c, "dragon-slayer") && (req.targetMight ?? 1) >= 2 ? "dragonSlayer" : "sureAtTheMark");
      }
      return o;
    }
  }
}

export function buildRoll(content: CoreContent, c: Character, req: RollRequest, choices: RollChoices = {}): BuiltRoll {
  const d = deriveStats(content, c);
  const notes: Note[] = [];
  const o = base(content, c, d, req, notes);
  let bonus = o.bonusDice ?? 0;
  let penalty = o.penaltyDice ?? 0;

  o.weary = d.weary;
  o.miserable = d.miserable;
  if (d.weary) notes.push({ code: "condition.weary" });
  if (d.miserable) notes.push({ code: "condition.miserable" });
  if (d.illFavoured) {
    o.illFavoured = true;
    notes.push({ code: "illFavoured.shadow" });
  }

  let inspired = Boolean(choices.inspired);
  if (inspired) notes.push({ code: "inspired.feature" });
  if (has(c, "brave-at-a-pinch") && (d.miserable || d.weary || c.state.wounded)) {
    inspired = true;
    notes.push({ code: "inspired.braveAtAPinch" });
  }

  const usefulItems = req.kind === "skill" ? c.usefulItems.flatMap((u, i) => (u.skill === req.skill ? [i] : [])) : [];
  if (choices.usefulItem !== undefined && usefulItems.includes(choices.usefulItem)) {
    bonus += 1;
    notes.push({ code: "bonus.usefulItem", params: { name: c.usefulItems[choices.usefulItem].name } });
  }

  let magicalSource: string | undefined;
  if (req.kind === "skill") {
    const blessing = content.cultures.find((x) => x.id === c.cultureId)?.blessing.id;
    if (blessing === "elven-skill" && !d.miserable) magicalSource = "elvenSkill";
    else if (c.virtues.some((v) => v.id === "broken-spells" && v.skills?.includes(req.skill))) magicalSource = "brokenSpells";
    else if (has(c, "ways-of-the-wild") && ["explore", "hunting", "travel"].includes(req.skill)) magicalSource = "waysOfTheWild";
  }
  const magical = Boolean(choices.magical && magicalSource);
  if (magical) notes.push({ code: `magical.${magicalSource}` });

  let hopeCost = magical ? 1 : 0;
  let shadowCost = 0;
  const spendHope = Boolean(choices.spendHope);
  if (spendHope) {
    hopeCost += 1;
    if (choices.desperateCourage && has(c, "desperate-courage")) {
      inspired = true;
      shadowCost += 1;
      notes.push({ code: "inspired.desperateCourage" });
    }
    notes.push({ code: inspired ? "bonus.hopeInspired" : "bonus.hope" });
  }
  if (choices.supported) notes.push({ code: "bonus.supported" });
  if (choices.bonusDice) {
    bonus += choices.bonusDice;
    notes.push({ code: "bonus.manual", params: { dice: choices.bonusDice } });
  }
  if (choices.penaltyDice) {
    penalty += choices.penaltyDice;
    notes.push({ code: "penalty.manual", params: { dice: choices.penaltyDice } });
  }
  if (choices.favoured) {
    o.favoured = true;
    notes.push({ code: "favoured.manual" });
  }
  if (choices.illFavoured) {
    o.illFavoured = true;
    notes.push({ code: "illFavoured.manual" });
  }
  if (choices.tn !== undefined) {
    o.tn = choices.tn;
    notes.push({ code: "tnOverride", params: { tn: choices.tn } });
  }

  return {
    options: { ...o, bonusDice: bonus, penaltyDice: penalty, spendHope, inspired, supported: choices.supported, magical },
    notes,
    magicalSource,
    usefulItems,
    hopeCost,
    shadowCost,
  };
}

export type AttackOutcome = {
  hit: boolean;
  damage: number;
  injury: number | null;
  piercingBlow: boolean;
  /** Feat value needed for a Piercing Blow (10, or 9 with Keen). */
  piercingAt: number;
  /** Feat-die bonus per Success icon spent on Pierce (p. 99). */
  pierceStep: number;
  /** Extra Endurance loss per Success icon spent on Heavy Blow. */
  heavyBlow: number;
  /** Parry bonus per icon spent on Fend Off. */
  fendOff: number;
};

// p. 98-99 and Rewards p. 79.
export function analyzeAttack(content: CoreContent, c: Character, weaponId: string, twoHanded: boolean, r: RollResult): AttackOutcome {
  const weapon = content.weapons.find((w) => w.id === weaponId);
  const rewards = c.rewards.filter((x) => x.target === weaponId).map((x) => x.id);
  const dour = has(c, "dour-handed") ? 1 : 0;
  const keen = rewards.includes("keen");
  const piercingAt = keen ? 9 : 10;
  const baseInjury = weapon ? (twoHanded && weapon.injury2h ? weapon.injury2h : weapon.injury) : null;
  const injury = baseInjury === null ? null : baseInjury + (rewards.includes("fell") ? 2 : 0);
  const damage = (weapon?.damage ?? 1) + (rewards.includes("grievous") ? 1 : 0);
  const proficiency = weapon?.proficiency;
  const pierceStep = (proficiency === "swords" ? 1 : proficiency === "bows" ? 2 : proficiency === "spears" ? 3 : 0) + (proficiency && proficiency !== "axes" && proficiency !== "brawling" ? dour : 0);
  const isTwoHanded = weapon?.grip === "two-handed" || (weapon?.grip === "versatile" && twoHanded);
  const hit = Boolean(r.passed);
  const piercingBlow =
    hit && !weapon?.noPiercingBlow && r.featKept !== EYE && (r.featKept === GANDALF || r.featValue >= piercingAt);
  return {
    hit,
    damage,
    injury,
    piercingBlow,
    piercingAt,
    pierceStep,
    heavyBlow: c.attributes.strength + (isTwoHanded ? 1 : 0) + dour,
    fendOff: proficiency === "spears" ? 3 : proficiency === "swords" ? 2 : weapon?.ranged ? 0 : 1,
  };
}

/** p. 137: a passed Shadow Test cancels 1 point, plus 1 per Success icon. */
export function shadowReduction(r: RollResult): number {
  return r.passed ? 1 + r.icons : 0;
}

export type WoundSeverity = { kind: "moderate" } | { kind: "severe"; days: number } | { kind: "grievous" };

/** p. 101 Wound Severity table (hero Feat die). */
export function woundSeverity(featKept: number): WoundSeverity {
  if (featKept === GANDALF) return { kind: "moderate" };
  if (featKept === EYE) return { kind: "grievous" };
  return { kind: "severe", days: featKept };
}

/** p. 101 First Aid: a successful HEALING roll removes 1 day, plus 1 per icon (minimum 1 day left). */
export function firstAidDays(r: RollResult): number {
  return r.passed ? 1 + r.icons : 0;
}
