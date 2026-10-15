import { z } from "zod";
import type { Adversary, CoreContent } from "@/content/schemas";
import type { Character } from "./character";
import { applyEncounterAction, hasAbility, type Encounter, type EncounterAction } from "./combat";
import { ConsequenceDice, physicalDiceSchema } from "./physical-consequences";
import { applyOperation, type Operation } from "./operations";

export const fellAbilitySchema = z.object({
  physical: physicalDiceSchema.optional(),
  instanceId: z.uuid(), round: z.number().int().min(0), foeUid: z.string(), abilityId: z.string(),
  targetId: z.uuid().optional(), cancelBy: z.uuid().optional(), asAttack: z.boolean().default(false),
});
export type FellAbilityAction = z.infer<typeof fellAbilitySchema>;
const ONCE_PER_ROUND = new Set(["deadly-voice", "devilry-of-saruman", "hate-sunlight", "fear-of-fire"]);
const ACTIVATED_ABILITIES = new Set(["thing-of-terror", "strike-fear", "frost-breath", "drown", "foul-dust", "breath-of-smoke", "devilry-of-saruman", "deathless", "dwimmerlaik", "yell-of-triumph", "howl-of-triumph", "snake-like-speed", "fear-of-fire", "hate-sunlight"]);
const CALCULATED_ABILITIES = new Set(["hideous-toughness", "heartless", "craven", "craven-flee", "denizen-of-the-dark", "wind-like-speed", "deadly-wound", "orc-poison", "ghastly-wings", "wooden-stilts"]);
const ASSISTED_ROLL_ABILITIES = new Set(["fierce-folk", "thick-hide", "horrible-strength", "hatred", "great-leap", "combat-sorcerer", "flame-of-udun", "dull-witted", "wavering"]);
export const SUPPORT_LEVELS = ["calculated", "assisted", "reference"] as const;
export type MechanicSupport = typeof SUPPORT_LEVELS[number];

export function fellAbilitySupport(ability: Adversary["abilities"][number]): MechanicSupport {
  if (ability.shadow || ability.id.startsWith("dreadful-spells") || ACTIVATED_ABILITIES.has(ability.id) || ASSISTED_ROLL_ABILITIES.has(ability.id)) return "assisted";
  return CALCULATED_ABILITIES.has(ability.id) ? "calculated" : "reference";
}

export function resolveFellAbility(content: CoreContent, party: Record<string, Character>, encounter: Encounter, action: FellAbilityAction) {
  const consequences = new ConsequenceDice(action.physical);
  if ((action.targetId && encounter.escaped.includes(action.targetId)) || (action.cancelBy && encounter.escaped.includes(action.cancelBy))) return { error: "invalid" };
  if (encounter.instanceId !== action.instanceId || encounter.round !== action.round) return { error: "conflict" };
  let combat = structuredClone(encounter);
  const foe = combat.foes.find((entry) => entry.uid === action.foeUid);
  const adversary = foe && content.adversaries.find((entry) => entry.id === foe.adversaryId);
  const ability = adversary?.abilities.find((entry) => entry.id === action.abilityId);
  const drain = action.abilityId === "drain" && adversary?.attacks.find((attack) => attack.special.includes("drain"));
  if (!foe || !adversary || (!ability && !drain)) return { error: "invalid" };
  if (!drain && !ability?.shadow && !action.abilityId.startsWith("dreadful-spells") && !ACTIVATED_ABILITIES.has(action.abilityId)) return { error: "invalid" };
  if (foe.out && !["deathless", "dwimmerlaik"].includes(action.abilityId)) return { error: "notAllowed" };
  const shadow = ability?.shadow;
  const free = Boolean(shadow?.free || action.abilityId === "thing-of-terror");
  const loss = action.abilityId === "fear-of-fire" || action.abilityId === "hate-sunlight";
  const key = drain ? `drain:${action.targetId}` : action.abilityId;
  if ((free && (combat.round !== 1 || combat.openingAbilities.includes(action.abilityId))) ||
    ((ONCE_PER_ROUND.has(action.abilityId) || drain) && foe.abilityUses?.[key] === combat.round)) return { error: "notAllowed" };
  if (action.abilityId === "hate-sunlight" && combat.light !== "sunlight") return { error: "notAllowed" };
  if (action.abilityId === "fear-of-fire" && !foe.engaged.length) return { error: "notAllowed" };
  const sorcerer = action.asAttack && hasAbility(adversary, "combat-sorcerer") && action.abilityId.startsWith("dreadful-spells");
  if (action.asAttack && !sorcerer) return { error: "invalid" };
  if (sorcerer && (foe.knockedDown || (foe.attacksUsed ?? 0) >= adversary.might)) return { error: "notAllowed" };
  if (sorcerer && adversary.abilities.some((entry) => entry.id === "combat-sorcerer" && entry.value === "once-per-round") && foe.abilityUses?.["combat-sorcerer"] === combat.round) return { error: "notAllowed" };
  const cost = free || drain || sorcerer ? 0 : 1;
  if (foe.hate < cost || (!loss && foe.spent + cost > adversary.might)) return { error: "hateLimit" };
  if (action.cancelBy && (!cost || loss)) return { error: "invalid" };
  const heroes: Record<string, Character> = {};
  const apply = (id: string, operation: Operation): string | null => {
    const hero = heroes[id] ?? party[id];
    if (!hero) return "invalid";
    const result = applyOperation(content, hero, operation, { combat: true });
    if ("error" in result) return result.error;
    heroes[id] = result.character;
    return null;
  };
  if (action.cancelBy) {
    const hero = party[action.cancelBy];
    if (!hero || !hero.virtues.some((virtue) => virtue.id === "might-of-the-firstborn") || hero.state.conditions.includes("daunted") || hero.state.conditions.includes("unconscious")) return { error: "notAllowed" };
    const error = apply(action.cancelBy, { type: "spendRoll", hope: 1, shadow: 0 });
    if (error) return { error };
  }
  const pay = () => {
    foe.roundHate ??= foe.hate;
    foe.hate -= cost;
    if (!loss) foe.spent += cost;
    foe.abilityUses = { ...foe.abilityUses, [key]: combat.round };
    if (free) combat.openingAbilities.push(action.abilityId);
    if (sorcerer) { foe.attacksUsed = (foe.attacksUsed ?? 0) + 1; foe.abilityUses["combat-sorcerer"] = combat.round; }
  };
  if (action.cancelBy || loss) {
    pay();
    consequences.finish();
    return { encounter: combat, heroes, name: ability?.name ?? action.abilityId, cancelled: Boolean(action.cancelBy) };
  }

  const ids = Object.keys(party).filter((id) => !party[id].retired && !party[id].succumbed && !encounter.escaped.includes(id));
  const close = ids.filter((id) => ["forward", "open", "defensive"].includes(party[id].state.stance));
  const one = action.targetId && ids.includes(action.targetId) ? [action.targetId] : [];
  const level = ability?.value === "moderate" || ability?.value === "grievous" ? ability.value : "severe";
  let operations: { id: string; operation: Operation }[] = [];
  let effect: EncounterAction | undefined;

  if (shadow || free || action.abilityId === "strike-fear" || action.abilityId.startsWith("dreadful-spells")) {
    const targets = shadow?.targets === "one" || (!shadow && action.abilityId.startsWith("dreadful-spells")) ? one : ids;
    if (!targets.length) return { error: "invalid" };
    const points = shadow?.points ?? (typeof ability?.value === "number" ? ability.value : free ? 3 : adversary.might);
    const source = shadow?.source ?? (action.abilityId.startsWith("dreadful-spells") ? "sorcery" : "dread");
    const onFail = shadow?.onFail ?? (action.abilityId === "dreadful-spells" ? "unconscious" : source === "dread" ? "daunted" : "");
    operations = targets.map((id) => ({ id, operation: { type: "queueTest", test: { kind: "shadow", source, points, onFail, from: foe.name,
      illFavoured: shadow?.illFavoured === "always" || (shadow?.illFavoured === "dark" && combat.light === "darkness"), blackBreath: shadow?.blackBreath, deadlyVoice: action.abilityId === "deadly-voice" } } }));
  } else if (["frost-breath", "drown", "foul-dust", "breath-of-smoke", "devilry-of-saruman"].includes(action.abilityId)) {
    const targets = ["frost-breath", "drown"].includes(action.abilityId) ? one : action.abilityId === "devilry-of-saruman" ? ids.filter((id) => party[id].state.stance !== "") : close;
    if (!targets.length || (action.abilityId === "devilry-of-saruman" && (!action.targetId || !foe.engaged.includes(action.targetId)))) return { error: "invalid" };
    const source = action.abilityId === "drown" ? "suffocation" : action.abilityId === "frost-breath" ? "cold" : action.abilityId === "foul-dust" ? "poison" : "fire";
    operations = targets.map((id) => ({ id, operation: consequences.injury(`injury:${id}`, party[id], source, action.abilityId === "devilry-of-saruman" ? id === action.targetId ? "grievous" : "severe" : level) }));
  } else if (drain) {
    if (!action.targetId || !party[action.targetId]?.state.conditions.includes("seized") || !foe.engaged.includes(action.targetId)) return { error: "invalid" };
    operations = [
      { id: action.targetId, operation: { type: "takeHit", damage: 0, test: { kind: "protection", injury: drain.injury, illFavoured: false, deadly: hasAbility(adversary, "deadly-wound"), poison: false, from: foe.name }, conditions: [] } },
      { id: action.targetId, operation: consequences.injury(`injury:${action.targetId}`, party[action.targetId], "poison", party[action.targetId].state.wounded ? "severe" : "moderate") },
    ];
  } else if (["deathless", "dwimmerlaik"].includes(action.abilityId)) effect = { type: "deathless", uid: foe.uid };
  else if (["yell-of-triumph", "howl-of-triumph"].includes(action.abilityId)) effect = { type: "yell", uid: foe.uid };
  else if (action.abilityId === "snake-like-speed") {
    if (foe.snakeLike) return { error: "notAllowed" };
    foe.snakeLike = true;
  } else return { error: "invalid" };

  for (const item of operations) {
    const error = apply(item.id, item.operation);
    if (error) return { error };
  }
  if (effect) {
    const result = applyEncounterAction(content, combat, effect);
    if ("error" in result) return result;
    combat = result.encounter;
  } else pay();
  consequences.finish();
  return { encounter: combat, heroes, name: ability?.name ?? action.abilityId, cancelled: false };
}
