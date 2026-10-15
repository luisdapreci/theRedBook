import { z } from "zod";
import type { Character } from "./character";
import { GANDALF, validFaces, type AskDice, type DiceRequest } from "./dice";
import { injuryFace, injuryNeedsWound, injuryOperation, rollWoundSeverity, woundDiceCount, woundFromDice, type InjuryLevel } from "./combat";
import { injuryLevelFor } from "./virtues";
import type { InjurySource, Operation } from "./operations";

export const physicalDiceSchema = z.record(z.string().min(1).max(160), z.array(z.number().int().min(1).max(12)).min(1).max(2))
  .refine((value) => Object.keys(value).length <= 200);
export type PhysicalDice = z.infer<typeof physicalDiceSchema>;

class MissingDice extends Error {
  constructor(readonly key: string, readonly request: DiceRequest) { super("Missing physical consequence dice"); }
}
class InvalidDice extends Error {}

/** Only pure consequence calculation runs while gathering dice; commits happen afterwards. */
export class ConsequenceDice {
  private used = new Set<string>();
  constructor(private readonly physical?: PhysicalDice) {}

  private take(key: string, count: number, label?: string): number[] {
    const faces = this.physical?.[key];
    if (!faces) throw new MissingDice(key, { feat: count, label });
    if (!validFaces(faces, count, 12) || this.used.has(key)) throw new InvalidDice("Invalid physical consequence dice");
    this.used.add(key);
    return faces;
  }

  wound(key: string, favoured = false, illFavoured = false, label?: string) {
    return this.physical === undefined ? rollWoundSeverity(favoured, illFavoured)
      : woundFromDice(this.take(key, woundDiceCount(favoured, illFavoured), label), favoured, illFavoured);
  }

  injury(key: string, hero: Character, source: InjurySource, level: InjuryLevel): Operation {
    if (this.physical === undefined) return injuryOperation(hero, source, level);
    const felt = injuryLevelFor(hero, source, level);
    if (!felt) return { type: "injury", source, level, roll: GANDALF };
    const roll = injuryFace(felt, this.take(key, felt === "severe" ? 1 : 2, hero.name));
    const severity = injuryNeedsWound(hero, source, roll)
      ? this.wound(`${key}.wound`, hero.virtues.some((v) => v.id === "tough-as-old-tree-roots"), false, hero.name) : undefined;
    return { type: "injury", source, level, roll, severity };
  }

  finish() {
    if (this.physical !== undefined && Object.keys(this.physical).some((key) => !this.used.has(key))) throw new InvalidDice("Unexpected physical consequence dice");
  }
}

export function validateConsequences<T>(resolve: () => T): T | { error: "invalid" } {
  try {
    return resolve();
  } catch (error) {
    if (error instanceof MissingDice || error instanceof InvalidDice) return { error: "invalid" };
    throw error;
  }
}

export async function collectConsequences(ask: AskDice, resolve: (dice: PhysicalDice) => unknown): Promise<PhysicalDice> {
  const dice: PhysicalDice = {};
  for (;;) {
    try {
      const result = resolve(dice);
      if (result && typeof result === "object" && "error" in result) throw new Error(`Cannot prepare physical consequences: ${String(result.error)}`);
      return dice;
    } catch (error) {
      if (!(error instanceof MissingDice)) throw error;
      dice[error.key] = (await ask(error.request)).featDice;
    }
  }
}
