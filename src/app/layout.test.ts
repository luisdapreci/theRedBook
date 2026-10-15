import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTranslator } from "next-intl";
import en from "../../messages/en.json";
import es from "../../messages/es.json";
import { generateMetadata } from "./layout";

const state = vi.hoisted(() => ({ locale: "en" as "en" | "es" }));
vi.mock("next/font/google", () => ({
  Cinzel: () => ({ variable: "--font-cinzel" }),
  EB_Garamond: () => ({ variable: "--font-garamond" }),
}));
vi.mock("next-intl/server", () => ({
  getLocale: async () => state.locale,
  getTranslations: async () => createTranslator({
    locale: state.locale,
    messages: state.locale === "es" ? es : en,
    namespace: "app",
    onError: (error) => { throw error; },
  }),
}));
vi.mock("@/components/soundboard/soundboard-provider", () => ({ SoundboardProvider: vi.fn() }));
vi.mock("@/components/app-footer", () => ({ AppFooter: vi.fn() }));
vi.mock("@/components/install-app", () => ({ InstallAppProvider: vi.fn() }));

afterEach(() => vi.unstubAllEnvs());

describe("link sharing metadata", () => {
  it.each(["en", "es"] as const)("provides generic, localized %s previews", async (locale) => {
    state.locale = locale;
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://companion.example");
    const metadata = await generateMetadata();
    const copy = (locale === "es" ? es : en).app;
    const images = [{
      url: "https://companion.example/share-preview.png",
      width: 1200,
      height: 630,
      type: "image/png",
      alt: copy.name,
    }];
    expect(metadata.metadataBase?.toString()).toBe("https://companion.example/");
    expect(metadata.description).toBe(copy.metaDescription);
    expect(copy.metaDescription.length).toBeGreaterThanOrEqual(120);
    expect(copy.metaDescription.length).toBeLessThanOrEqual(160);
    expect(copy.socialDescription.length).toBeGreaterThanOrEqual(80);
    expect(copy.socialDescription.length).toBeLessThanOrEqual(125);
    expect(metadata.openGraph).toEqual({
      type: "website",
      url: "https://companion.example/",
      siteName: copy.name,
      title: copy.name,
      description: copy.socialDescription,
      locale: locale === "es" ? "es_ES" : "en_US",
      images,
    });
    expect(metadata.twitter).toEqual({
      card: "summary_large_image",
      title: copy.name,
      description: copy.socialDescription,
      images,
    });
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(metadata.icons).toEqual({
      icon: [
        { url: "/icons/icon-192.png", type: "image/png", sizes: "192x192" },
        { url: "/icon.svg", type: "image/svg+xml", sizes: "any" },
      ],
      apple: "/icons/icon-192.png",
    });
  });

  it("uses the production domain when no site URL is configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", undefined);
    expect((await generateMetadata()).metadataBase?.toString())
      .toBe("https://the-red-book-companion.vercel.app/");
  });

  it.each(["not-a-url", "", "ftp://companion.example"])("rejects invalid site URL %s", async (url) => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", url);
    await expect(generateMetadata()).rejects.toThrow();
  });

  it("ships a 1200x630 PNG below social card size limits", () => {
    const image = readFileSync(new URL("../../public/share-preview.png", import.meta.url));
    expect(image.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect(image.readUInt32BE(16)).toBe(1200);
    expect(image.readUInt32BE(20)).toBe(630);
    expect(image.byteLength).toBeLessThan(5_000_000);
  });
});
