// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../../../messages/en.json";
import { getCoreContent } from "@/content";
import { createCharacter, type Character } from "@/rules/character";
import { applyOperation } from "@/rules/operations";
import { CharacterSheet } from "./character-sheet";

const content = getCoreContent();
let stored: Character;

vi.mock("@/app/characters/actions", () => ({
  updateCharacterState: vi.fn(async () => ({ ok: true })),
  deleteCharacter: vi.fn(),
  awardPoints: vi.fn(),
  advanceCharacter: vi.fn(),
  runCharacterOperation: vi.fn(async (_id: string, op: never) => {
    const out = applyOperation(content, stored, op);
    if ("error" in out) return { ok: false, error: out.error, events: [] };
    stored = out.character;
    return { ok: true, events: out.events, character: out.character };
  }),
}));

afterEach(cleanup);

function setup() {
  stored = createCharacter(content, {
    name: "Bell",
    cultureId: "hobbits",
    attributeSet: 0,
    cultureFavouredSkill: "stealth",
    cultureProficiency: "bows",
    extraProficiency: "swords",
    distinctiveFeatures: ["merry", "rustic"],
    callingId: "warden",
    callingFavouredSkills: ["healing", "insight"],
    skillRaises: {},
    proficiencyRaises: {},
    weapons: ["bow", "short-sword"],
    armour: "leather-shirt",
    helm: false,
    shield: null,
    usefulItems: [{ name: "Pipe", skill: "insight" }],
    virtue: { id: "confidence" },
    reward: { id: "keen", target: "bow" },
  });
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <CharacterSheet id="00000000-0000-0000-0000-000000000000" initial={stored} content={content} />
    </NextIntlClientProvider>,
  );
}

describe("character sheet interactions", () => {
  it("opens a skill roll, explains modifiers and rolls", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: /Insight/ }));
    const dialog = screen.getByRole("dialog", { name: "Insight" });
    expect(within(dialog).getByText("Favoured skill")).toBeTruthy();
    fireEvent.change(within(dialog).getByRole("combobox"), { target: { value: "0" } });
    expect(within(dialog).getByText("Pipe: +1d")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Roll" }));
    expect(within(dialog).getByText(/Total:/)).toBeTruthy();
  });

  it("spends Hope through the roll dialog", async () => {
    setup();
    const hopeBefore = stored.state.hope;
    fireEvent.click(screen.getByRole("button", { name: /Lore/ }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /Spend Hope/ }));
    expect(within(dialog).getByText("Hope: +1d")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Roll" }));
    await waitFor(() => expect(stored.state.hope).toBe(hopeBefore - 1));
  });

  it("takes a wound and shows the outcome", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Take a Wound" }));
    await waitFor(() => expect(stored.state.wounded).toBe(true));
    expect(await screen.findByRole("status")).toBeTruthy();
  });

  it("applies a short rest", async () => {
    setup();
    stored.state.endurance = 3;
    cleanup();
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <CharacterSheet id="00000000-0000-0000-0000-000000000000" initial={stored} content={content} />
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Short rest" }));
    await waitFor(() => expect(stored.state.endurance).toBe(3 + stored.attributes.strength));
    expect(await screen.findByText(/Recovered 3 Endurance/)).toBeTruthy();
  });

  it("runs an attack roll with the attack outcome panel", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Attack" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/TN = STRENGTH TN/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Roll" }));
    expect(within(dialog).getByText(/Hit:|Miss\./)).toBeTruthy();
  });
});
