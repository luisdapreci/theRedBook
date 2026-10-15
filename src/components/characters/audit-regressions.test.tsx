// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../../../messages/en.json";
import { getCoreContent } from "@/content";
import { instantiatePregen } from "@/content/pregens";
import { deriveStats } from "@/rules/character";
import { applyOperation } from "@/rules/operations";
import { DiceRoller } from "@/components/dice/dice-roller";
import { RecoveryPanel } from "./sheet-panels";
import { StriderPanel } from "./strider-panel";
import { TreasurePanel } from "./treasure-panel";
import { RollDialog } from "./roll-dialog";

const content = getCoreContent();
const hero = () => instantiatePregen("starter-drogo")!;
const wrap = (node: React.ReactNode) => <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">{node}</NextIntlClientProvider>;
afterEach(cleanup);

describe("production audit regressions", () => {
  it("previews zero Feat dice for Magical success on the dice page", () => {
    render(wrap(<DiceRoller />));
    fireEvent.click(screen.getByRole("switch", { name: "Magical success" }));
    expect(screen.getByRole("button", { name: /^Roll ·/ }).textContent).toContain("0d12");
  });

  it("does not treat false and undefined favour flags as two Feat dice", () => {
    const character = hero();
    character.favouredSkills = [];
    render(wrap(<RollDialog character={character} content={content} intent={{ request: { kind: "skill", skill: "healing" }, purpose: { kind: "firstAid" }, label: "First aid" }}
      onClose={vi.fn()} onRolled={vi.fn()} onOperation={vi.fn()} onWound={vi.fn()} />));
    expect(screen.getByText(/Feat \+/).textContent).toMatch(/^1 Feat \+/);
  });

  it("lets an attached hero close an old standalone phase without opening a company phase", () => {
    const opened = applyOperation(content, hero(), { type: "fellowshipPhase", shadowRemoved: 0, yule: false });
    if ("error" in opened) throw new Error(opened.error);
    const run = vi.fn();
    render(wrap(<RecoveryPanel character={opened.character} derived={deriveStats(content, opened.character)} content={content} busy={false} run={run} openRoll={vi.fn()} campaignManaged />));
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Apply phase" }).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "End Fellowship Phase" }));
    expect(run).toHaveBeenCalledWith({ type: "endFellowshipPhase", phaseId: opened.character.fellowship!.id });
  });

  it("explains and disables a second undertaking, without allowing a rules bypass", () => {
    const original = hero();
    original.adventurePoints = 10;
    original.treasure = 10;
    const opened = applyOperation(content, original, { type: "fellowshipPhase", shadowRemoved: 0, yule: true });
    if ("error" in opened) throw new Error(opened.error);
    const raised = applyOperation(content, opened.character, { type: "raiseHeir", name: "Heir", points: 1 });
    if ("error" in raised) throw new Error(raised.error);
    render(wrap(<RecoveryPanel character={raised.character} derived={deriveStats(content, raised.character)} content={content} busy={false} run={vi.fn()} openRoll={vi.fn()} />));
    fireEvent.change(screen.getByRole("combobox", { name: "New feature" }), { target: { value: "fair" } });
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Apply" }).disabled).toBe(true);
    expect(screen.getByText(/already chosen an undertaking/i)).toBeTruthy();
  });

  it("uses the recovery workflow instead of a disconnected solo phase selector", () => {
    const character = { ...hero(), striderMode: true };
    render(wrap(<StriderPanel character={character} content={content} busy={false} onOperation={vi.fn()} onAward={vi.fn()} />));
    expect(screen.queryByRole("combobox", { name: "Solo phase" })).toBeNull();
    expect(screen.getByRole("link", { name: "Manage Fellowship Phase" }).getAttribute("href")).toBe("#fellowship-recovery");
  });

  it("claims each generated hoard once and keeps server retries idempotent", () => {
    let character = hero();
    const run = vi.fn((operation) => {
      const result = applyOperation(content, character, operation);
      if ("error" in result) throw new Error(result.error);
      character = result.character;
    });
    const panel = () => wrap(<TreasurePanel character={character} derived={deriveStats(content, character)} content={content} busy={false} run={run} onCarried={vi.fn()} />);
    const view = render(panel());
    fireEvent.click(screen.getByRole("button", { name: "Roll the hoard" }));
    fireEvent.change(screen.getByRole("textbox", { name: "My share" }), { target: { value: "5" } });
    const before = character.treasure;
    fireEvent.click(screen.getByRole("button", { name: "Take my share" }));
    expect(character.treasure).toBe(before + 5);
    const operation = run.mock.calls[0][0];
    const retry = applyOperation(content, character, operation);
    expect("character" in retry && retry.character.treasure).toBe(before + 5);
    view.rerender(panel());
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Share collected" }).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Roll the hoard" }));
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Take my share" }).disabled).toBe(false);
  });
});
