import type { Culture, RollTable, Tables } from "@/content/schemas";
import { cryptoRng, enterTest, EYE, GANDALF, rollTest, SUCCESS_ICON, type AskDice, type FeatFace, type Rng } from "./dice";

type FeatColumn<T> = { gandalf: T; rows: T[]; eye: T };

export const featEntry = <T>(col: FeatColumn<T>, face: FeatFace): T => (face === GANDALF ? col.gandalf : face === EYE ? col.eye : col.rows[face - 1]);
export const rollFeat = (rng: Rng = cryptoRng) => (Math.floor(rng() * 12) + 1) as FeatFace;
const rollSuccess = (rng: Rng) => Math.floor(rng() * 6) + 1;
const pick = <T>(list: readonly T[], rng: Rng) => list[Math.floor(rng() * list.length)];

// ---- Book tables ----

/** The row of a table matching a die result (Feat die: 11 = Eye, 12 = Gandalf rune). */
export function tableRow(table: Pick<RollTable, "rows">, value: number): RollTable["rows"][number] | undefined {
  return table.rows.find((r) => {
    if (r.roll === "eye") return value === EYE;
    if (r.roll === "gandalf") return value === GANDALF;
    const [lo, hi = lo] = r.roll.split("-").map(Number);
    return value >= lo && value <= hi;
  });
}

/** Faces a table must cover exactly once. */
export const tableFaces = (die: RollTable["die"]) => (die === "feat" ? Array.from({ length: 12 }, (_, i) => i + 1) : [1, 2, 3, 4, 5, 6]);

/** Rolls a table; Feat die tables may be Favoured or Ill-favoured (keep the better or worse of two, for a hero). */
export function rollTable(table: RollTable, mode: "normal" | "favoured" | "ill-favoured" = "normal", rng: Rng = cryptoRng) {
  if (table.die === "success") {
    const value = rollSuccess(rng);
    return { value, row: tableRow(table, value) };
  }

  const value = mode === "normal" ? rollFeat(rng) : rollTest({ rating: 0, favoured: mode === "favoured", illFavoured: mode === "ill-favoured" }, rng).featKept!;
  return { value, row: tableRow(table, value) };
}

export async function enterTable(table: RollTable, mode: "normal" | "favoured" | "ill-favoured", ask: AskDice) {
  const value = table.die === "success"
    ? (await ask({ success: 1, label: table.name })).successDice[0]
    : (await enterTest({ rating: 0, favoured: mode === "favoured", illFavoured: mode === "ill-favoured" }, (request) => ask({ ...request, label: table.name }))).featKept!;
  const row = tableRow(table, value);
  if (!row) throw new RangeError("No table row for entered dice");
  return { value, row };
}

// ---- Roll odds ----

export type OddsInput = { dice: number; tn: number; favoured?: boolean; illFavoured?: boolean; weary?: boolean; miserable?: boolean };
export type Odds = { success: number; great: number; extraordinary: number };

/** Feat die faces with their probability, after keeping the best (Favoured) or worst (Ill-favoured) of two. */
function featDistribution(favoured: boolean, illFavoured: boolean): Map<FeatFace, number> {
  // Rank for a hero: the rune is best, then 10 down to 1, the Eye is worst.
  const rank = (f: FeatFace) => (f === GANDALF ? 12 : f === EYE ? 0 : f);
  const faces = Array.from({ length: 12 }, (_, i) => (i + 1) as FeatFace);
  const dist = new Map<FeatFace, number>();
  const mode = favoured === illFavoured ? "single" : favoured ? "best" : "worst";
  if (mode === "single") for (const f of faces) dist.set(f, 1 / 12);
  else
    for (const a of faces)
      for (const b of faces) {
        const kept = (mode === "best" ? rank(a) >= rank(b) : rank(a) <= rank(b)) ? a : b;
        dist.set(kept, (dist.get(kept) ?? 0) + 1 / 144);
      }
  return dist;
}

/** Joint distribution of Success dice total and icons; Weary turns 1-3 into 0 (p. 22). */
function successDistribution(dice: number, weary: boolean): Map<string, number> {
  let dist = new Map<string, number>([["0:0", 1]]);
  for (let i = 0; i < dice; i++) {
    const next = new Map<string, number>();
    for (const [key, p] of dist) {
      const [sum, icons] = key.split(":").map(Number);
      for (let face = 1; face <= 6; face++) {
        const value = weary && face <= 3 ? 0 : face;
        const k = `${sum + value}:${icons + (face === SUCCESS_ICON ? 1 : 0)}`;
        next.set(k, (next.get(k) ?? 0) + p / 6);
      }
    }
    dist = next;
  }
  return dist;
}

/** Exact chance of success, and of a great (1+ icon) or extraordinary (2+ icons) success, for a hero's roll. */
export function rollOdds(o: OddsInput): Odds {
  const feat = featDistribution(Boolean(o.favoured), Boolean(o.illFavoured));
  const successes = successDistribution(o.dice, Boolean(o.weary));
  const out: Odds = { success: 0, great: 0, extraordinary: 0 };
  for (const [face, pf] of feat) {
    if (face === EYE && o.miserable) continue;
    const value = face === EYE ? 0 : face === GANDALF ? 0 : face;
    for (const [key, ps] of successes) {
      const [sum, icons] = key.split(":").map(Number);
      if (face !== GANDALF && value + sum < o.tn) continue;
      const p = pf * ps;
      out.success += p;
      if (icons >= 1) out.great += p;
      if (icons >= 2) out.extraordinary += p;
    }
  }
  return out;
}

// ---- Names ----

export function randomName(culture: Culture, gender: "male" | "female", rng: Rng = cryptoRng): string {
  const first = pick(culture.names[gender], rng);
  const family = culture.names.family?.length ? ` ${pick(culture.names.family, rng)}` : "";
  return first + family;
}

// ---- Nameless Things (p. 232-237, errata tables) ----

export type NamelessThing = {
  name: string;
  description: string;
  before: string;
  first: string;
  stats: Tables["namelessThing"]["stats"]["eye"];
  attacks: { name: string; rating: number; damage: number; injury: number; special: string }[];
  abilities: string[];
};

export function generateNamelessThing(t: Tables["namelessThing"], rng: Rng = cryptoRng): NamelessThing {
  const stats = featEntry(t.stats, rollFeat(rng));
  // Roll twice for primary and secondary attacks, keeping two different forms.
  const first = rollSuccess(rng) - 1;
  let second = rollSuccess(rng) - 1;
  for (let i = 0; i < 20 && t.attacks[second].name === t.attacks[first].name; i++) second = rollSuccess(rng) - 1;
  const abilities: string[] = [];
  for (let i = 0; i < 200 && abilities.length < stats.abilities; i++) {
    const a = featEntry(t.abilities, rollFeat(rng));
    if (!abilities.includes(a) && !t.always.includes(a)) abilities.push(a);
  }

  const name = rollFeat(rng);
  const where = rollSuccess(rng);
  const by = rollSuccess(rng);
  const shape = rollFeat(rng);
  const detail = rollSuccess(rng);
  return finishThing(t, stats, [first, second], abilities, [name, shape, rollFeat(rng), rollFeat(rng)], [where, by, detail]);
}

function finishThing(t: Tables["namelessThing"], stats: NamelessThing["stats"], attacks: number[], abilities: string[], feat: number[], success: number[]): NamelessThing {
  return {
    name: `${featEntry(t.names, feat[0])} ${t.where[success[0] - 1]}, ${t.by[success[1] - 1]}`,
    description: `${featEntry(t.shapes, feat[1])}, ${t.details[success[2] - 1]}`,
    before: featEntry(t.before, feat[2]), first: featEntry(t.first, feat[3]), stats,
    attacks: attacks.map((i) => ({ name: t.attacks[i].name, rating: stats.proficiency, damage: stats.level + t.attacks[i].damage, injury: t.attacks[i].injury, special: t.attacks[i].special })),
    abilities: [...abilities, ...t.always],
  };
}

export async function enterNamelessThing(t: Tables["namelessThing"], ask: AskDice): Promise<NamelessThing> {
  const stats = featEntry(t.stats, (await ask({ feat: 1 })).featDice[0]);
  const first = (await ask({ success: 1 })).successDice[0] - 1;
  let second = (await ask({ success: 1 })).successDice[0] - 1;
  while (t.attacks[second].name === t.attacks[first].name) second = (await ask({ success: 1, duplicate: true })).successDice[0] - 1;
  const abilities: string[] = [];
  let duplicate = false;
  while (abilities.length < stats.abilities) {
    const ability: string = featEntry(t.abilities, (await ask({ feat: 1, duplicate })).featDice[0]);
    duplicate = abilities.includes(ability) || t.always.includes(ability);
    if (!duplicate) abilities.push(ability);
  }
  const description = await ask({ feat: 4, success: 3 });
  return finishThing(t, stats, [first, second], abilities, description.featDice, description.successDice);
}
