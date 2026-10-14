import type { CoreContent } from "@/content/schemas";
import { COMBAT_PROFICIENCIES, skillAttribute, type SkillId } from "./constants";
import { deriveStats, resolveArmour, resolveAttackWeapon, resolveWeapon, type AttackMode, type Character, type Derived } from "./character";
import { EYE, GANDALF, type RollOptions, type RollResult } from "./dice";
import { activeCurses, carriedFamous, hasCurse, itemsInUse, type Artefact, type MagicalItem } from "./treasure";

export type ShadowSource = "dread" | "greed" | "sorcery" | "misdeed";

export type RollRequest =
  | { kind: "skill"; skill: SkillId; task?: string }
  | { kind: "valour" }
  | { kind: "wisdom" }
  | { kind: "shadow"; source: ShadowSource; spirit?: boolean; illFavoured?: boolean }
  | { kind: "protection"; injury: number; illFavoured?: boolean; weary?: boolean }
  | {
      kind: "attack";
      /** Ordinary weapon id or `famous:<uid>`. */
      weaponId: string;
      mode?: AttackMode;
      parry: number;
      twoHanded?: boolean;
      targetMight?: number;
      /** The target is one of the weapon's Bane creatures. */
      bane?: boolean;
      /** Strider Mode Skirmish stance: ranged attacks lose (1d). */
      skirmish?: boolean;
      escape?: boolean;
      /** Foes engaging the hero (Defensive stance penalty). */
      engagedBy?: number;
      /** Rally Comrades applies to this hero this round. */
      rallied?: boolean;
      /** The target readied Snake-like Speed. */
      snakeLike?: boolean;
      /** Encounter round: 0 = opening volleys (Forest Harrier). */
      round?: number;
      battle?: "advantage" | "remove";
      cleaving?: boolean;
    };

export type RollChoices = {
  supportId?: string;
  spendHope?: boolean;
  /** Invoking a Distinctive Feature (p. 67). */
  inspired?: boolean;
  supported?: boolean;
  /** The supporter's Fellowship Focus is this hero: (2d) instead of (1d) (p. 55). */
  supportedByFocus?: boolean;
  /** Strider Mode: journeying makes the Strider feature apply. */
  journeying?: boolean;
  /** A Darken item is revealed. */
  darkened?: boolean;
  /** The roll is made during a Council (Ill-omen). */
  council?: boolean;
  /** Combat advantage (+) or complication (−) dice (p. 101-102). */
  situation?: number;
  /** Council audience: Friendly +1d, Reluctant −1d (p. 106). */
  attitude?: number;
  /** Journey event on a road +1d, on hard terrain −1d (p. 113). */
  terrain?: number;
  /** Index into character.usefulItems. */
  usefulItem?: number;
  magical?: boolean;
  desperateCourage?: boolean;
  bonusDice?: number;
  penaltyDice?: number;
  /** In the Bree-land (Strange as News from Bree, errata p. 88): (1d) on INSIGHT and RIDDLE. */
  inBreeLand?: boolean;
  /** The hero sang a song successfully this venture. */
  songLifted?: boolean;
  /** Baruk Khâzad! (p. 82): Forward-stance attack Favoured, once per combat. */
  barukKhazad?: boolean;
  /** A limited Virtue that makes this roll Inspired. */
  inspiredBy?: "elbereth-gilthoniel" | "the-language-of-birds";
  /** Royalty Revealed (p. 89): the whole Company is Inspired this round. */
  royalty?: boolean;
  /** At night or underground (Dark for Dark Business, p. 83). */
  inDark?: boolean;
  /** In a forest (Tree-people, Shots in the Dark, Realms p. 127-129). */
  inForest?: boolean;
  /** At night (Shots in the Dark). */
  atNight?: boolean;
  /** Use a Mirror of Galadriel vision of the Gandalf rune (Realms p. 51). */
  mirrorRune?: boolean;
  /** Saruman's Voice of Wisdom: a Magical success bought with Fellowship on one of the Company's chosen Skills. */
  voiceOfWisdom?: boolean;
  favoured?: boolean;
  /** A Patron's advantage paid with Fellowship makes the roll Favoured (p. 52); holds the Patron's name. */
  patron?: string;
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
  /** Malice: Hope cannot be spent on this roll. */
  noHope: boolean;
  /** Situational options worth offering in the dialog. */
  offers: { journeying: boolean; darken: boolean; council: boolean };
};

const has = (c: Character, virtueId: string) => c.virtues.some((v) => v.id === virtueId);

/** A Great Bow among the weapons carried, ordinary or famous. */
const carriesGreatBow = (content: CoreContent, c: Character) =>
  [...c.gear.weapons, ...carriedFamous(c, "weapon").map((item) => `famous:${item.uid}`)].some(
    (ref) => resolveWeapon(content, c, ref)?.def.id === "great-bow",
  );

type Ctx = { notes: Note[]; ignoreConditions: boolean; item?: MagicalItem };

/** Carried artefacts blessing a skill (p. 161). */
export const blessingsFor = (c: Character, skill: SkillId) =>
  itemsInUse(c).filter((i): i is Artefact => i.kind === "artefact" && i.blessings.includes(skill));

function base(content: CoreContent, c: Character, d: Derived, req: RollRequest, ctx: Ctx): RollOptions {
  const notes = ctx.notes;
  const culture = content.cultures.find((x) => x.id === c.cultureId);
  const blessing = culture?.blessing.id;
  const favour = (code: string) => notes.push({ code: `favoured.${code}` });

  switch (req.kind) {
    case "skill": {
      const helm = req.task ? resolveArmour(content, c, "helm") : undefined;
      if (helm?.enchanted.includes("rune-scored-helm")) {
        ctx.ignoreConditions = true;
        ctx.item = helm.famous;
        notes.push({ code: "magical.runeScoredHelm" });
      }
      const favoured = c.favouredSkills.includes(req.skill);
      if (favoured) favour("skill");
      const o: RollOptions = { rating: c.skills[req.skill], tn: d.tn[skillAttribute(req.skill)], favoured };
      // A Blessing grants (2d); several items blessing the same skill don't stack.
      const blessed = blessingsFor(c, req.skill)[0];
      if (blessed) {
        o.bonusDice = 2;
        ctx.item = blessed;
        notes.push({ code: "bonus.blessing", params: { name: blessed.name } });
      }
      // Peoples of Wilderland p. 10: Hound of Mirkwood (AWARENESS, HUNTING) and Herbal Remedies (HEALING).
      const hound = (req.skill === "awareness" || req.skill === "hunting") && has(c, "hound-of-mirkwood") && !c.state.houndWounded;
      const herbs = req.skill === "healing" && has(c, "herbal-remedies");
      for (const [on, code] of [[hound, "hound"], [herbs, "herbalRemedies"]] as const) {
        if (!on) continue;
        o.bonusDice = (o.bonusDice ?? 0) + 1;
        notes.push({ code: `bonus.${code}` });
      }
      return o;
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
      if (req.illFavoured) {
        o.illFavoured = true;
        notes.push({ code: "illFavoured.fellAbility" });
      }
      o.bonusDice = bonus;
      return o;
    }
    case "protection": {
      const o: RollOptions = { rating: d.protection, tn: req.injury };
      if (has(c, "stone-hard") && !d.miserable) {
        o.favoured = true;
        favour("stoneHard");
      }
      // Furious (Peoples of Wilderland p. 2).
      if (blessing === "furious" && c.state.wounded && !o.favoured) {
        o.favoured = true;
        favour("furious");
      }
      const armourType = resolveArmour(content, c, "armour")?.def.type;
      if (has(c, "skin-coat") && (!armourType || armourType === "leather")) {
        o.bonusDice = 1;
        notes.push({ code: "bonus.skinCoat" });
      }
      let modifier = 0;
      for (const slot of ["armour", "helm"] as const) {
        const worn = resolveArmour(content, c, slot);
        if (!worn) continue;
        // Ancient Close Fitting: +3 or VALOUR (p. 165); Close-fitting: +2 (p. 79).
        if (worn.enchanted.includes("ancient-close-fitting")) modifier += Math.max(3, c.valour);
        else if (worn.rewards.includes("close-fitting")) modifier += 2;
        if (slot === "armour" && worn.enchanted.includes("rune-scored-armour")) {
          ctx.ignoreConditions = true;
          notes.push({ code: "magical.runeScoredArmour" });
        }
        if (worn.famous) ctx.item ??= worn.famous;
      }
      if (modifier) {
        o.modifier = modifier;
        notes.push({ code: "modifier.closeFitting", params: { value: modifier } });
      }
      if (req.illFavoured) {
        o.illFavoured = true;
        notes.push({ code: "illFavoured.horribleStrength" });
      }
      return o;
    }
    case "attack": {
      const resolved = resolveAttackWeapon(content, c, req.weaponId, req.mode);
      const weapon = resolved?.def;
      const o: RollOptions = { rating: 0, tn: d.tn.strength + req.parry };
      notes.push({ code: "attackTn", params: { strength: d.tn.strength, parry: req.parry } });
      if (!weapon) return o;
      if (weapon.proficiency === "brawling") {
        // p. 67: Brawling uses the highest Combat Proficiency and loses (1d), unless a Brother to Bears.
        o.rating = Math.max(...COMBAT_PROFICIENCIES.map((p) => c.proficiencies[p]));
        if (!has(c, "brother-to-bears")) {
          o.penaltyDice = 1;
          notes.push({ code: "penalty.brawling" });
        }
      } else {
        o.rating = c.proficiencies[weapon.proficiency];
      }
      if ((has(c, "dragon-slayer") && (req.targetMight ?? 1) >= 2) || (has(c, "sure-at-the-mark") && weapon.ranged)) {
        o.favoured = true;
        favour(has(c, "dragon-slayer") && (req.targetMight ?? 1) >= 2 ? "dragonSlayer" : "sureAtTheMark");
      }
      if (blessing === "furious" && c.state.wounded && !o.favoured) {
        o.favoured = true;
        favour("furious");
      }
      // Forest Harrier (Peoples of Wilderland p. 10): opening volleys and first-round close combat attacks.
      if (has(c, "forest-harrier") && (req.round === 0 || (req.round === 1 && !weapon.ranged)) && !o.favoured) {
        o.favoured = true;
        favour("forestHarrier");
      }
      // Strider Mode p. 15: ranged attacks in the Skirmish stance lose (1d).
      const stance = c.state.stance;
      if ((req.skirmish || stance === "skirmish") && weapon.ranged && !req.escape) {
        o.penaltyDice = (o.penaltyDice ?? 0) + 1;
        notes.push({ code: "penalty.skirmish" });
      }
      // p. 96: Forward gains (1d); Defensive loses (1d) per foe engaging the hero; Rearward is for ranged weapons.
      if (stance === "forward" && !weapon.ranged) {
        o.bonusDice = (o.bonusDice ?? 0) + 1;
        notes.push({ code: "bonus.forward" });
      }
      if (stance === "defensive" && !weapon.ranged && (req.engagedBy ?? 0) > 0) {
        o.penaltyDice = (o.penaltyDice ?? 0) + req.engagedBy!;
        notes.push({ code: "penalty.defensive", params: { dice: req.engagedBy! } });
      }
      if (stance === "rearward" && !weapon.ranged) notes.push({ code: "stance.rearwardRanged" });
      if (c.state.conditions.includes("seized") && weapon.proficiency !== "brawling") notes.push({ code: "condition.seized" });
      if (req.rallied) {
        o.bonusDice = (o.bonusDice ?? 0) + 1;
        notes.push({ code: "bonus.rally" });
      }
      if (c.state.attackBonus > 0) {
        o.bonusDice = (o.bonusDice ?? 0) + c.state.attackBonus;
        notes.push({ code: "bonus.prepared", params: { dice: c.state.attackBonus } });
      }
      if (req.snakeLike) {
        o.illFavoured = true;
        notes.push({ code: "illFavoured.snakeLike" });
      }
      if (resolved.enchanted.includes("rune-scored-weapon")) {
        ctx.ignoreConditions = true;
        notes.push({ code: "magical.runeScoredWeapon" });
      }
      if (resolved.famous) ctx.item = resolved.famous;
      return o;
    }
  }
}

export function buildRoll(content: CoreContent, c: Character, req: RollRequest, choices: RollChoices = {}): BuiltRoll {
  const d = deriveStats(content, c);
  const notes: Note[] = [];
  const ctx: Ctx = { notes, ignoreConditions: false };
  const o = base(content, c, d, req, ctx);
  let bonus = o.bonusDice ?? 0;
  let penalty = o.penaltyDice ?? 0;
  if (req.kind === "attack" && req.battle === "advantage") {
    bonus += 1;
    notes.push({ code: "bonus.advantage", params: { dice: 1 } });
  }

  // Rune-scored gear ignores Weary and Miserable for its own rolls (p. 166-167).
  o.weary = (req.kind === "protection" ? req.weary ?? d.weary : d.weary) && !ctx.ignoreConditions;
  o.miserable = d.miserable && !ctx.ignoreConditions;
  // Singing Songs (p. 123): a successful SONG roll ignores Weary for the venture.
  if (o.weary && choices.songLifted) {
    o.weary = false;
    notes.push({ code: "condition.songLifted" });
  }
  if (o.weary) notes.push({ code: "condition.weary" });
  if (o.miserable) notes.push({ code: "condition.miserable" });
  if (d.illFavoured) {
    o.illFavoured = true;
    notes.push({ code: "illFavoured.shadow" });
  }
  // Ill-luck (p. 168): an Eye is an automatic failure, as if Miserable.
  if (hasCurse(c, "ill-luck") && !o.miserable) {
    o.miserable = true;
    notes.push({ code: "curse.illLuck" });
  }

  let inspired = Boolean(choices.inspired);
  if (inspired) notes.push({ code: "inspired.feature" });
  if (has(c, "brave-at-a-pinch") && (d.miserable || d.weary || c.state.wounded)) {
    inspired = true;
    notes.push({ code: "inspired.braveAtAPinch" });
  }
  // Strider Mode p. 5: the Strider feature makes skill rolls Inspired while journeying.
  const canJourney = req.kind === "skill" && c.distinctiveFeatures.includes("strider");
  if (canJourney && choices.journeying && !inspired) {
    inspired = true;
    notes.push({ code: "inspired.strider" });
  }
  if (choices.inspiredBy && has(c, choices.inspiredBy) && !inspired) {
    inspired = true;
    notes.push({ code: choices.inspiredBy === "elbereth-gilthoniel" ? "inspired.elbereth" : "inspired.languageOfBirds" });
  }
  if (choices.royalty && !inspired) {
    inspired = true;
    notes.push({ code: "inspired.royaltyRevealed" });
  }
  if (choices.inDark && has(c, "dark-for-dark-business") && !inspired) {
    inspired = true;
    notes.push({ code: "inspired.darkForDarkBusiness" });
  }
  const combatRoll = req.kind === "attack" || (req.kind === "skill" && Boolean(req.task));
  if (combatRoll && (choices.inForest || choices.atNight) && has(c, "shots-in-the-dark") && !inspired) {
    inspired = true;
    notes.push({ code: "inspired.shotsInTheDark" });
  }
  // The Bow of the Galadhrim (Realms p. 129): (1d) on Prepare Shot with a Great Bow.
  const galadhrimBow = req.kind === "skill" && req.task === "prepareShot" && has(c, "bow-of-the-galadhrim") && carriesGreatBow(content, c);
  if (galadhrimBow) {
    bonus += 1;
    notes.push({ code: "bonus.bowOfTheGaladhrim" });
  }

  const usefulItems = req.kind === "skill" ? c.usefulItems.flatMap((u, i) => (u.skill === req.skill ? [i] : [])) : [];
  if (choices.usefulItem !== undefined && usefulItems.includes(choices.usefulItem)) {
    bonus += 1;
    notes.push({ code: "bonus.usefulItem", params: { name: c.usefulItems[choices.usefulItem].name } });
  }

  let magicalSource: string | undefined;
  if (req.kind === "skill") {
    const blessing = content.cultures.find((x) => x.id === c.cultureId)?.blessing.id;
    // Errata (p. 36): Elven-skill needs at least one rank in the Skill.
    if (blessing === "elven-skill" && !d.miserable && c.skills[req.skill] > 0) magicalSource = "elvenSkill";
    // Rivendell p. 10 (as revised in Realms of the Three Rings p. 124): any Skill roll.
    else if (blessing === "elven-wise") magicalSource = "elvenWise";
    // Realms p. 127: in a forest, or with a Skill that has a useful item.
    else if (blessing === "tree-people" && (choices.inForest || c.usefulItems.some((u) => u.skill === req.skill))) magicalSource = "treePeople";
    // Peoples of Wilderland p. 5: in a forest or at night.
    else if (blessing === "folk-of-the-dusk" && (choices.inForest || choices.atNight)) magicalSource = "folkOfTheDusk";
    else if (galadhrimBow) magicalSource = "bowOfTheGaladhrim";
    else if (c.virtues.some((v) => v.id === "broken-spells" && v.skills?.includes(req.skill))) magicalSource = "brokenSpells";
    else if (c.virtues.some((v) => v.id === "beorns-enchantment" && v.skills?.includes(req.skill))) magicalSource = "beornsEnchantment";
    else if (has(c, "natural-watchfulness") && ["awareness", "explore", "scan"].includes(req.skill)) magicalSource = "naturalWatchfulness";
    else if (has(c, "ways-of-the-wild") && ["explore", "hunting", "travel"].includes(req.skill)) magicalSource = "waysOfTheWild";
    // p. 161: a Blessing also allows a Magical success.
    else if (blessingsFor(c, req.skill).length > 0) magicalSource = "blessing";
  }
  const magical = Boolean(choices.magical && magicalSource);
  if (magical) notes.push({ code: `magical.${magicalSource}` });
  // Saruman's Voice of Wisdom (Hands of the White Wizard p. 10): paid with Fellowship, not Hope.
  const voice = req.kind === "skill" && Boolean(choices.voiceOfWisdom) && !magical;
  if (voice) notes.push({ code: "magical.voiceOfWisdom" });
  const mirrorRune = Boolean(choices.mirrorRune && c.state.mirror === "rune") && !magical;
  if (mirrorRune) notes.push({ code: "magical.mirrorRune" });
  // Skill of the Eldar (Rivendell p. 12): a 10 or a Gandalf rune on a Skill roll is a Magical success, for free.
  const eldar = req.kind === "skill" && !magical && has(c, "skill-of-the-eldar");
  if (eldar) notes.push({ code: "magical.skillOfTheEldar" });

  // Malice (p. 169): no Hope for bonus dice on rolls concerning the item; Daunted heroes (Strike Fear) neither.
  const malice = ctx.item?.curse?.active === true && ctx.item.curse.id === "malice";
  const daunted = c.state.conditions.includes("daunted");
  const noHope = malice || daunted;
  if (malice) notes.push({ code: "curse.malice", params: { name: ctx.item!.name } });
  if (daunted) notes.push({ code: "condition.daunted" });

  let hopeCost = magical ? 1 : 0;
  let shadowCost = 0;
  const spendHope = Boolean(choices.spendHope) && !noHope;
  if (spendHope) {
    hopeCost += 1;
    if (choices.desperateCourage && has(c, "desperate-courage")) {
      inspired = true;
      shadowCost += 1;
      notes.push({ code: "inspired.desperateCourage" });
    }
    notes.push({ code: inspired ? "bonus.hopeInspired" : "bonus.hope" });
  }
  const supported = req.kind === "skill" && Boolean(choices.supported || choices.supportedByFocus);
  if (supported && choices.supportedByFocus) {
    // p. 55: supporting your Fellowship Focus gives (2d) instead of (1d).
    bonus += 1;
    notes.push({ code: "bonus.supportedFocus" });
  } else if (supported) notes.push({ code: "bonus.supported" });

  const curses = activeCurses(c).map((x) => x.curse.id);
  const offers = { journeying: canJourney, darken: curses.includes("darken"), council: curses.includes("ill-omen") };
  if (offers.darken && choices.darkened) {
    penalty += 1;
    notes.push({ code: "penalty.darken" });
  }
  if (offers.council && choices.council) {
    penalty += 1;
    notes.push({ code: "penalty.illOmen" });
  }

  const straightFlight = req.kind === "attack" && resolveAttackWeapon(content, c, req.weaponId, req.mode)?.enchanted.includes("straight-flight");
  if (straightFlight && (choices.situation ?? 0) < 0) notes.push({ code: "magical.straightFlight" });
  const removeComplication = req.kind === "attack" && req.battle === "remove";
  if (choices.situation && !((straightFlight || removeComplication) && choices.situation < 0)) {
    if (choices.situation > 0) bonus += choices.situation;
    else penalty -= choices.situation;
    notes.push({ code: choices.situation > 0 ? "bonus.advantage" : "penalty.complication", params: { dice: Math.abs(choices.situation) } });
  }
  if (choices.attitude) {
    if (choices.attitude > 0) bonus += 1;
    else penalty += 1;
    notes.push({ code: choices.attitude > 0 ? "bonus.friendly" : "penalty.reluctant" });
  }
  if (choices.terrain) {
    if (choices.terrain > 0) bonus += 1;
    else penalty += 1;
    notes.push({ code: choices.terrain > 0 ? "bonus.road" : "penalty.hardTerrain" });
  }
  if (choices.inBreeLand && req.kind === "skill" && (req.skill === "insight" || req.skill === "riddle") && has(c, "strange-as-news-from-bree")) {
    bonus += 1;
    notes.push({ code: "bonus.breeLand" });
  }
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
  if (choices.patron) {
    o.favoured = true;
    notes.push({ code: "favoured.patron", params: { name: choices.patron } });
  }
  if (choices.barukKhazad && req.kind === "attack" && c.state.stance === "forward" && has(c, "baruk-khazad")) {
    o.favoured = true;
    notes.push({ code: "favoured.barukKhazad" });
  }
  if (choices.illFavoured) {
    o.illFavoured = true;
    notes.push({ code: "illFavoured.manual" });
  }
  if (choices.tn !== undefined) {
    o.tn = choices.tn;
    notes.push({ code: "tnOverride", params: { tn: choices.tn } });
  }
  const oneIsEleven = c.majorEvent?.id === "favoured-by-gandalf";
  if (oneIsEleven) notes.push({ code: "greyWizard" });

  return {
    options: {
      ...o,
      bonusDice: bonus,
      penaltyDice: penalty,
      spendHope,
      inspired,
      supported,
      magical: magical || voice,
      eldar,
      forceFeat: mirrorRune ? GANDALF : undefined,
      oneIsEleven,
    },
    notes,
    magicalSource,
    usefulItems,
    hopeCost,
    shadowCost,
    noHope,
    offers,
  };
}

export type AttackOutcome = {
  hit: boolean;
  damage: number;
  injury: number | null;
  piercingBlow: boolean;
  /** Feat value needed for a Piercing Blow (10, 9 with Keen, lower with Superior Keen). */
  piercingAt: number;
  /** Feat-die bonus per Success icon spent on Pierce (p. 99). */
  pierceStep: number;
  /** Extra Endurance loss per Success icon spent on Heavy Blow. */
  heavyBlow: number;
  /** Parry bonus per icon spent on Fend Off. */
  fendOff: number;
  /** Awakened Enchanted Rewards of a famous weapon, as reminders. */
  enchanted: string[];
};

// p. 98-99, Rewards p. 79 and Enchanted Rewards p. 165-167.
export function analyzeAttack(content: CoreContent, c: Character, weaponId: string, twoHanded: boolean, r: RollResult, bane = false, mode?: AttackMode): AttackOutcome {
  const resolved = resolveAttackWeapon(content, c, weaponId, mode);
  const weapon = resolved?.def;
  const rewards = resolved?.rewards ?? [];
  const enchanted = resolved?.enchanted ?? [];
  const craft = resolved?.famous?.craftsmanship;
  const dour = has(c, "dour-handed") ? 1 : 0;

  let piercingAt = rewards.includes("keen") ? 9 : 10;
  if (enchanted.includes("superior-keen")) piercingAt = Math.min(piercingAt, craft === "dwarven" ? 8 : bane ? Math.min(9, 10 - c.valour) : 9);

  let injuryBonus = rewards.includes("fell") ? 2 : 0;
  if (enchanted.includes("superior-fell")) injuryBonus += craft === "elven" ? 4 : bane ? Math.max(2, c.valour) : 2;
  let damageBonus = rewards.includes("grievous") ? 1 : 0;
  if (enchanted.includes("superior-grievous")) damageBonus += craft === "dwarven" ? 2 : bane ? Math.max(1, c.valour) : 1;

  const baseInjury = weapon ? (twoHanded && weapon.injury2h ? weapon.injury2h : weapon.injury) : null;
  // Brother to Bears (Peoples of Wilderland p. 4): unarmed attacks pierce on a Gandalf rune, Injury 12.
  const bear = weapon?.id === "unarmed" && !weapon.ranged && has(c, "brother-to-bears");
  const stone = (weapon?.id === "unarmed" || weapon?.id === "starter-thrown-rocks") && weapon.ranged && has(c, "sure-at-the-mark");
  const injury = bear || stone ? 12 + injuryBonus : baseInjury === null ? null : baseInjury + injuryBonus;
  const damage = (weapon?.damage ?? 1) + damageBonus;
  const proficiency = weapon?.proficiency;
  // Errata (p. 100): a Dagger can trigger Pierce as if it was a Sword.
  const pierceAs = weapon?.id === "dagger" ? "swords" : proficiency;
  const pierceStep = (pierceAs === "swords" ? 1 : pierceAs === "bows" ? 2 : pierceAs === "spears" ? 3 : 0) + (pierceAs && pierceAs !== "axes" && pierceAs !== "brawling" ? dour : 0);
  const isTwoHanded = weapon?.grip === "two-handed" || (weapon?.grip === "versatile" && twoHanded);
  const hit = Boolean(r.passed);
  const piercingBlow =
    hit && r.featKept !== EYE && (bear || stone ? r.featKept === GANDALF : !weapon?.noPiercingBlow && (r.featKept === GANDALF || r.featValue >= piercingAt));
  return {
    hit,
    damage,
    injury,
    piercingBlow,
    piercingAt,
    pierceStep,
    // Great Strength (Peoples of Wilderland p. 4): +2 STRENGTH on a Heavy Blow.
    heavyBlow: c.attributes.strength + (isTwoHanded ? 1 : 0) + dour + (has(c, "great-strength") ? 2 : 0),
    fendOff: weapon?.ranged ? 0 : proficiency === "spears" ? 3 : proficiency === "swords" ? 2 : 1,
    enchanted,
  };
}

export function pierceIconCost(outcome: AttackOutcome, result: RollResult): number | null {
  if (!outcome.hit || outcome.injury === null) return null;
  if (outcome.piercingBlow) return 0;
  if (result.featKept === EYE || result.featKept === GANDALF || result.featKept === null || outcome.pierceStep <= 0 || outcome.piercingAt > 10) return null;
  const cost = Math.max(1, Math.ceil((outcome.piercingAt - result.featValue) / outcome.pierceStep));
  return cost <= result.icons ? cost : null;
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
