// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { createTranslator } from "next-intl";
import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import { getMaps } from "@/content/maps";
import MapsPage from "./page";

const state = vi.hoisted(() => ({ role: "player" as "player" | "loremaster", authenticated: true, locale: "en" as "en" | "es", sign: vi.fn() }));
vi.mock("@/components/app-header", () => ({ AppHeader: () => <header>Red Book</header> }));
vi.mock("@/components/maps/map-viewer", () => ({ MapViewer: ({ name }: { name: string }) => <h2>{name}</h2> }));
vi.mock("@/lib/content-access", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/content-access")>(),
  getContentRole: async () => { if (!state.authenticated) throw new Error("LOGIN"); return state.role; },
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ storage: { from: () => ({ createSignedUrls: state.sign }) } }) }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("next-intl/server", () => ({
  getLocale: async () => state.locale,
  getTranslations: async () => createTranslator({ locale: state.locale, messages: state.locale === "es" ? es : en, namespace: "maps" }),
}));
const props = (map?: string | string[]) => ({ params: Promise.resolve({}), searchParams: Promise.resolve({ map }) });
beforeEach(() => {
  state.role = "player"; state.authenticated = true; state.locale = "en";
  state.sign.mockReset().mockImplementation(async (paths: string[]) => ({ data: paths.map((path) => ({ path, signedUrl: `https://example.test/${path}` })) }));
});
afterEach(cleanup);

describe("map visibility", () => {
  it.each(["en", "es"] as const)("signs and renders only player-visible maps (%s)", async (locale) => {
    state.locale = locale;
    const { container } = render(await MapsPage(props()));
    const shared = getMaps().filter((map) => map.visibility === "player");
    expect(container.querySelectorAll('a[href^="/maps?map="]')).toHaveLength(shared.length);
    expect(state.sign).toHaveBeenCalledWith([...shared.map((map) => `${map.id}-preview.webp`), `${shared[0].id}.webp`], 300);
    for (const secret of getMaps().filter((map) => map.visibility === "loremaster")) expect(container.innerHTML).not.toContain(secret.id);
  });

  it("rejects restricted and unknown map selections without signing URLs", async () => {
    for (const map of ["core-loremaster", "missing", ["core-loremaster", "eriador"]]) await expect(MapsPage(props(map))).rejects.toThrow("NOT_FOUND");
    expect(state.sign).not.toHaveBeenCalled();
  });

  it("allows Loremasters to open restricted maps", async () => {
    state.role = "loremaster";
    const { container } = render(await MapsPage(props("core-loremaster")));
    expect(container.querySelectorAll('a[href^="/maps?map="]')).toHaveLength(getMaps().length);
    expect(state.sign).toHaveBeenCalledWith([...getMaps().map((map) => `${map.id}-preview.webp`), "core-loremaster.webp"], 300);
  });

  it("authenticates before signing any map", async () => {
    state.authenticated = false;
    await expect(MapsPage(props())).rejects.toThrow("LOGIN");
    expect(state.sign).not.toHaveBeenCalled();
  });
});