// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { createTranslator } from "next-intl";
import en from "../../messages/en.json";
import es from "../../messages/es.json";
import TermsPage, { generateMetadata as termsMetadata } from "./terms/page";
import PrivacyPage, { generateMetadata as privacyMetadata } from "./privacy/page";
import { LegalPage } from "@/components/legal-page";
import { AppFooter } from "@/components/app-footer";

const state = vi.hoisted(() => ({ locale: "en" as "en" | "es" }));
vi.mock("@/components/locale-switcher", () => ({
  LocaleSwitcher: () => <select aria-label="Language"><option>English</option><option>Español</option></select>,
}));
vi.mock("next-intl/server", () => ({
  getTranslations: async (namespace: "app" | "legal" | "legal.terms" | "legal.privacy" | "legal.terms.sections" | "legal.privacy.sections") => createTranslator({
    locale: state.locale,
    messages: state.locale === "es" ? es : en,
    namespace,
    onError: (error) => { throw error; },
  }),
}));
vi.mock("@/lib/auth", () => ({
  getCurrentUser: () => { throw new Error("Legal pages must not require authentication"); },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: () => { throw new Error("Legal pages must not require Supabase"); },
}));
afterEach(cleanup);

describe.each(["en", "es"] as const)("legal pages (%s)", (locale) => {
  it.each([
    { document: "terms" as const, Page: TermsPage, metadata: termsMetadata },
    { document: "privacy" as const, Page: PrivacyPage, metadata: privacyMetadata },
  ])("renders the complete $document document without login", async ({ document, Page, metadata }) => {
    state.locale = locale;
    const messages = locale === "es" ? es : en;
    const copy = messages.legal[document];
    const page = await Page();
    const { container } = render(await LegalPage(page.props));

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(copy.title);
    expect(screen.getByText(copy.intro)).toBeTruthy();
    for (const section of Object.values(copy.sections)) {
      expect(screen.getByRole("heading", { level: 2, name: section.title })).toBeTruthy();
      expect(screen.getByText(section.body)).toBeTruthy();
    }
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(Object.keys(copy.sections).length + 1);
    expect(screen.getByRole("link", { name: "luisdapreci@gmail.com" }).getAttribute("href")).toBe("mailto:luisdapreci@gmail.com");
    expect(screen.getByRole("combobox", { name: "Language" })).toBeTruthy();
    expect(container.querySelector("time")?.dateTime).toBe("2026-10-14");
    expect(container.querySelector('form[action="/auth/signout"]')).toBeNull();
    expect(await metadata()).toEqual({ title: copy.title, description: copy.intro });
  });

  it("links to both public pages in the shared footer", async () => {
    state.locale = locale;
    const messages = locale === "es" ? es : en;
    render(await AppFooter());
    expect(screen.getByRole("navigation", { name: messages.legal.navigation })).toBeTruthy();
    expect(screen.getByRole("link", { name: messages.legal.terms.title }).getAttribute("href")).toBe("/terms");
    expect(screen.getByRole("link", { name: messages.legal.privacy.title }).getAttribute("href")).toBe("/privacy");
  });
});
