// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../../../messages/en.json";
import { getCoreContent, getTables } from "@/content";
import { createCharacter } from "@/rules/character";
import { woundFromDice } from "@/rules/combat";
import { tableRow } from "@/rules/tools";
import { RollDialog } from "@/components/characters/roll-dialog";
import { Toolbox } from "@/components/tools/toolbox";

const content = getCoreContent();
beforeEach(() => {
  localStorage.setItem("dice.mode", "physical");
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value() { this.setAttribute("open", ""); } },
    close: { configurable: true, value() { this.removeAttribute("open"); } },
  });
});
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });

function enterAll(value: string) {
  const dialog = screen.getByRole("dialog", { name: en.dice.input.physical });
  for (const field of within(dialog).getAllByRole("combobox")) fireEvent.change(field, { target: { value } });
  fireEvent.click(within(dialog).getByRole("button", { name: en.dice.input.calculate }));
}

it("does not publish or spend on a cancelled Protection wound follow-up", async () => {
  const character = createCharacter(content, {
    name: "Test", cultureId: "hobbits", attributeSet: 0, cultureFavouredSkill: "stealth", cultureProficiency: "bows", extraProficiency: "swords",
    distinctiveFeatures: ["merry", "rustic"], callingId: "warden", callingFavouredSkills: ["healing", "insight"], skillRaises: {}, proficiencyRaises: {},
    weapons: ["bow"], armour: null, helm: false, shield: null, usefulItems: [], virtue: { id: "confidence" }, reward: { id: "keen", target: "bow" },
  });
  const onRolled = vi.fn();
  const onOperation = vi.fn();
  render(<NextIntlClientProvider locale="en" messages={en}><RollDialog
    intent={{ request: { kind: "protection", injury: 30 }, purpose: { kind: "plain" }, label: "Protection" }}
    character={character} content={content} onClose={vi.fn()} onRolled={onRolled} onOperation={onOperation} onWound={vi.fn()}
  /></NextIntlClientProvider>);
  fireEvent.click(screen.getByRole("button", { name: /^Spend Hope/ }));
  fireEvent.click(screen.getByRole("button", { name: en.dice.roll }));
  enterAll("1");
  await screen.findByText(en.dice.input.wound);
  expect(onRolled).not.toHaveBeenCalled();
  expect(onOperation).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: en.confirmation.cancel }));
  await waitFor(() => expect(screen.queryByRole("dialog", { name: en.dice.input.physical })).toBeNull());
  expect(onRolled).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: en.dice.roll }));
  enterAll("1");
  await screen.findByText(en.dice.input.wound);
  enterAll("4");
  await waitFor(() => expect(onRolled).toHaveBeenCalledTimes(1));
  expect(onRolled.mock.calls[0][0].spend).toMatchObject({ type: "spendRoll", hope: 1 });
  const rng = vi.spyOn(crypto, "getRandomValues");
  fireEvent.click(screen.getByRole("button", { name: en.sheet.wounds.take }));
  expect(onOperation).toHaveBeenCalledWith({ type: "wound", severity: woundFromDice([4]) });
  expect(rng).not.toHaveBeenCalled();
});

it("looks up each entered Success die separately instead of adding table dice", async () => {
  const tables = getTables();
  const table = tables.rolls.find((entry) => entry.die === "success")!;
  render(<NextIntlClientProvider locale="en" messages={en}><Toolbox cultures={content.cultures} features={content.distinctiveFeatures} tables={tables} /></NextIntlClientProvider>);
  const section = screen.getByRole("region", { name: en.tools.books.title });
  fireEvent.change(within(section).getByLabelText(en.tools.books.table), { target: { value: table.id } });
  fireEvent.change(within(section).getByLabelText(en.tools.books.dice), { target: { value: "2" } });
  fireEvent.click(within(section).getByRole("button", { name: en.tools.books.roll }));
  enterAll("1");
  await screen.findByLabelText("Success die 1");
  expect(within(section).queryAllByRole("listitem")).toHaveLength(0);
  enterAll("6");
  await waitFor(() => expect(within(section).getAllByRole("listitem")).toHaveLength(2));
  const rows = within(section).getAllByRole("listitem");
  expect(rows[0].textContent).toContain(tableRow(table, 1)!.name);
  expect(rows[1].textContent).toContain(tableRow(table, 6)!.name);
});
