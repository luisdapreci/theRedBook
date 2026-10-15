// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../../../messages/en.json";
import { getCoreContent } from "@/content";
import { CreationWizard } from "./creation-wizard";

const content = getCoreContent();

vi.mock("@/app/characters/actions", () => ({ createCharacterAction: vi.fn() }));
afterEach(cleanup);

describe("creation wizard lifepaths", () => {
  it("explains the missing Calling skills rather than rejecting a valid Calling", () => {
    render(<NextIntlClientProvider locale="en" messages={en}><CreationWizard content={content} /></NextIntlClientProvider>);
    const next = () => fireEvent.click(screen.getByRole("button", { name: en.characters.wizard.next }));
    fireEvent.click(screen.getByRole("button", { name: /Hobbits of the Shire/ }));
    next();
    fireEvent.click(screen.getByRole("button", { name: /4\. Witty Gentlehobbit/ }));
    next();
    next();
    fireEvent.click(screen.getByRole("button", { name: /^Messenger / }));
    expect(screen.getByRole("alert").textContent).toContain("Choose two Favoured Skills for your Calling.");
    expect(screen.getByRole("alert").textContent).not.toContain(en.characters.issues.notAnOption);
    fireEvent.click(screen.getByRole("button", { name: "Song" }));
    fireEvent.click(screen.getByRole("button", { name: "Travel" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("hides already favoured Mastery options and clears conflicts after earlier choices change", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <CreationWizard content={content} />
      </NextIntlClientProvider>,
    );
    const next = () => fireEvent.click(screen.getByRole("button", { name: en.characters.wizard.next }));
    const skill = (name: string) => screen.getByRole("button", { name });
    fireEvent.click(screen.getByRole("button", { name: /Hobbits of the Shire/ }));
    next();
    fireEvent.click(screen.getByRole("button", { name: /4\. Witty Gentlehobbit/ }));
    next();
    next();
    fireEvent.click(screen.getByRole("button", { name: /Treasure Hunter/ }));
    fireEvent.click(skill("Explore"));
    fireEvent.click(skill("Scan"));
    next();
    next();
    next();
    fireEvent.click(screen.getByRole("button", { name: /Mastery/ }));
    for (const name of ["Courtesy", "Explore", "Scan"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    fireEvent.click(skill("Awe"));
    fireEvent.click(skill("Stealth"));
    expect(skill("Awe").getAttribute("aria-pressed")).toBe("true");
    expect(skill("Stealth").getAttribute("aria-pressed")).toBe("true");
    expect(skill("Lore").hasAttribute("disabled")).toBe(true);
    fireEvent.click(skill("Awe"));
    expect(skill("Lore").hasAttribute("disabled")).toBe(false);
    fireEvent.click(skill("Awe"));

    fireEvent.click(screen.getByRole("button", { name: /^3\./ }));
    fireEvent.click(screen.getByRole("button", { name: /^Stealth \(/ }));
    next();
    next();
    next();
    next();
    expect(screen.queryByRole("button", { name: "Stealth" })).toBeNull();
    expect(skill("Awe").getAttribute("aria-pressed")).toBe("true");
    expect(skill("Lore").hasAttribute("disabled")).toBe(false);
    fireEvent.click(skill("Lore"));
    expect(skill("Lore").getAttribute("aria-pressed")).toBe("true");
  });

  it("a backstory fills in Attributes, Favoured Skill and Distinctive Features", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <CreationWizard content={content} />
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Hobbits of the Shire/ }));
    fireEvent.click(screen.getByRole("button", { name: en.characters.wizard.next }));
    fireEvent.click(screen.getByRole("button", { name: /4\. Witty Gentlehobbit/ }));
    expect(screen.getByRole("button", { name: /4\. Witty Gentlehobbit/ }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: en.characters.wizard.next }));
    expect(screen.getByRole("button", { name: /Courtesy/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: /Fair-spoken/ }).getAttribute("aria-pressed")).toBe("true");
  });
});
