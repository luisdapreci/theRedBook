import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCoreContent } from "@/content";
import { createCharacter } from "@/rules/character";
import CharacterPage, { generateMetadata } from "./page";

const database = vi.hoisted(() => ({ from: vi.fn(), character: vi.fn(), memberships: vi.fn(), getClaims: vi.fn(), eq: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from: database.from, auth: { getClaims: database.getClaims } }) }));
vi.mock("@/components/app-header", () => ({ AppHeader: () => null }));
vi.mock("@/components/characters/character-sheet", () => ({ CharacterSheet: () => null }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("next-intl/server", () => ({ getTranslations: async () => () => "Characters" }));

const id = "11111111-2222-4333-8444-555555555555";
const hero = createCharacter(getCoreContent(), {
  name: "Loading test", cultureId: "hobbits", attributeSet: 0, cultureFavouredSkill: "stealth",
  cultureProficiency: "bows", extraProficiency: "swords", distinctiveFeatures: ["merry", "rustic"],
  callingId: "warden", callingFavouredSkills: ["healing", "insight"], skillRaises: {}, proficiencyRaises: {},
  weapons: ["bow"], armour: null, helm: false, shield: null, usefulItems: [],
  virtue: { id: "confidence" }, reward: { id: "keen", target: "bow" },
});
const props = (value = id) => ({ params: Promise.resolve({ id: value }), searchParams: Promise.resolve({}) });

beforeEach(() => {
  vi.clearAllMocks();
  database.character.mockResolvedValue({ data: { id, data: hero } });
  database.memberships.mockResolvedValue({ data: [{ campaign_id: "campaign-id" }] });
  database.getClaims.mockResolvedValue({ data: { claims: { sub: "user-id" } } });
  database.from.mockImplementation((table: string) => {
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn((...args: unknown[]) => { database.eq(...args); return query; }),
      maybeSingle: database.character,
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(table === "campaign_members" ? database.memberships() : database.character()).then(resolve),
    };
    return query;
  });
});

describe("character page loading", () => {
  it("loads the title and page with user-scoped campaign membership", async () => {
    expect(await generateMetadata(props())).toEqual({ title: hero.name });
    const page = await CharacterPage(props());
    expect(page.props.children[1].props.children.props).toMatchObject({
      id, initial: hero, campaignIds: ["campaign-id"],
    });
    expect(database.eq).toHaveBeenCalledWith("character_id", id);
    expect(database.eq).toHaveBeenCalledWith("user_id", "user-id");
  });

  it("starts claims verification before the character query finishes", async () => {
    const pending = Promise.withResolvers<{ data: { id: string; data: typeof hero } }>();
    database.character.mockReturnValue(pending.promise);
    const page = CharacterPage(props());
    try {
      await vi.waitFor(() => expect(database.character).toHaveBeenCalled());
      expect(database.getClaims).toHaveBeenCalledTimes(1);
      expect(database.memberships).not.toHaveBeenCalled();
    } finally {
      pending.resolve({ data: { id, data: hero } });
      await page;
    }
  });

  it("does not fetch invalid IDs and preserves missing-character handling", async () => {
    await expect(CharacterPage(props("invalid"))).rejects.toThrow("NOT_FOUND");
    expect(database.from).not.toHaveBeenCalled();
    database.character.mockResolvedValue({ data: null });
    await expect(CharacterPage(props())).rejects.toThrow("NOT_FOUND");
    expect(await generateMetadata(props())).toEqual({ title: "Characters" });
    expect(database.memberships).not.toHaveBeenCalled();
  });
});
