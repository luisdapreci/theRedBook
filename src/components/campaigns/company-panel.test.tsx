// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { getCoreContent } from "@/content";
import { createCharacter } from "@/rules/character";
import { runCompanyAction } from "@/app/campaigns/company-actions";
import en from "../../../messages/en.json";
import { CompanyPanel } from "./company-panel";

vi.mock("@/app/campaigns/company-actions", () => ({ runCompanyAction: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe("company action retry", () => {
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
