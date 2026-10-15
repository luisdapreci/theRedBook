// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { createTranslator } from "next-intl";
import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import SoundboardPage from "./page";
import HomePage from "../page";

const state = vi.hoisted(() => ({ role: "player", authenticated: true, locale: "en" as "en" | "es", catalog: vi.fn() }));
vi.mock("@/components/app-header", () => ({ AppHeader: () => <header>Red Book</header> }));
vi.mock("@/components/soundboard/soundboard", () => ({ Soundboard: () => <div>Authorized catalog</div> }));
vi.mock("@/content/soundboard", () => ({ getSoundboardCatalog: state.catalog }));
vi.mock("@/lib/content-access", () => ({
  getContentRole: async () => { if (!state.authenticated) throw new Error("LOGIN"); return state.role; },
}));
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => ({ id: "user", displayName: "Test" }) }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("next-intl/server", () => ({
  getTranslations: async (namespace: "soundboard" | "home") => createTranslator({
    locale: state.locale, messages: state.locale === "es" ? es : en, namespace,
  }),
}));
beforeEach(() => { state.role = "player"; state.authenticated = true; state.locale = "en"; state.catalog.mockReset(); });
afterEach(cleanup);

describe("soundboard access", () => {
  it("denies players before loading catalog metadata", async () => {
    await expect(SoundboardPage()).rejects.toThrow("NOT_FOUND");
    expect(state.catalog).not.toHaveBeenCalled();
  });
  it("requires authentication before loading metadata", async () => {
    state.authenticated = false;
    await expect(SoundboardPage()).rejects.toThrow("LOGIN");
    expect(state.catalog).not.toHaveBeenCalled();
  });
  it.each(["en", "es"] as const)("renders the protected page for a Loremaster in %s", async (locale) => {
    state.role = "loremaster";
    state.locale = locale;
    render(await SoundboardPage());
    expect(screen.getByRole("heading", { name: locale === "es" ? "Mesa de sonido" : "Soundboard" })).toBeTruthy();
    expect(state.catalog).toHaveBeenCalledOnce();
  });
  it("hides only the soundboard home entry from players and enables it for Loremasters", async () => {
    const first = render(await HomePage());
    expect(first.container.querySelector('a[href="/soundboard"]')).toBeNull();
    expect(first.container.querySelector('a[href="/dice"]')).not.toBeNull();
    first.unmount();
    state.role = "loremaster";
    const second = render(await HomePage());
    expect(second.container.querySelector('a[href="/soundboard"]')).not.toBeNull();
  });
});
