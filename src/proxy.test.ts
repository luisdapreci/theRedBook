import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { config, proxy } from "./proxy";

const { createServerClient, getClaims } = vi.hoisted(() => ({
  createServerClient: vi.fn(),
  getClaims: vi.fn(),
}));
vi.mock("@supabase/ssr", () => ({ createServerClient }));
vi.mock("@/lib/env", () => ({
  supabaseUrl: () => "https://supabase.example",
  supabasePublishableKey: () => "test-key",
}));

beforeEach(() => {
  vi.resetAllMocks();
  createServerClient.mockReturnValue({ auth: { getClaims } });
  getClaims.mockResolvedValue({ data: null });
});

describe("public legal routes", () => {
  it.each(["/icon.svg", "/icon.svg?v=1", "/icons/icon-192.png", "/apple-icon.png"])(
    "serves the app icon %s outside authentication",
    (url) => {
      expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url })).toBe(false);
    },
  );

  it("serves the share image outside authentication without exposing gameplay to crawlers", async () => {
    expect(unstable_doesMiddlewareMatch({
      config, nextConfig: {}, url: "/share-preview.png",
    })).toBe(false);
    for (const agent of ["facebookexternalhit/1.1", "Twitterbot/1.0", "WhatsApp/2.0"]) {
      const response = await proxy(new NextRequest("https://companion.example/characters", {
        headers: { "user-agent": agent },
      }));
      expect(response.headers.get("location")).toBe("https://companion.example/login?next=%2Fcharacters");
    }
  });

  it("serves only the licensed font assets outside the authentication proxy", () => {
    for (const url of ["/fonts/NotoSans-Regular.ttf", "/fonts/OFL.txt"]) {
      expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url })).toBe(false);
    }
    for (const url of ["/characters", "/fonts/private.pdf", "/fonts/NotoSans-Regular.ttf/private", "/characters/hero.ttf"]) {
      expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url })).toBe(true);
    }
  });

  it.each(["/terms", "/privacy", "/terms?source=login", "/privacy?source=login"])(
    "serves %s even when authentication is unavailable",
    async (path) => {
      createServerClient.mockImplementation(() => { throw new Error("Authentication unavailable"); });
      const request = new NextRequest(`https://companion.example${path}`, {
        headers: { cookie: "sb-test-auth-token=invalid" },
      });
      const response = await proxy(request);
      expect(response.status).toBe(200);
      expect(response.headers.get("x-middleware-next")).toBe("1");
      expect(response.headers.get("location")).toBeNull();
      expect(createServerClient).not.toHaveBeenCalled();
    },
  );

  it.each(["/", "/characters", "/campaigns?tab=journal", "/terms-private", "/privacy-settings", "/terms/private", "/privacy/private"])(
    "keeps %s protected without a session",
    async (path) => {
      const response = await proxy(new NextRequest(`https://companion.example${path}`));
      const location = new URL(response.headers.get("location")!);
      expect(location.pathname).toBe("/login");
      expect(location.searchParams.get("next")).toBe(path);
      expect(getClaims).toHaveBeenCalledOnce();
    },
  );

  it.each(["/login", "/auth/callback"])("preserves anonymous access to %s", async (path) => {
    const response = await proxy(new NextRequest(`https://companion.example${path}`));
    expect(response.headers.get("location")).toBeNull();
    expect(getClaims).toHaveBeenCalledOnce();
  });

  it("preserves authenticated gameplay and the login redirect", async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: "user-123" } } });
    const gameplay = await proxy(new NextRequest("https://companion.example/characters"));
    expect(gameplay.headers.get("location")).toBeNull();
    const login = await proxy(new NextRequest("https://companion.example/login?next=%2Fcharacters"));
    expect(login.headers.get("location")).toBe("https://companion.example/");
    for (const path of ["/terms", "/privacy"]) {
      const response = await proxy(new NextRequest(`https://companion.example${path}`));
      expect(response.headers.get("location")).toBeNull();
    }
    expect(getClaims).toHaveBeenCalledTimes(2);
  });
});
