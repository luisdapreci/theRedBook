// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import { getGuides, getLore } from "@/content";
import GuidesPage from "./page";
import GuidePage from "./[id]/page";
import CompendiumPage from "../compendium/page";

const state = vi.hoisted(() => ({ locale: "en" as "en" | "es", authenticated: true, role: "loremaster" as "player" | "loremaster" }));
vi.mock("@/components/app-header", () => ({ AppHeader: () => <header>Red Book</header> }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn(async () => {
  if (!state.authenticated) throw new Error("LOGIN");
  return { id: "reader", displayName: "Reader" };
}) }));
vi.mock("@/lib/content-access", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/content-access")>(),
  getContentRole: async () => {
    if (!state.authenticated) throw new Error("LOGIN");
    return state.role;
  },
}));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("next-intl/server", () => ({
  getLocale: async () => state.locale,
  getTranslations: async (namespace: "guides" | "compendium") => createTranslator({ locale: state.locale, messages: state.locale === "es" ? es : en, namespace }),
}));

beforeEach(() => { state.locale = "en"; state.authenticated = true; state.role = "loremaster"; });
afterEach(cleanup);
const detailProps = (id: string) => ({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) });
const indexProps = (params: Record<string, string> = {}) => ({ params: Promise.resolve({}), searchParams: Promise.resolve(params) });

describe("guide pages", () => {
  it("paginates the complete compendium while preserving filters and resetting a new search", async () => {
    const first = render(<NextIntlClientProvider locale="en" messages={en}>{await CompendiumPage(indexProps())}</NextIntlClientProvider>);
    const firstTitles = [...first.container.querySelectorAll("h2")].map((node) => node.textContent);
    expect(firstTitles).toHaveLength(60);
    expect(screen.getByRole("link", { name: "Next page" }).getAttribute("href")).toContain("page=2");
    cleanup();
    const second = render(<NextIntlClientProvider locale="en" messages={en}>{await CompendiumPage(indexProps({ page: "2" }))}</NextIntlClientProvider>);
    const secondTitles = [...second.container.querySelectorAll("h2")].map((node) => node.textContent);
    expect(secondTitles).toHaveLength(60);
    expect(secondTitles.some((title) => firstTitles.includes(title))).toBe(false);
    expect(screen.getByRole("link", { name: "Previous page" }).getAttribute("href")).toContain("page=1");
    expect(new FormData(screen.getByRole("search") as HTMLFormElement).has("page")).toBe(false);
  });

  it("clamps invalid/out-of-range pages and discloses English source content in Spanish", async () => {
    state.locale = "es";
    render(await CompendiumPage(indexProps({ kind: "culture", book: "core", page: "9999" })));
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(6);
    expect(screen.getByText(/contenido.*inglés/i)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Página siguiente" })).toBeNull();
  });

  it.each(["en", "es"] as const)("hides restricted listings, direct pages, related links and searches from players (%s)", async (locale) => {
    state.locale = locale;
    state.role = "player";
    const restricted = getGuides().filter((guide) => guide.visibility === "loremaster");
    const { container } = render(await GuidesPage(indexProps()));
    expect(container.querySelectorAll('h2 a[href^="/guides/"]')).toHaveLength(12);
    for (const guide of restricted) {
      expect(container.textContent).not.toContain(locale === "es" ? guide.es.name : guide.name);
      await expect(GuidePage(detailProps(guide.id))).rejects.toThrow("NOT_FOUND");
    }
    cleanup();
    for (const guide of getGuides().filter((entry) => entry.visibility === "player")) {
      const detail = render(await GuidePage(detailProps(guide.id)));
      for (const secret of restricted) expect(detail.container.querySelector(`a[href="/guides/${secret.id}"]`)).toBeNull();
      cleanup();
    }
    const filtered = render(await GuidesPage(indexProps({ audience: "loremaster", q: restricted[0].name })));
    expect(filtered.container.querySelectorAll("h2")).toHaveLength(0);
    cleanup();
    const compendium = render(await CompendiumPage(indexProps({ kind: "guide", q: restricted[0].name })));
    expect(compendium.container.querySelectorAll("h2")).toHaveLength(0);
  });

  it("filters restricted lore before compendium results and counts", async () => {
    const secret = getLore().find((entry) => entry.visibility === "loremaster")!;
    state.role = "player";
    const player = render(await CompendiumPage(indexProps({ kind: "lore", q: secret.title })));
    expect(player.container.querySelectorAll("h2")).toHaveLength(0);
    expect(player.container.textContent).not.toContain(secret.summary);
    cleanup();
    const shared = render(await CompendiumPage(indexProps({ kind: "lore", q: "Radagast" })));
    expect(shared.container.textContent).toContain(getLore().find((entry) => entry.id === "radagast")!.summary);
    cleanup();
    state.role = "loremaster";
    const loremaster = render(await CompendiumPage(indexProps({ kind: "lore", q: secret.title })));
    expect(loremaster.container.textContent).toContain(secret.summary);
  });

  it.each(["en", "es"] as const)("renders localized summaries without full guide bodies (%s)", async (locale) => {
    state.locale = locale;
    const messages = locale === "es" ? es.guides : en.guides;
    const { container } = render(await GuidesPage(indexProps()));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(messages.title);
    expect(container.querySelectorAll('h2 a[href^="/guides/"]')).toHaveLength(14);
    for (const guide of getGuides()) {
      expect(container.textContent).toContain(locale === "es" ? guide.es.text : guide.text);
      expect(container.textContent).not.toContain(locale === "es" ? guide.quickReference[0].es.text : guide.quickReference[0].text);
    }
    expect(container.textContent).not.toMatch(/audiences\.|modes\.|topics\./);
  });

  it("preserves GET filter state and shows a recoverable empty result", async () => {
    render(await GuidesPage(indexProps({ q: "unfindableword", audience: "player", mode: "strider", topic: "shadow" })));
    expect(screen.getByRole("status").textContent).toContain("No guides");
    expect((screen.getByRole("radio", { name: "Players" }) as HTMLInputElement).checked).toBe(true);
    const form = screen.getByRole("search") as HTMLFormElement;
    expect(form.method).toBe("get");
    expect(new FormData(form).get("mode")).toBe("strider");
    expect(new FormData(form).get("topic")).toBe("shadow");
    expect(screen.getByRole("link", { name: en.guides.reset }).getAttribute("href")).toBe("/guides");
  });

  it.each(["en", "es"] as const)("applies selected filters immediately while preserving the search (%s)", async (locale) => {
    state.locale = locale;
    const messages = locale === "es" ? es.guides : en.guides;
    const { container, rerender } = render(await GuidesPage(indexProps()));
    const submissions: Record<string, string>[] = [];
    const form = screen.getByRole("search") as HTMLFormElement;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      submissions.push(Object.fromEntries(Array.from(new FormData(form), ([key, value]) => [key, String(value)])));
    });
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Eye" } });
    expect(submissions).toHaveLength(0);
    fireEvent.click(screen.getByRole("radio", { name: messages.modes.strider }));
    expect(submissions).toHaveLength(1);
    fireEvent.click(screen.getByRole("radio", { name: messages.audiences.player }));
    fireEvent.change(screen.getByRole("combobox", { name: messages.topic }), { target: { value: "shadow" } });
    expect(submissions).toHaveLength(3);
    expect(submissions[2]).toEqual({ q: "Eye", topic: "shadow", audience: "player", mode: "strider" });
    fireEvent.click(screen.getByRole("button", { name: messages.search }));
    expect(submissions).toHaveLength(4);
    rerender(await GuidesPage(indexProps(submissions[2])));
    expect(container.querySelectorAll('h2 a[href^="/guides/"]')).toHaveLength(1);
    expect(container.querySelector("h2 a")?.getAttribute("href")).toBe("/guides/strider-eye");
  });

  it("resets edited controls when navigating back to unfiltered results", async () => {
    const { rerender } = render(await GuidesPage(indexProps({ mode: "strider", audience: "player", topic: "shadow", q: "Eye" })));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "unfinished search" } });
    rerender(await GuidesPage(indexProps()));
    expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe("");
    expect((screen.getByRole("combobox", { name: en.guides.topic }) as HTMLSelectElement).value).toBe("");
    expect((screen.getByRole("radio", { name: en.guides.modes.all }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole("radio", { name: en.guides.audiences.all }) as HTMLInputElement).checked).toBe(true);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "unsubmitted search" } });
    const reset = screen.getByRole("link", { name: en.guides.reset });
    reset.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(reset);
    expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe("");
  });

  it.each(["en", "es"] as const)("renders every guide with valid anchors and expandable procedures (%s)", async (locale) => {
    state.locale = locale;
    for (const guide of getGuides()) {
      const { container } = render(await GuidePage(detailProps(guide.id)));
      expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(locale === "es" ? guide.es.name : guide.name);
      expect(container.querySelectorAll("details")).toHaveLength(guide.sections.length);
      const disclosure = container.querySelector("details")!;
      expect(disclosure.open).toBe(false);
      fireEvent.click(disclosure.querySelector("summary")!);
      expect(disclosure.open).toBe(true);
      fireEvent.click(disclosure.querySelector("summary")!);
      expect(disclosure.open).toBe(false);
      const ids = Array.from(container.querySelectorAll("[id]"), (element) => element.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const link of container.querySelectorAll<HTMLAnchorElement>('a[href^="#source-"]')) expect(document.getElementById(link.hash.slice(1))).toBeTruthy();
      expect(container.textContent).toContain("PDF p.");
      cleanup();
    }
  });

  it("distinguishes printed folios from screen PDF indices", async () => {
    const { container } = render(await GuidePage(detailProps("tests-and-success")));
    expect(container.textContent).toContain("The One Ring Core Rules p. 19");
    expect(container.textContent).toContain("PDF p. 23");
    expect(container.textContent).toContain("Loremaster Screen PDF p. 1");
  });

  it("authenticates before resolving even an unknown guide", async () => {
    state.authenticated = false;
    await expect(GuidesPage(indexProps())).rejects.toThrow("LOGIN");
    await expect(GuidePage(detailProps("tests-and-success"))).rejects.toThrow("LOGIN");
    await expect(GuidePage(detailProps("missing"))).rejects.toThrow("LOGIN");
    await expect(CompendiumPage(indexProps())).rejects.toThrow("LOGIN");
    state.authenticated = true;
    await expect(GuidePage(detailProps("missing"))).rejects.toThrow("NOT_FOUND");
  });

  it("links localized Compendium guide results without rendering the full search body", async () => {
    state.locale = "es";
    const { container } = render(await CompendiumPage(indexProps({ kind: "guide", book: "loremaster-screen" })));
    const guide = getGuides()[0];
    expect(screen.getByRole("link", { name: guide.es.name }).getAttribute("href")).toBe(`/guides/${guide.id}`);
    expect(container.textContent).toContain("Loremaster Screen PDF p. 1");
    expect(container.textContent).not.toContain(guide.quickReference[0].es.text);
  });
});