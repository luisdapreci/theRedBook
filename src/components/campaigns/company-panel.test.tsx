// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { getCoreContent } from "@/content";
import { createCharacter } from "@/rules/character";
import { runCompanyAction } from "@/app/campaigns/company-actions";
import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import { CompanyPanel } from "./company-panel";
import { FellowshipPanel } from "./fellowship-panel";
import { campaignStateSchema } from "@/lib/campaign";
import { endFellowshipPhase } from "@/app/campaigns/fellowship-actions";

vi.mock("@/app/campaigns/company-actions", () => ({ runCompanyAction: vi.fn() }));
vi.mock("@/app/campaigns/fellowship-actions", () => ({ runFellowshipPhase: vi.fn(), endFellowshipPhase: vi.fn(), distributeHope: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe("company action retry", () => {
  it.each(["en", "es"] as const)("restores an open Fellowship phase and retries closing it without resetting budgets (%s)", async (locale) => {
    const messages = locale === "en" ? en : es;
    const campaignId = "00000000-0000-4000-8000-000000000001";
    const phaseId = "00000000-0000-4000-8000-000000000002";
    const state = campaignStateSchema.parse({ fellowshipPhase: { id: phaseId, open: true, yule: true } });
    const closed = { ...state, fellowshipPhase: { ...state.fellowshipPhase!, open: false } };
    const onState = vi.fn();
    vi.mocked(endFellowshipPhase).mockResolvedValueOnce({ ok: false, error: "failed" }).mockResolvedValueOnce({ ok: true, state: closed });
    const view = render(<NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      <FellowshipPanel campaignId={campaignId} isLm state={state} onState={onState} patchState={vi.fn()} party={[]} content={getCoreContent()} />
    </NextIntlClientProvider>);
    expect(screen.getByText(messages.fellowship.phaseOpen)).toBeTruthy();
    expect(screen.queryByRole("button", { name: messages.fellowship.runPhase })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: messages.fellowship.endPhase }));
    const retry = await screen.findByRole("button", { name: messages.characters.retrySave });
    await waitFor(() => expect((retry as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(retry);
    await waitFor(() => expect(onState).toHaveBeenCalledWith(closed));
    const calls = vi.mocked(endFellowshipPhase).mock.calls;
    expect(calls[0]).toEqual(calls[1]);
    view.rerender(<NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      <FellowshipPanel campaignId={campaignId} isLm state={closed} onState={onState} patchState={vi.fn()} party={[]} content={getCoreContent()} />
    </NextIntlClientProvider>);
    expect(screen.queryByRole("button", { name: messages.fellowship.endPhase })).toBeNull();
    expect(screen.getByText(messages.fellowship.phaseClosed)).toBeTruthy();
  });

  it("keeps award input after failure and retries with the same request ID", async () => {
    const content = getCoreContent();
    const hero = createCharacter(content, {
      name: "Folco", cultureId: "hobbits", attributeSet: 0, cultureFavouredSkill: "stealth", cultureProficiency: "bows", extraProficiency: "swords",
      distinctiveFeatures: ["merry", "rustic"], callingId: "warden", callingFavouredSkills: ["healing", "insight"], skillRaises: {}, proficiencyRaises: {},
      weapons: ["bow"], armour: null, helm: false, shield: null, usefulItems: [], virtue: { id: "confidence" }, reward: { id: "keen", target: "bow" },
    });
    vi.mocked(runCompanyAction).mockResolvedValueOnce({ ok: false, error: "failed" }).mockResolvedValueOnce({ ok: true });
    render(<NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <CompanyPanel campaignId="00000000-0000-4000-8000-000000000001" content={content} party={[{ id: "hero", name: "Folco", character: hero }]} />
    </NextIntlClientProvider>);
    const skill = screen.getByRole("textbox", { name: en.company.skill }) as HTMLInputElement;
    fireEvent.change(skill, { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: en.company.awardButton }));
    const retry = await screen.findByRole("button", { name: en.characters.retrySave });
    expect(skill.value).toBe("3");
    fireEvent.click(retry);
    await waitFor(() => expect(skill.value).toBe("0"));
    expect(runCompanyAction).toHaveBeenCalledTimes(2);
    expect(vi.mocked(runCompanyAction).mock.calls[0][2]).toBe(vi.mocked(runCompanyAction).mock.calls[1][2]);
    expect(screen.queryByRole("button", { name: en.characters.retrySave })).toBeNull();
  });
});
