import { z } from "zod";
import type { CoreContent } from "@/content/schemas";
import { SKILLS, type SkillId } from "./constants";
import { deriveStats, type Character } from "./character";

const skillId = z.enum(SKILLS as [SkillId, ...SkillId[]]);
const small = z.number().int().min(0).max(30);

export const operationSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("shortRest") }),
  z.object({ type: z.literal("prolongedRest"), safe: z.boolean().default(false) }),
  z.object({ type: z.literal("fellowshipPhase"), shadowRemoved: z.number().int().min(0).max(3), yule: z.boolean() }),
  z.object({ type: z.literal("gainShadow"), points: small, scars: z.number().int().min(0).max(1).default(0) }),
  z.object({ type: z.literal("hardenWill") }),
  z.object({ type: z.literal("boutOfMadness") }),
  z.object({
    type: z.literal("wound"),
    severity: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("moderate") }),
      z.object({ kind: z.literal("severe"), days: z.number().int().min(1).max(10) }),
      z.object({ kind: z.literal("grievous") }),
    ]),
  }),
  z.object({ type: z.literal("firstAid"), days: small }),
  z.object({ type: z.literal("saveFromDying") }),
  z.object({ type: z.literal("healWound") }),
  z.object({ type: z.literal("spendRoll"), hope: small, shadow: small }),
  z.object({ type: z.literal("arrival"), travelReduction: small }),
  z.object({
    type: z.literal("details"),
    patch: z
      .object({
        name: z.string().trim().min(1).max(60),
        age: z.number().int().min(1).max(999).nullable(),
        treasure: z.number().int().min(0).max(100000),
        notes: z.string().max(5000),
        travellingGear: z.string().max(2000),
        fellowshipFocus: z.string().max(80),
        journeyRole: z.enum(["", "guide", "hunter", "look-out", "scout"]),
        usefulItems: z.array(z.object({ name: z.string().trim().min(1).max(80), skill: skillId })).max(12),
      })
      .partial(),
  }),
]);

export type Operation = z.infer<typeof operationSchema>;
export type OperationResult = { character: Character; events: { code: string; params?: Record<string, string | number> }[] } | { error: string };

const has = (c: Character, id: string) => c.virtues.some((v) => v.id === id);

export function applyOperation(content: CoreContent, input: Character, op: Operation): OperationResult {
  const c: Character = structuredClone(input);
  const d = deriveStats(content, c);
  const events: { code: string; params?: Record<string, string | number> }[] = [];
  const culture = content.cultures.find((x) => x.id === c.cultureId);
  const smoking = has(c, "the-art-of-smoking");
  // Tough as Old Tree-roots doubles STRENGTH for resting recovery (p. 86).
  const restStrength = c.attributes.strength * (has(c, "tough-as-old-tree-roots") ? 2 : 1);

  const gainHope = (n: number, max = d.maxHope) => {
    if (n <= 0) return;
    const before = c.state.hope;
    // The Art of Smoking: +1 whenever Hope is regained (p. 88).
    c.state.hope = Math.min(max, c.state.hope + n + (smoking ? 1 : 0));
    if (c.state.hope > before) events.push({ code: "hopeRegained", params: { points: c.state.hope - before } });
  };

  const prolonged = (safe: boolean) => {
    const before = c.state.endurance;
    // p. 71: all Endurance, or STRENGTH if Wounded; one Hope if at zero.
    c.state.endurance = c.state.wounded ? Math.min(d.maxEndurance, c.state.endurance + restStrength) : d.maxEndurance;
    events.push({ code: "enduranceRecovered", params: { points: c.state.endurance - before } });
    if (c.state.hope === 0) gainHope(1);
    // p. 246: remaining Fatigue drops by 1 per Prolonged Rest in a safe refuge.
    if (safe && c.state.fatigue > 0) {
      c.state.fatigue -= 1;
      events.push({ code: "fatigueRecovered", params: { points: 1 } });
    }
  };

  switch (op.type) {
    case "shortRest": {
      if (has(c, "elvish-dreams")) {
        events.push({ code: "elvishDreams" });
        prolonged(false);
        break;
      }
      const before = c.state.endurance;
      // p. 71: STRENGTH Endurance, nothing if Wounded. Cram adds WISDOM (p. 81).
      const gain = c.state.wounded ? 0 : restStrength + (has(c, "cram") ? c.wisdom : 0);
      c.state.endurance = Math.min(d.maxEndurance, c.state.endurance + gain);
      events.push({ code: "enduranceRecovered", params: { points: c.state.endurance - before } });
      break;
    }
    case "prolongedRest":
      prolonged(op.safe);
      break;
    case "fellowshipPhase": {
      // p. 119: recover HEART Hope (all at Yule); Rangers at most half HEART (p. 42).
      if (op.yule) gainHope(d.maxHope - c.state.hope);
      else {
        const heart = c.attributes.heart;
        gainHope(culture?.limitations.some((l) => l.id === "allegiance-of-the-dunedain") ? Math.ceil(heart / 2) : heart);
      }
      // Elves remove at most 1 Shadow (The Long Defeat, p. 36).
      const cap = culture?.limitations.some((l) => l.id === "the-long-defeat") ? 1 : 3;
      const removed = Math.min(c.state.shadow, op.shadowRemoved, cap);
      c.state.shadow -= removed;
      if (removed) events.push({ code: "shadowRemoved", params: { points: removed } });
      // Weeks pass: Endurance, Fatigue and injuries mend.
      c.state.endurance = d.maxEndurance;
      c.state.fatigue = 0;
      c.state.wounded = false;
      c.state.injury = "";
      c.state.injuryDays = 0;
      c.state.firstAidUsed = false;
      if (op.yule) {
        c.skillPoints += c.attributes.wits;
        events.push({ code: "yuleSkillPoints", params: { points: c.attributes.wits } });
      }
      break;
    }
    case "gainShadow": {
      // p. 137: Shadow cannot exceed maximum Hope.
      const room = Math.max(0, d.maxHope - d.totalShadow);
      const scars = Math.min(op.scars, room);
      const points = Math.min(op.points, room - scars);
      c.state.shadow += points;
      c.state.shadowScars += scars;
      events.push({ code: "shadowGained", params: { points: points + scars } });
      if (deriveStats(content, c).illFavoured) events.push({ code: "boutOfMadnessLooms" });
      break;
    }
    case "hardenWill": {
      if (c.state.shadow === 0 || d.illFavoured) return { error: "cannotHardenWill" };
      c.state.shadow = 0;
      c.state.shadowScars += 1;
      events.push({ code: "willHardened" });
      break;
    }
    case "boutOfMadness": {
      if (!d.illFavoured) return { error: "noMadness" };
      const calling = content.callings.find((x) => x.id === c.callingId);
      c.state.shadow = 0;
      const next = calling?.flaws[c.flaws.length];
      if (next) {
        c.flaws.push(next.id);
        events.push({ code: "flawGained", params: { name: next.name } });
      } else {
        // p. 140: a fifth step means succumbing to the Shadow.
        c.succumbed = true;
        events.push({ code: "succumbed" });
      }
      break;
    }
    case "wound": {
      if (c.state.wounded || op.severity.kind === "grievous") {
        // p. 101: a second Wound or a Grievous Injury leaves the hero Dying at zero Endurance.
        c.state.endurance = 0;
        c.state.dying = true;
        c.state.wounded = true;
        events.push({ code: "dying" });
        break;
      }
      c.state.wounded = true;
      c.state.firstAidUsed = false;
      if (op.severity.kind === "moderate") {
        c.state.injury = "moderate";
        c.state.injuryDays = 0;
        events.push({ code: "moderateInjury" });
      } else {
        c.state.injury = "severe";
        c.state.injuryDays = op.severity.days;
        events.push({ code: "severeInjury", params: { days: op.severity.days } });
      }
      break;
    }
    case "firstAid": {
      if (c.state.firstAidUsed || c.state.injuryDays === 0) return { error: "firstAidNotPossible" };
      if (op.days > 0) {
        c.state.injuryDays = Math.max(1, c.state.injuryDays - op.days);
        c.state.firstAidUsed = true;
        events.push({ code: "firstAid", params: { days: c.state.injuryDays } });
      }
      break;
    }
    case "saveFromDying": {
      if (!c.state.dying) return { error: "notDying" };
      // p. 101: back at 1 Endurance; if Wounded, +10 days to mend.
      c.state.dying = false;
      c.state.endurance = Math.max(1, c.state.endurance);
      if (c.state.wounded) {
        c.state.injury = "severe";
        c.state.injuryDays += 10;
      }
      events.push({ code: "savedFromDying" });
      break;
    }
    case "healWound": {
      c.state.wounded = false;
      c.state.injury = "";
      c.state.injuryDays = 0;
      c.state.firstAidUsed = false;
      events.push({ code: "woundHealed" });
      break;
    }
    case "spendRoll": {
      if (op.hope > c.state.hope) return { error: "notEnoughHope" };
      c.state.hope -= op.hope;
      if (op.shadow) {
        const room = Math.max(0, d.maxHope - d.totalShadow);
        c.state.shadow += Math.min(op.shadow, room);
      }
      break;
    }
    case "arrival": {
      // p. 246: mount Vigour, then a TRAVEL roll (1 + icons) reduce Fatigue.
      const before = c.state.fatigue;
      c.state.fatigue = Math.max(0, c.state.fatigue - d.mountVigour - op.travelReduction);
      events.push({ code: "fatigueRecovered", params: { points: before - c.state.fatigue } });
      break;
    }
    case "details": {
      const { age, ...rest } = op.patch;
      Object.assign(c, rest);
      if (age !== undefined) c.age = age ?? undefined;
      break;
    }
  }
  return { character: c, events };
}
