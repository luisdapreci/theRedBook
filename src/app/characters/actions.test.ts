import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCoreContent } from "@/content";
import { createCharacter } from "@/rules/character";
import { awardPoints, createPregenCharacter, runCharacterOperation } from "./actions";
import { redirect } from "next/navigation";

const database = vi.hoisted(() => ({ from: vi.fn(), single: vi.fn(), update: vi.fn(), filter: vi.fn(), write: vi.fn(), insert: vi.fn(), auth: { getClaims: vi.fn() } }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => database }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const heroId = "11111111-2222-4333-8444-555555555555";
const hero = createCharacter(getCoreContent(), {
  name: "Concurrency test", cultureId: "hobbits", attributeSet: 0, cultureFavouredSkill: "stealth",
  cultureProficiency: "bows", extraProficiency: "swords", distinctiveFeatures: ["merry", "rustic"],
  callingId: "warden", callingFavouredSkills: ["healing", "insight"], skillRaises: {}, proficiencyRaises: {},
  weapons: ["bow"], armour: null, helm: false, shield: null, usefulItems: [],
  virtue: { id: "confidence" }, reward: { id: "keen", target: "bow" },
});

beforeEach(() => {
  vi.resetAllMocks();
  const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), single: database.single, update: database.update, insert: database.insert };
  const write = { eq: database.filter, then: (resolve: (value: unknown) => unknown) => Promise.resolve(database.write()).then(resolve) };
  database.from.mockReturnValue(query);
  database.insert.mockReturnValue(query);
  database.auth.getClaims.mockResolvedValue({ data: { claims: { sub: heroId } }, error: null });
  database.update.mockReturnValue(write);
  database.filter.mockReturnValue(write);
  database.single.mockResolvedValue({ data: { data: hero, updated_at: "version-1" }, error: null });
  database.write.mockReturnValue({ error: null, count: 1 });
});

describe("character mutation concurrency", () => {
  it("creates only a source-locked pregen for an authenticated owner", async () => {
    database.single.mockResolvedValue({ data: { id: heroId }, error: null });
    await createPregenCharacter("starter-drogo");
    expect(database.insert).toHaveBeenCalledWith({ data: expect.objectContaining({ name: "Drogo Baggins", tnBase: 18, striderMode: false, callingId: "", state: expect.objectContaining({ endurance: 21, hope: 18 }) }) });
    expect(redirect).toHaveBeenCalledWith(`/characters/${heroId}`);
  });

  it("rejects unknown templates, injected character data and unauthenticated pregen creation", async () => {
    expect(await createPregenCharacter("unknown-template")).toEqual({ ok: false });
    expect(await createPregenCharacter({ id: "starter-drogo", state: { hope: 999 } })).toEqual({ ok: false });
    database.auth.getClaims.mockResolvedValue({ data: { claims: null }, error: null });
    expect(await createPregenCharacter("starter-drogo")).toEqual({ ok: false });
    expect(database.insert).not.toHaveBeenCalled();
  });

  it("recomputes against fresh character data after another writer wins", async () => {
    database.single.mockResolvedValueOnce({ data: { data: hero, updated_at: "version-1" }, error: null })
      .mockResolvedValueOnce({ data: { data: { ...hero, skillPoints: 4, state: { ...hero.state, endurance: 2 } }, updated_at: "version-2" }, error: null });
    database.write.mockReturnValueOnce({ error: null, count: 0 }).mockReturnValueOnce({ error: null, count: 1 });
    const result = await awardPoints(heroId, { skill: 1, adventure: 0 });
    expect(result.ok).toBe(true);
    expect(result.character?.skillPoints).toBe(5);
    expect(result.character?.state.endurance).toBe(2);
    expect(database.filter).toHaveBeenCalledWith("updated_at", "version-1");
    expect(database.filter).toHaveBeenCalledWith("updated_at", "version-2");
  });

  it("bounds retries and does not report uncommitted operation events", async () => {
    database.write.mockReturnValue({ error: null, count: 0 });
    const result = await runCharacterOperation(heroId, { type: "gainShadow", points: 1 });
    expect(result).toMatchObject({ ok: false, events: [], character: undefined });
    expect(database.update).toHaveBeenCalledTimes(3);
  });

  it("stops on a database error without reporting success or effects", async () => {
    database.write.mockReturnValue({ error: { message: "write rejected" }, count: null });
    const result = await runCharacterOperation(heroId, { type: "gainShadow", points: 1 });
    expect(result).toMatchObject({ ok: false, events: [], character: undefined });
    expect(database.update).toHaveBeenCalledTimes(1);
  });
});