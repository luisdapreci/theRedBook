// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import { DiceRoller } from "./dice-roller";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe.each(["en", "es"] as const)("dice workspace (%s)", (locale) => {
  it("keeps the latest roll, history and controls usable after regrouping results", () => {
    const messages = locale === "en" ? en : es;
    const clock = vi.spyOn(Date, "now");
    const { container } = render(
      <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
        <DiceRoller />
      </NextIntlClientProvider>,
    );
    expect(container.querySelectorAll("article")).toHaveLength(0);
    const favoured = screen.getByRole("switch", { name: messages.dice.favoured });
    fireEvent.click(favoured);
    for (const time of [1, 2, 3]) {
      clock.mockReturnValue(time);
      fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${messages.dice.roll}`) }));
    }
    expect(container.querySelectorAll("article")).toHaveLength(3);
    const latest = container.querySelector('article[aria-live="polite"]');
    expect(latest).not.toBeNull();
    const history = screen.getByRole("heading", { name: messages.dice.history }).closest("section");
    expect(history?.querySelectorAll("article")).toHaveLength(2);
    expect(latest?.parentElement).toBe(history?.parentElement);
    fireEvent.click(screen.getByRole("button", { name: messages.dice.clear }));
    expect(container.querySelectorAll("article")).toHaveLength(0);
    expect(favoured.getAttribute("aria-checked")).toBe("true");
    clock.mockReturnValue(4);
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${messages.dice.roll}`) }));
    expect(container.querySelectorAll("article")).toHaveLength(1);
    expect(screen.queryByRole("heading", { name: messages.dice.history })).toBeNull();
  });
});
