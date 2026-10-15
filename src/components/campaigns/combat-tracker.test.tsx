// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { getCoreContent } from "@/content";
import { instantiatePregen } from "@/content/pregens";
import { encounterSchema, newFoe } from "@/rules/combat";
import type { RollOptions } from "@/rules/dice";
import { commitFoeAction, runEncounterAction } from "@/app/campaigns/encounter-actions";
import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import { CombatTracker } from "./combat-tracker";

vi.mock("@/app/campaigns/encounter-actions", () => ({
  commitFoeAction: vi.fn(), commitFellAbility: vi.fn(), endEncounter: vi.fn(), runEncounterAction: vi.fn(), startEncounter: vi.fn(),
}));
vi.mock("@/rules/dice", async (original) => {
  const actual = await original<typeof import("@/rules/dice")>();
  return { ...actual, rollTest: (options: RollOptions) => actual.rollTest(options, () => 0.9) };
});
afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe("Searchable adversary picker", () => {
  it.each(["en", "es"] as const)("filters the catalog and adds the chosen adversary (%s)", async (locale) => {
    const messages = locale === "en" ? en : es;
    const content = getCoreContent();
    const encounter = encounterSchema.parse({ round: 1 });
    vi.mocked(runEncounterAction).mockResolvedValue({ ok: true, encounter });
    render(<NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      <CombatTracker campaignId="campaign" isLm encounter={encounter} onEncounter={vi.fn()} party={[]} content={content} />
    </NextIntlClientProvider>);
    const select = screen.getByRole<HTMLSelectElement>("combobox", { name: messages.combat.adversary });
    const choice = select.options[3];
    fireEvent.click(select);
    fireEvent.change(screen.getByRole("combobox", { name: messages.dropdown.search }), { target: { value: choice.label } });
    fireEvent.click(within(screen.getByRole("listbox")).getByText(choice.label));
    expect(select.value).toBe(choice.value);
    expect(runEncounterAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: messages.combat.addFoes }));
    await waitFor(() => expect(runEncounterAction).toHaveBeenCalledWith("campaign", expect.objectContaining({ adversaryId: choice.value })));
  });
});

describe("Removing adversaries", () => {
  beforeEach(() => {
    // jsdom does not implement the native dialog API.
    Object.defineProperties(HTMLDialogElement.prototype, {
      showModal: { configurable: true, value() { this.setAttribute("open", ""); } },
      close: { configurable: true, value() { this.removeAttribute("open"); } },
    });
  });

  it.each(["en", "es"] as const)("labels removal and preserves confirmation and Out behavior (%s)", async (locale) => {
    const messages = locale === "en" ? en : es;
    const content = getCoreContent();
    const foe = newFoe(content.adversaries[0], "removetest");
    const encounter = encounterSchema.parse({ round: 1, foes: [foe] });
    const onEncounter = vi.fn();
    const updated = { ...encounter, foes: [] };
    vi.mocked(runEncounterAction).mockResolvedValue({ ok: true, encounter: updated });
    const tracker = (isLm: boolean) => <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      <CombatTracker campaignId="campaign" isLm={isLm} encounter={encounter} onEncounter={onEncounter} party={[]} content={content} />
    </NextIntlClientProvider>;
    const { rerender } = render(tracker(true));
    const remove = screen.getByRole("button", { name: messages.combat.remove.replace("{name}", foe.name) });
    expect(remove.textContent).toBe(messages.combat.removeButton);
    expect(remove.classList.contains("min-h-11")).toBe(true);
    expect(remove.classList.contains("min-w-11")).toBe(true);
    expect(remove.parentElement?.querySelector("strong")?.textContent).toBe(foe.name);

    fireEvent.click(remove);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(messages.combat.confirmRemove.replace("{name}", foe.name))).toBeTruthy();
    expect(runEncounterAction).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: messages.confirmation.cancel }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(runEncounterAction).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("checkbox", { name: messages.combat.out }));
    await waitFor(() => expect(runEncounterAction).toHaveBeenCalledWith("campaign", { type: "setFoe", uid: foe.uid, patch: { out: true } }));
    await waitFor(() => expect((remove as HTMLButtonElement).disabled).toBe(false));
    expect(screen.queryByRole("dialog")).toBeNull();
    onEncounter.mockClear();

    fireEvent.click(remove);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: messages.confirmation.confirm }));
    await waitFor(() => expect(runEncounterAction).toHaveBeenLastCalledWith("campaign", { type: "removeFoe", uid: foe.uid }));
    await waitFor(() => expect(onEncounter).toHaveBeenLastCalledWith(updated));
    rerender(tracker(false));
    expect(screen.queryByRole("button", { name: messages.combat.remove.replace("{name}", foe.name) })).toBeNull();
  });
});

describe("Fiery Blow choices", () => {
  it.each(["en", "es"] as const)("shares the icon budget and preserves selected fire effects on retry (%s)", async (locale) => {
    const messages = locale === "en" ? en : es;
    const content = getCoreContent();
    const hero = instantiatePregen("geira")!;
    hero.state.stance = "open";
    const enemy = content.adversaries.find((adversary) => adversary.id === "zoril")!;
    const encounter = encounterSchema.parse({ instanceId: "00000000-0000-4000-8000-000000000002", round: 1, foes: [newFoe(enemy, "testfoe")] });
    const onEncounter = vi.fn();
    vi.mocked(commitFoeAction).mockResolvedValueOnce({ ok: false, error: "failed" }).mockResolvedValueOnce({ ok: true, encounter });
    render(<NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      <CombatTracker campaignId="00000000-0000-4000-8000-000000000003" isLm encounter={encounter} onEncounter={onEncounter}
        party={[{ id: "00000000-0000-4000-8000-000000000001", name: "Hero", character: hero }]} content={content} />
    </NextIntlClientProvider>);
    fireEvent.click(screen.getByRole("button", { name: messages.combat.attack }));
    const fire = screen.getByRole("combobox", { name: new RegExp(messages.combat.fieryBlow.split(" (")[0]) }) as HTMLSelectElement;
    const heavy = screen.getByRole("combobox", { name: new RegExp(messages.combat.heavyBlow.split(" (")[0]) }) as HTMLSelectElement;
    expect(fire.value).toBe("0");
    fireEvent.change(fire, { target: { value: "2" } });
    fireEvent.change(heavy, { target: { value: String(heavy.options.length - 1) } });
    const apply = screen.getByRole("button", { name: messages.combat.applyHit.replace("{name}", "Hero") }) as HTMLButtonElement;
    expect(apply.disabled).toBe(true);
    fireEvent.change(heavy, { target: { value: "0" } });
    expect(apply.disabled).toBe(false);
    fireEvent.click(apply);
    const retry = await screen.findByRole("button", { name: messages.characters.retrySave });
    await waitFor(() => expect((retry as HTMLButtonElement).disabled).toBe(false));
    expect(vi.mocked(commitFoeAction).mock.calls[0][1]).toMatchObject({ fieryBlows: 2, heavy: 0 });
    fireEvent.click(retry);
    await waitFor(() => expect(onEncounter).toHaveBeenCalledWith(encounter));
    expect(commitFoeAction).toHaveBeenCalledTimes(2);
    expect(vi.mocked(commitFoeAction).mock.calls[1]).toEqual(vi.mocked(commitFoeAction).mock.calls[0]);
  });
});
