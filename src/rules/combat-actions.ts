import { z } from "zod";
import type { CoreContent } from "@/content/schemas";
import type { CampaignState } from "@/lib/campaign";
import { kinOf, type SkillId } from "./constants";
import { ATTACK_MODES, deriveStats, resolveAttackWeapon, resolveShield, resolveWeapon, weaponRefs, type Character } from "./character";
import { analyzeFoeAttack, applyEncounterAction, engagedBy, flameOf, foeAttackRoll, foeProtectionRoll, foeSchema, hasAbility, heroHasRuneShield, rallied, TASK_SKILL, TASK_STANCE, taskDice, type Encounter, type EncounterAction } from "./combat";
import { ConsequenceDice, physicalDiceSchema } from "./physical-consequences";
import { pendingTestSchema } from "./combat-state";
import { evaluateTest, GANDALF, validTestDice, type RollOptions } from "./dice";
import { applyOperation, type Operation } from "./operations";
import { analyzeAttack, buildRoll, pierceIconCost, type RollChoices } from "./rolls";
import { resolveSupport, type SupportOffer } from "./support";
import { openingVolleyError } from "./combat";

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
  supportId: z.uuid().optional(),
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
  physical: physicalDiceSchema.optional(),
  characterId: z.uuid(), instanceId: z.uuid(), round: z.number().int().min(0),
  targetUid: z.string(), weaponId: z.string(), twoHanded: flag, bane: flag,
  mode: z.enum(ATTACK_MODES).optional(),
  cleaving: z.boolean().optional(),
  escape: z.boolean().optional(),
  choices: rollChoicesSchema, dice: diceEvidenceSchema, special: specialDamageSchema,
  rerolls: z.array(z.enum(["patron", "foresight", "mirror"])).max(10).default([]),
  label: z.string().min(1).max(120),
});
export type HeroAttack = z.infer<typeof heroAttackSchema>;
export type SpecialDamage = z.infer<typeof specialDamageSchema>;

export const heroProtectionSchema = z.object({
  physical: physicalDiceSchema.optional(),
  characterId: z.uuid(), instanceId: z.uuid(), round: z.number().int().min(0), index: z.number().int().min(0).max(11),
  pending: z.array(pendingTestSchema).max(12), choices: rollChoicesSchema, dice: diceEvidenceSchema,
  rerolls: z.array(z.enum(["patron", "foresight", "mirror"])).max(10).default([]), label: z.string().min(1).max(120),
});
export type HeroProtection = z.infer<typeof heroProtectionSchema>;

export const heroTaskSchema = heroProtectionSchema.omit({ index: true, pending: true, physical: true }).extend({
  task: z.enum(["intimidate", "rally", "protect", "prepareShot", "gainGround", "riddle", "waver", "battle"]),
  targetId: z.uuid().optional(), foeUid: z.string().optional(),
  weaponId: z.string().optional(),
  royalty: z.boolean().default(false),
  battle: z.object({ effect: z.enum(["advantage", "remove", "defence"]), targets: z.array(z.uuid()).min(1).max(20) }).optional(),
});
export type HeroTask = z.infer<typeof heroTaskSchema>;

export function resolveHeroTask(content: CoreContent, party: Record<string, Character>, encounter: Encounter, state: CampaignState, action: HeroTask, offer?: SupportOffer) {
  if (encounter.instanceId !== action.instanceId || encounter.round !== action.round) return { error: "conflict" };
  if (encounter.escaped.includes(action.characterId) || (action.targetId && encounter.escaped.includes(action.targetId))) return { error: "notAllowed" };
  const hero = party[action.characterId];
  if (!hero || hero.state.endurance === 0 || hero.state.dying || hero.retired || hero.succumbed || hero.state.conditions.includes("unconscious")) return { error: "notAllowed" };
  if (encounter.round === 0) return { error: "openingVolleys" };
  const stance = TASK_STANCE[action.task];
  if ((stance && hero.state.stance !== stance) || (action.task === "gainGround" && !hero.striderMode)) return { error: "notAllowed" };
  const companion = action.targetId ? party[action.targetId] : undefined;
  const focuses = (owner: Character, id: string, target: Character) => owner.fellowshipFocus === id || owner.fellowshipFocus === target.name;
  const dwarfFriend = action.task === "protect" && companion && (
    (hero.virtues.some((virtue) => virtue.id === "dwarf-friend") && kinOf(companion.cultureId) === "dwarves" && focuses(hero, action.targetId!, companion)) ||
    (companion.virtues.some((virtue) => virtue.id === "dwarf-friend") && kinOf(hero.cultureId) === "dwarves" && focuses(companion, action.characterId, hero)));
  const deadlyArchery = action.task === "prepareShot" && hero.virtues.some((virtue) => virtue.id === "deadly-archery") && action.weaponId && resolveWeapon(content, hero, action.weaponId)?.def.id === "bow";
  const baruk = action.task === "intimidate" && encounter.secondaryTasks[action.characterId]?.includes("baruk");
  const secondary = Boolean(action.royalty || dwarfFriend || deadlyArchery || baruk);
  if (secondary && encounter.secondaryTasks[action.characterId]?.includes(action.task)) return { error: "notAllowed" };
  if (!secondary && encounter.mainActions.includes(action.characterId)) return { error: "mainActionUsed" };
  if (action.task === "protect" && (!action.targetId || action.targetId === action.characterId || !party[action.targetId])) return { error: "invalid" };
  if (action.task === "riddle" || action.task === "waver") {
    const foe = encounter.foes.find((entry) => entry.uid === action.foeUid && !entry.out);
    const adversary = foe && content.adversaries.find((entry) => entry.id === foe.adversaryId);
    if (!adversary || !hasAbility(adversary, action.task === "riddle" ? "dull-witted" : "wavering")) return { error: "invalid" };
  }
  const skill = action.task === "gainGround" && hero.skills.scan > hero.skills.athletics ? "scan" : TASK_SKILL[action.task];
  const support = resolveSupport(party, action.characterId, skill, action.choices, offer, encounter);
  if ("error" in support) return support;
  const built = buildRoll(content, hero, { kind: "skill", skill, task: action.task }, support.choices);
  const result = verifyCombatDice(built.options, action.dice);
  if (!result) return { error: "conflict" };
  if (action.task === "battle" && result.passed && (!action.battle || action.battle.targets.length > 1 + result.icons || new Set(action.battle.targets).size !== action.battle.targets.length || action.battle.targets.some((id) => !party[id]))) return { error: "invalid" };
  const paid = payCombatRoll(content, hero, state, built, action, skill);
  if ("error" in paid) return paid;
  let combat = structuredClone(encounter);
  if (secondary) combat.secondaryTasks[action.characterId] = [...(combat.secondaryTasks[action.characterId] ?? []).filter((task) => !baruk || task !== "baruk"), action.task];
  else combat.mainActions.push(action.characterId);
  delete combat.cleaving[action.characterId];
  if (action.royalty) {
    if (action.task !== "rally") return { error: "invalid" };
    const used = applyOperation(content, paid.character, { type: "useVirtue", id: "royalty-revealed" });
    if ("error" in used) return used;
    paid.character = used.character;
    combat.inspired = combat.round + 1;
  }
  if (result.passed) {
    let effect: EncounterAction | undefined;
    if (action.task === "intimidate") effect = { type: "intimidate", icons: result.icons, magical: Boolean(built.options.magical || (built.options.eldar && (result.featKept === 10 || result.featKept === GANDALF))) };
    if (action.task === "rally") effect = { type: "rally", icons: result.icons };
    if (action.task === "protect") effect = { type: "protect", characterId: action.targetId!, dice: taskDice(result) };
    if (action.task === "riddle" || action.task === "waver") effect = { type: "riddle", uid: action.foeUid!, points: taskDice(result) };
    if (action.task === "prepareShot" || action.task === "gainGround") paid.character.state.attackBonus = taskDice(result);
    if (action.task === "battle" && action.battle) {
      for (const id of action.battle.targets) {
        if (action.battle.effect === "defence") combat.battleDefence = [...new Set([...combat.battleDefence, id])];
        else combat.battleAttack[id] = action.battle.effect;
      }
    }
    if (effect) {
      const applied = applyEncounterAction(content, combat, effect);
      if ("error" in applied) return applied;
      combat = applied.encounter;
    }
  }
  return { character: paid.character, encounter: combat, fellowship: paid.fellowship, options: built.options, result, support, skill };
}

export function payCombatRoll(content: CoreContent, hero: Character, state: CampaignState, built: ReturnType<typeof buildRoll>, action: Pick<HeroAttack, "choices" | "rerolls">, skill?: SkillId, combat = true): { character: Character; fellowship: number } | { error: string } {
  let fellowship = 0;
  if (action.choices.patron) {
    if (!content.patrons.some((patron) => state.patrons.includes(patron.id) && patron.advantage === "favouredCombat")) return { error: "invalid" };
    fellowship += 1;
  }
  if (action.choices.voiceOfWisdom) {
    if (!skill || !state.voiceSkills.includes(skill) || !content.patrons.some((patron) => state.patrons.includes(patron.id) && patron.advantage === "voiceOfWisdom")) return { error: "invalid" };
    if (built.notes.some((note) => note.code === "magical.voiceOfWisdom")) fellowship += 1;
  }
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
    const applied = applyOperation(content, character, operation, { combat });
    if ("error" in applied) return applied;
    character = applied.character;
  }
  return { character, fellowship };
}

export function resolveHeroProtection(content: CoreContent, hero: Character, encounter: Encounter, state: CampaignState, action: HeroProtection) {
  const consequences = new ConsequenceDice(action.physical);
  if (action.choices.supportId || action.choices.supported || action.choices.supportedByFocus) return { error: "invalidSupport" };
  if (encounter.instanceId !== action.instanceId || encounter.round !== action.round || JSON.stringify(pendingTestSchema.array().parse(hero.state.pending)) !== JSON.stringify(action.pending)) return { error: "conflict" };
  const test = hero.state.pending[action.index];
  if (test?.kind !== "protection") return { error: "invalid" };
  const built = buildRoll(content, hero, { kind: "protection", injury: test.injury, illFavoured: test.illFavoured, weary: test.weary }, action.choices);
  const result = verifyCombatDice(built.options, action.dice);
  if (!result) return { error: "conflict" };
  const paid = payCombatRoll(content, hero, state, built, action);
  if ("error" in paid) return paid;
  const severity = result.passed ? undefined : consequences.wound(`wound:${action.characterId}`, hero.virtues.some((virtue) => virtue.id === "tough-as-old-tree-roots"), test.deadly, hero.name);
  const applied = applyOperation(content, paid.character, { type: "resolveTest", index: action.index, passed: Boolean(result.passed), severity }, { combat: true });
  if ("error" in applied) return applied;
  consequences.finish();
  return { character: applied.character, encounter, fellowship: paid.fellowship, options: built.options, result };
}

export const foeActionSchema = z.object({
  physical: physicalDiceSchema.optional(),
  kind: z.enum(["attack", "protection"]), instanceId: z.uuid(), round: z.number().int().min(0), foeUid: z.string(), expectedFoe: foeSchema,
  targetId: z.uuid().optional(), attackIndex: z.number().int().min(0).max(9).default(0), protectionIndex: z.number().int().min(0).max(9).default(0),
  spendHate: z.boolean().default(false), fierce: z.boolean().default(false), thickHide: z.boolean().default(false), oath: z.boolean().default(false),
  heavy: z.number().int().min(0).max(20).default(0), pierce: z.boolean().default(false), breakShield: z.boolean().default(false), seize: z.boolean().default(false), horrible: z.boolean().default(false),
  fieryBlows: z.number().int().min(0).max(20).default(0),
  dice: diceEvidenceSchema, label: z.string().min(1).max(120),
});
export type FoeAction = z.infer<typeof foeActionSchema>;

export function resolveFoeAction(content: CoreContent, party: Record<string, Character>, encounter: Encounter, state: CampaignState, action: FoeAction) {
  const consequences = new ConsequenceDice(action.physical);
  if (encounter.instanceId !== action.instanceId || encounter.round !== action.round) return { error: "conflict" };
  if (action.kind === "attack" && action.targetId && encounter.escaped.includes(action.targetId)) return { error: "notAllowed" };
  const foe = encounter.foes.find((entry) => entry.uid === action.foeUid && !entry.out);
  const adversary = foe && content.adversaries.find((entry) => entry.id === foe.adversaryId);
  if (!foe || !adversary || JSON.stringify(foeSchema.parse(foe)) !== JSON.stringify(action.expectedFoe)) return { error: "conflict" };
  let combat = structuredClone(encounter);
  let hate = 0;
  let fellowship = 0;
  const heroes: Record<string, Character> = {};
  if (action.kind === "protection") {
    if (action.fieryBlows > 0) return { error: "invalid" };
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
    consequences.finish();
    return { encounter: resolved.encounter, heroes, fellowship, options, result };
  }
  const target = action.targetId && party[action.targetId];
  const attack = adversary.attacks[action.attackIndex];
  if (!target || !action.targetId || !attack) return { error: "invalid" };
  if (foe.knockedDown || (encounter.round > 0 && (foe.attacksUsed ?? 0) >= adversary.might)) return { error: "notAllowed" };
  const built = foeAttackRoll(adversary, foe, attack, { characterId: action.targetId, character: target,
    derived: deriveStats(content, target), runeShield: heroHasRuneShield(content, target) }, encounter, { spendHate: action.spendHate, fierce: action.fierce });
  if (!built.reaches) return { error: "notAllowed" };
  const result = verifyCombatDice(built.options, action.dice);
  if (!result) return { error: "conflict" };
  const outcome = analyzeFoeAttack(adversary, attack, result);
  const pierceCost = action.pierce && !outcome.piercing ? outcome.pierceIcons : 0;
  if (pierceCost === null || action.heavy + pierceCost + Number(action.breakShield) + Number(action.seize) + action.fieryBlows > outcome.icons) return { error: "invalid" };
  if (action.fieryBlows > 0 && !attack.fire) return { error: "invalid" };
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
  combat.battleDefence = combat.battleDefence.filter((id) => id !== action.targetId);
  if (built.hound && !combat.hounds.includes(action.targetId)) combat.hounds.push(action.targetId);
  const attacker = combat.foes.find((entry) => entry.uid === foe.uid)!;
  if (encounter.round > 0) attacker.attacksUsed = (attacker.attacksUsed ?? 0) + 1;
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
    for (let i = 0; i < action.fieryBlows; i++) {
      if (!attack.fire) return { error: "invalid" };
      const burnt = applyOperation(content, character, consequences.injury(`fire:${action.targetId}:${i}`, character, "fire", attack.fire));
      if ("error" in burnt) return burnt;
      character = burnt.character;
    }
    heroes[action.targetId] = character;
  }
  consequences.finish();
  return { encounter: combat, heroes, fellowship, options: built.options, result };
}

export function verifyCombatDice(options: RollOptions, evidence: z.infer<typeof diceEvidenceSchema>) {
  const supplied = evidence.options as Record<string, unknown>;
  const expected = options as Record<string, unknown>;
  if ([...new Set([...Object.keys(supplied), ...Object.keys(expected)])].some((key) => supplied[key] !== expected[key])) return null;
  return validTestDice(options, evidence) ? evaluateTest(options, evidence) : null;
}

export function resolveHeroAttack(content: CoreContent, hero: Character, encounter: Encounter, state: CampaignState, action: HeroAttack) {
  const consequences = new ConsequenceDice(action.physical);
  if (action.choices.supportId || action.choices.supported || action.choices.supportedByFocus) return { error: "invalidSupport" };
  if (encounter.instanceId !== action.instanceId || encounter.round !== action.round) return { error: "conflict" };
  if (encounter.escaped.includes(action.characterId)) return { error: "notAllowed" };
  const target = encounter.foes.find((foe) => foe.uid === action.targetUid && !foe.out);
  const adversary = target && content.adversaries.find((entry) => entry.id === target.adversaryId);
  const weapon = resolveAttackWeapon(content, hero, action.weaponId, action.mode);
  if (!target || !adversary || !weapon || ![...weaponRefs(hero), "unarmed", "dagger"].includes(action.weaponId)) return { error: "invalid" };
  if (hero.state.endurance === 0 || hero.state.dying || hero.state.conditions.includes("unconscious") || hero.retired || hero.succumbed) return { error: "notAllowed" };
  if (action.mode === "thrown" && (action.twoHanded || action.cleaving)) return { error: "invalid" };
  if (hero.state.stance === "rearward" && !weapon.def.ranged) return { error: "notAllowed" };
  if (hero.state.stance === "skirmish" && (!hero.striderMode || !weapon.def.ranged)) return { error: "notAllowed" };
  if (action.escape && (!hero.striderMode || hero.state.stance !== "skirmish" || !weapon.def.ranged || encounter.round === 0 || action.cleaving || hero.state.pending.some((test) => test.kind === "protection"))) return { error: "notAllowed" };
  if (action.escape && (action.special.heavy || action.special.pierce || action.special.fend || action.special.thrust.length)) return { error: "invalid" };
  const followUp = encounter.cleaving[action.characterId];
  if (action.cleaving && (!followUp || followUp.round !== encounter.round || followUp.weaponId !== action.weaponId || followUp.defeated === target.uid || !target.engaged.includes(action.characterId))) return { error: "notAllowed" };
  if (encounter.round > 0 && !action.cleaving && encounter.mainActions.includes(action.characterId)) return { error: "mainActionUsed" };
  const volleyError = openingVolleyError(encounter, action.characterId, Boolean(weapon.def.ranged), weapon.enchanted.includes("hollow-steel"));
  if (volleyError) return { error: volleyError };
  const request = {
    kind: "attack" as const, weaponId: action.weaponId, twoHanded: action.twoHanded, bane: action.bane,
    mode: action.mode,
    parry: adversary.parry, targetMight: adversary.might, engagedBy: engagedBy(encounter, action.characterId),
    rallied: rallied(encounter, hero.state.stance), snakeLike: target.snakeLike || hasAbility(adversary, "wind-like-speed"), round: encounter.round,
    battle: encounter.battleAttack[action.characterId],
    escape: action.escape,
  };
  const built = buildRoll(content, hero, request, action.choices as RollChoices);
  const result = verifyCombatDice(built.options, action.dice);
  if (!result) return { error: "conflict" };
  const outcome = analyzeAttack(content, hero, action.weaponId, Boolean(action.twoHanded), result, Boolean(action.bane), action.mode);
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
  if (combat.round === 0) combat.volleysUsed[action.characterId] = (combat.volleysUsed[action.characterId] ?? 0) + 1;
  else if (!action.cleaving) combat.mainActions.push(action.characterId);
  delete combat.cleaving[action.characterId];
  if (action.choices.barukKhazad) combat.secondaryTasks[action.characterId] = [...(combat.secondaryTasks[action.characterId] ?? []), "baruk"];
  delete combat.battleAttack[action.characterId];
  if (action.escape) {
    if (result.passed) {
      combat.escaped.push(action.characterId);
      for (const foe of combat.foes) foe.engaged = foe.engaged.filter((id) => id !== action.characterId);
      character.state.stance = "";
    }
    consequences.finish();
    return { character, encounter: combat, fellowship, recovery: 0, options: built.options, result };
  }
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
      cleaving: !weapon.def.ranged && weapon.enchanted.includes("cleaving") ? { characterId: action.characterId, weaponId: action.weaponId, round: encounter.round } : undefined,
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
    const woundedTarget = combat.foes.find((foe) => foe.uid === target.uid)!;
    if (!weapon.def.ranged && weapon.enchanted.includes("hammering") && !woundedTarget.out && target.endurance - woundedTarget.endurance >= 2 * adversary.attributeLevel) woundedTarget.knockedDown = true;
    const flame = !weapon.def.ranged && flameOf(adversary);
    if (flame) {
      const burnt = applyOperation(content, character, consequences.injury(`flame:${action.characterId}`, character, "fire", flame));
      if ("error" in burnt) return burnt;
      character = burnt.character;
    }
  }
  const struck = combat.foes.find((foe) => foe.uid === target.uid)!;
  struck.snakeLike = false;
  const recovery = outcome.hit && !weapon.def.ranged && weapon.enchanted.includes("flame-of-hope") ? 1 + result.icons : 0;
  if (recovery) character.state.endurance = Math.min(deriveStats(content, character).maxEndurance, character.state.endurance + recovery);
  consequences.finish();
  return { character, encounter: combat, fellowship, recovery, options: built.options, result };
}
