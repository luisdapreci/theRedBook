import { z } from "zod";
import type { CoreContent } from "@/content/schemas";
import type { CampaignState } from "@/lib/campaign";
import { deriveStats, resolveShield, resolveWeapon, weaponRefs, type Character } from "./character";
import { analyzeFoeAttack, applyEncounterAction, engagedBy, flameOf, foeAttackRoll, foeProtectionRoll, foeSchema, hasAbility, heroHasRuneShield, injuryOperation, rallied, rollWoundSeverity, type Encounter } from "./combat";
import { pendingTestSchema } from "./combat-state";
import { rollTest, type RollOptions } from "./dice";
import { applyOperation, type Operation } from "./operations";
import { analyzeAttack, buildRoll, pierceIconCost, type RollChoices } from "./rolls";

const flag = z.boolean().optional();
const modifier = z.number().int().min(-40).max(40).optional();
export const rollOptionsSchema = z.object({
  rating: z.number().int().min(0).max(40), tn: modifier, side: z.enum(["hero", "shadow"]).optional(),
  favoured: flag, illFavoured: flag, spendHope: flag, inspired: flag, supported: flag,
  bonusDice: modifier, penaltyDice: modifier, weary: flag, miserable: flag, magical: flag, eldar: flag,
  forceFeat: z.number().int().min(1).max(12).optional(), oneIsEleven: flag, modifier,
});
export const diceEvidenceSchema = z.object({
  options: rollOptionsSchema,
  featDice: z.array(z.number().int().min(1).max(12)).max(2),
  successDice: z.array(z.number().int().min(1).max(6)).max(40),
});
export const rollChoicesSchema = z.object({
  spendHope: flag, inspired: flag, supported: flag, supportedByFocus: flag, journeying: flag,
  darkened: flag, council: flag, situation: modifier, attitude: modifier, terrain: modifier,
  usefulItem: z.number().int().min(0).max(11).optional(), magical: flag, desperateCourage: flag,
  bonusDice: modifier, penaltyDice: modifier, inBreeLand: flag, songLifted: flag, barukKhazad: flag,
  inspiredBy: z.enum(["elbereth-gilthoniel", "the-language-of-birds"]).optional(), royalty: flag,
  inDark: flag, inForest: flag, atNight: flag, mirrorRune: flag, voiceOfWisdom: flag,
  favoured: flag, patron: z.string().max(100).optional(), illFavoured: flag, tn: modifier,
});
export const specialDamageSchema = z.object({
  heavy: z.number().int().min(0).max(20).default(0),
  pierce: z.boolean().default(false),
  fend: z.number().int().min(0).max(20).default(0),
  thrust: z.array(z.string()).max(20).default([]),
});
export const heroAttackSchema = z.object({
  characterId: z.uuid(), instanceId: z.uuid(), round: z.number().int().min(0),
  targetUid: z.string(), weaponId: z.string(), twoHanded: flag, bane: flag,
  choices: rollChoicesSchema, dice: diceEvidenceSchema, special: specialDamageSchema,
  rerolls: z.array(z.enum(["patron", "foresight", "mirror"])).max(10).default([]),
  label: z.string().min(1).max(120),
});
export type HeroAttack = z.infer<typeof heroAttackSchema>;
export type SpecialDamage = z.infer<typeof specialDamageSchema>;

export const heroProtectionSchema = z.object({
  characterId: z.uuid(), instanceId: z.uuid(), round: z.number().int().min(0), index: z.number().int().min(0).max(11),
  pending: z.array(pendingTestSchema).max(12), choices: rollChoicesSchema, dice: diceEvidenceSchema,
  rerolls: z.array(z.enum(["patron", "foresight", "mirror"])).max(10).default([]), label: z.string().min(1).max(120),
});
export type HeroProtection = z.infer<typeof heroProtectionSchema>;

function payCombatRoll(content: CoreContent, hero: Character, state: CampaignState, built: ReturnType<typeof buildRoll>, action: Pick<HeroAttack, "choices" | "rerolls">) {
  let fellowship = 0;
  if (action.choices.patron) {
    if (!content.patrons.some((patron) => state.patrons.includes(patron.id) && patron.advantage === "favouredCombat")) return { error: "invalid" };
    fellowship += 1;
  }
  if (action.choices.voiceOfWisdom) return { error: "invalid" };
  if (action.rerolls.includes("patron") && !content.patrons.some((patron) => state.patrons.includes(patron.id) && patron.advantage === "rerollAll")) return { error: "invalid" };
  fellowship += action.rerolls.filter((reroll) => reroll === "patron").length;
  if (fellowship > state.fellowship) return { error: "notEnoughFellowship" };
  let character = structuredClone(hero);
  const operations: Operation[] = [{ type: "spendRoll", hope: built.hopeCost, shadow: built.shadowCost }];
  if (action.choices.barukKhazad && built.options.favoured) operations.push({ type: "useVirtue", id: "baruk-khazad" });
  if (action.choices.inspiredBy && built.options.inspired) operations.push({ type: "useVirtue", id: action.choices.inspiredBy });
  if (built.options.forceFeat) operations.push({ type: "useMirror" });
  for (const reroll of action.rerolls) {
    if (reroll === "foresight") operations.push({ type: "useVirtue", id: "foresight-of-their-kindred" });
    if (reroll === "mirror") {
      if (hero.state.mirror !== "reroll") return { error: "invalid" };
      operations.push({ type: "useMirror" });
    }
  }
  for (const operation of operations) {
    const applied = applyOperation(content, character, operation);
    if ("error" in applied) return applied;
    character = applied.character;
  }
  return { character, fellowship };
}

export function resolveHeroProtection(content: CoreContent, hero: Character, encounter: Encounter, state: CampaignState, action: HeroProtection) {
  if (encounter.instanceId !== action.instanceId || encounter.round !== action.round || JSON.stringify(pendingTestSchema.array().parse(hero.state.pending)) !== JSON.stringify(action.pending)) return { error: "conflict" };
  const test = hero.state.pending[action.index];
  if (test?.kind !== "protection") return { error: "invalid" };
  const built = buildRoll(content, hero, { kind: "protection", injury: test.injury, illFavoured: test.illFavoured, weary: test.weary }, action.choices);
  const result = verifyCombatDice(built.options, action.dice);
  if (!result) return { error: "conflict" };
  const paid = payCombatRoll(content, hero, state, built, action);
  if ("error" in paid) return paid;
  const severity = result.passed ? undefined : rollWoundSeverity(hero.virtues.some((virtue) => virtue.id === "tough-as-old-tree-roots"), test.deadly);
  const applied = applyOperation(content, paid.character, { type: "resolveTest", index: action.index, passed: Boolean(result.passed), severity });
  if ("error" in applied) return applied;
  return { character: applied.character, encounter, fellowship: paid.fellowship, options: built.options, result };
}

export const foeActionSchema = z.object({
  kind: z.enum(["attack", "protection"]), instanceId: z.uuid(), round: z.number().int().min(0), foeUid: z.string(), expectedFoe: foeSchema,
  targetId: z.uuid().optional(), attackIndex: z.number().int().min(0).max(9).default(0), protectionIndex: z.number().int().min(0).max(9).default(0),
  spendHate: z.boolean().default(false), fierce: z.boolean().default(false), thickHide: z.boolean().default(false), oath: z.boolean().default(false),
  heavy: z.number().int().min(0).max(20).default(0), pierce: z.boolean().default(false), breakShield: z.boolean().default(false), seize: z.boolean().default(false), horrible: z.boolean().default(false),
  dice: diceEvidenceSchema, label: z.string().min(1).max(120),
});
export type FoeAction = z.infer<typeof foeActionSchema>;

export function resolveFoeAction(content: CoreContent, party: Record<string, Character>, encounter: Encounter, state: CampaignState, action: FoeAction) {
  if (encounter.instanceId !== action.instanceId || encounter.round !== action.round) return { error: "conflict" };
  const foe = encounter.foes.find((entry) => entry.uid === action.foeUid && !entry.out);
  const adversary = foe && content.adversaries.find((entry) => entry.id === foe.adversaryId);
  if (!foe || !adversary || JSON.stringify(foeSchema.parse(foe)) !== JSON.stringify(action.expectedFoe)) return { error: "conflict" };
  let combat = structuredClone(encounter);
  let hate = 0;
  let fellowship = 0;
  const heroes: Record<string, Character> = {};
  if (action.kind === "protection") {
    const test = foe.protection[action.protectionIndex];
    if (!test || (action.thickHide && !hasAbility(adversary, "thick-hide"))) return { error: "invalid" };
    if (action.oath) {
      if (!content.patrons.some((patron) => state.patrons.includes(patron.id) && patron.advantage === "illFavouredProtection")) return { error: "invalid" };
      fellowship = 1;
    }
    if (state.fellowship < fellowship) return { error: "notEnoughFellowship" };
    hate = action.thickHide ? 1 : 0;
    if (foe.hate < hate || foe.spent + hate > adversary.might) return { error: "hateLimit" };
    const options = foeProtectionRoll(adversary, foe, test.injury, { thickHide: action.thickHide, illFavoured: test.illFavoured || action.oath, surprised: encounter.surprised && encounter.round === 1, dark: encounter.light === "darkness" });
    const result = verifyCombatDice(options, action.dice);
    if (!result) return { error: "conflict" };
    if (hate) {
      const paid = applyEncounterAction(content, combat, { type: "spendHate", uid: foe.uid, points: hate });
      if ("error" in paid) return paid;
      combat = paid.encounter;
    }
    const resolved = applyEncounterAction(content, combat, { type: "foeProtection", uid: foe.uid, index: action.protectionIndex, passed: Boolean(result.passed) });
    if ("error" in resolved) return resolved;
    return { encounter: resolved.encounter, heroes, fellowship, options, result };
  }
  const target = action.targetId && party[action.targetId];
  const attack = adversary.attacks[action.attackIndex];
  if (!target || !action.targetId || !attack) return { error: "invalid" };
  const built = foeAttackRoll(adversary, foe, attack, { characterId: action.targetId, character: target,
    derived: deriveStats(content, target), runeShield: heroHasRuneShield(content, target) }, encounter, { spendHate: action.spendHate, fierce: action.fierce });
  if (!built.reaches) return { error: "notAllowed" };
  const result = verifyCombatDice(built.options, action.dice);
  if (!result) return { error: "conflict" };
  const outcome = analyzeFoeAttack(adversary, attack, result);
  const pierceCost = action.pierce && !outcome.piercing ? outcome.pierceIcons : 0;
  if (pierceCost === null || action.heavy + pierceCost + Number(action.breakShield) + Number(action.seize) > outcome.icons) return { error: "invalid" };
  if ((action.breakShield && !outcome.breakShield) || (action.seize && !outcome.seize) || (!outcome.hit && (action.pierce || action.horrible))) return { error: "invalid" };
  const piercing = outcome.piercing || action.pierce;
  if (action.horrible && (!piercing || !hasAbility(adversary, "horrible-strength"))) return { error: "invalid" };
  hate = built.hateCost + Number(action.horrible);
  if (foe.hate < hate || foe.spent + hate > adversary.might) return { error: "hateLimit" };
  if (hate) {
    const paid = applyEncounterAction(content, combat, { type: "spendHate", uid: foe.uid, points: hate });
    if ("error" in paid) return paid;
    combat = paid.encounter;
  }
  combat.protect = combat.protect.filter((entry) => entry.characterId !== action.targetId);
  if (built.hound && !combat.hounds.includes(action.targetId)) combat.hounds.push(action.targetId);
  const attacker = combat.foes.find((entry) => entry.uid === foe.uid)!;
  if (!attack.ranged && !attacker.engaged.includes(action.targetId)) attacker.engaged.push(action.targetId);
  if (outcome.hit) {
    const damage = outcome.damage + action.heavy * outcome.heavyBlow;
    const operation: Operation = { type: "takeHit", damage,
      test: piercing && outcome.injury > 0 ? { kind: "protection", injury: outcome.injury, illFavoured: action.horrible, deadly: hasAbility(adversary, "deadly-wound"), poison: hasAbility(adversary, "orc-poison"), from: foe.name } : undefined,
      conditions: [...(action.breakShield ? ["shield-smashed" as const] : []), ...(action.seize || attack.special.includes("drain") ? ["seized" as const] : [])] };
    const hit = applyOperation(content, target, operation);
    if ("error" in hit) return hit;
    let character = hit.character;
    if (attack.special.includes("knockback")) {
      const knocked = applyOperation(content, character, { type: "knockback" });
      if ("error" in knocked) return knocked;
      character = knocked.character;
    }
    if (attack.fire) {
      const burnt = applyOperation(content, character, injuryOperation(character, "fire", attack.fire));
      if ("error" in burnt) return burnt;
      character = burnt.character;
    }
    heroes[action.targetId] = character;
  }
  return { encounter: combat, heroes, fellowship, options: built.options, result };
}

export function verifyCombatDice(options: RollOptions, evidence: z.infer<typeof diceEvidenceSchema>) {
  const supplied = evidence.options as Record<string, unknown>;
  const expected = options as Record<string, unknown>;
  if ([...new Set([...Object.keys(supplied), ...Object.keys(expected)])].some((key) => supplied[key] !== expected[key])) return null;
  const values = [
    ...(!options.magical && !options.forceFeat ? evidence.featDice.map((face) => (face - 0.5) / 12) : []),
    ...evidence.successDice.map((face) => (face - 0.5) / 6),
  ];
  let cursor = 0;
  const result = rollTest(options, () => values[cursor++] ?? Number.NaN);
  if (cursor !== values.length || result.featDice.join() !== evidence.featDice.join() || result.successDice.join() !== evidence.successDice.join()) return null;
  return result;
}

export function resolveHeroAttack(content: CoreContent, hero: Character, encounter: Encounter, state: CampaignState, action: HeroAttack) {
  if (encounter.instanceId !== action.instanceId || encounter.round !== action.round) return { error: "conflict" };
  const target = encounter.foes.find((foe) => foe.uid === action.targetUid && !foe.out);
  const adversary = target && content.adversaries.find((entry) => entry.id === target.adversaryId);
  const weapon = resolveWeapon(content, hero, action.weaponId);
  if (!target || !adversary || !weapon || ![...weaponRefs(hero), "unarmed", "dagger"].includes(action.weaponId)) return { error: "invalid" };
  if (hero.state.endurance === 0 || hero.state.dying || hero.state.conditions.includes("unconscious") || hero.retired || hero.succumbed) return { error: "notAllowed" };
  const request = {
    kind: "attack" as const, weaponId: action.weaponId, twoHanded: action.twoHanded, bane: action.bane,
    parry: adversary.parry, targetMight: adversary.might, engagedBy: engagedBy(encounter, action.characterId),
    rallied: rallied(encounter, hero.state.stance), snakeLike: target.snakeLike, round: encounter.round,
  };
  const built = buildRoll(content, hero, request, action.choices as RollChoices);
  const result = verifyCombatDice(built.options, action.dice);
  if (!result) return { error: "conflict" };
  const outcome = analyzeAttack(content, hero, action.weaponId, Boolean(action.twoHanded), result, Boolean(action.bane));
  const special = action.special;
  const pierceCost = special.pierce && !outcome.piercingBlow ? pierceIconCost(outcome, result) : 0;
  if (pierceCost === null || special.heavy + special.fend + special.thrust.length + pierceCost > (result.passed ? result.icons : 0)) return { error: "invalid" };
  if ((!outcome.hit && (special.pierce || special.heavy || special.fend || special.thrust.length)) || (special.fend && (weapon.def.ranged || outcome.fendOff === 0))) return { error: "invalid" };
  if (new Set(special.thrust).size !== special.thrust.length) return { error: "invalid" };
  if (special.thrust.length) {
    if (!resolveShield(content, hero) || deriveStats(content, hero).shieldParry === 0 || weapon.def.ranged || weapon.def.grip === "two-handed" || action.twoHanded) return { error: "invalid" };
    for (const uid of special.thrust) {
      const pushed = encounter.foes.find((foe) => foe.uid === uid && !foe.out);
      const definition = pushed && content.adversaries.find((entry) => entry.id === pushed.adversaryId);
      if (!pushed || !definition || (uid !== target.uid && !pushed.engaged.includes(action.characterId)) || hero.attributes.strength <= definition.attributeLevel) return { error: "invalid" };
    }
  }
  const paid = payCombatRoll(content, hero, state, built, action);
  if ("error" in paid) return paid;
  const fellowship = paid.fellowship;
  let character = paid.character;
  character.state.attackBonus = 0;
  let combat = structuredClone(encounter);
  if (outcome.hit) {
    const slaying = Boolean(action.bane && weapon.enchanted.includes("foe-slaying"));
    const illFavoured = hero.virtues.some((virtue) => virtue.id === (weapon.def.ranged ? "fierce-shot" : "splitting-blow"));
    const hate = (hero.virtues.some((virtue) => virtue.id === "gleam-of-wrath") ? 1 + result.icons : 0)
      + (weapon.enchanted.includes("biting-dart") && weapon.def.ranged ? action.bane ? 3 : 1 : 0)
      + (weapon.enchanted.includes("gleam-of-terror") && !weapon.def.ranged ? 2 : 0);
    const hit = applyEncounterAction(content, combat, {
      type: "hitFoe", uid: target.uid, damage: outcome.damage + special.heavy * outcome.heavyBlow,
      injury: outcome.piercingBlow || special.pierce ? outcome.injury : null, weaponInjury: outcome.injury,
      source: weapon.famous ? "magical" : "ordinary", unarmed: weapon.def.id === "unarmed",
      undeadBane: Boolean(action.bane && weapon.famous?.banes.some((bane) => bane === "undead" || bane === "servants-of-the-enemy")),
      illFavoured: illFavoured || slaying,
      hate,
    });
    if ("error" in hit) return hit;
    combat = hit.encounter;
    const struck = combat.foes.find((foe) => foe.uid === target.uid)!;
    if (slaying && illFavoured && !struck.out && struck.protection.length > target.protection.length) {
      const wounded = applyEncounterAction(content, combat, { type: "foeProtection", uid: target.uid, index: struck.protection.length - 1, passed: false });
      if ("error" in wounded) return wounded;
      combat = wounded.encounter;
    }
    const extra = applyEncounterAction(content, combat, { type: "specialDamage", characterId: action.characterId,
      parry: special.fend * outcome.fendOff, pushed: special.thrust.filter((uid) => combat.foes.some((foe) => foe.uid === uid && !foe.out)) });
    if ("error" in extra) return extra;
    combat = extra.encounter;
    const flame = !weapon.def.ranged && flameOf(adversary);
    if (flame) {
      const burnt = applyOperation(content, character, injuryOperation(character, "fire", flame));
      if ("error" in burnt) return burnt;
      character = burnt.character;
    }
  }
  const struck = combat.foes.find((foe) => foe.uid === target.uid)!;
  struck.snakeLike = false;
  return { character, encounter: combat, fellowship, options: built.options, result };
}
