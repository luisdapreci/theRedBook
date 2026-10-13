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
