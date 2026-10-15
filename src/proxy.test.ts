import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { config, proxy } from "./proxy";

const { createServerClient, getUser } = vi.hoisted(() => ({
  createServerClient: vi.fn(),
  getUser: vi.fn(),
}));
vi.mock("@supabase/ssr", () => ({ createServerClient }));
vi.mock("@/lib/env", () => ({
  supabaseUrl: () => "https://supabase.example",
  supabasePublishableKey: () => "test-key",
}));

beforeEach(() => {
  vi.resetAllMocks();
  createServerClient.mockReturnValue({ auth: { getUser } });
  getUser.mockResolvedValue({ data: { user: null }, error: null });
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
      expect(getUser).toHaveBeenCalledOnce();
    },
  );

  it.each(["/login", "/auth/callback"])("preserves anonymous access to %s", async (path) => {
    const response = await proxy(new NextRequest(`https://companion.example${path}`));
    expect(response.headers.get("location")).toBeNull();
    expect(getUser).toHaveBeenCalledOnce();
  });

  it("preserves authenticated gameplay and the login redirect", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "user-123" } }, error: null });
    const gameplay = await proxy(new NextRequest("https://companion.example/characters"));
    expect(gameplay.headers.get("location")).toBeNull();
    const login = await proxy(new NextRequest("https://companion.example/login?next=%2Fcharacters"));
    expect(login.headers.get("location")).toBe("https://companion.example/");
    for (const path of ["/terms", "/privacy"]) {
      const response = await proxy(new NextRequest(`https://companion.example${path}`));
      expect(response.headers.get("location")).toBeNull();
    }
    expect(getUser).toHaveBeenCalledTimes(2);
  });
});

describe("session recovery", () => {
  it("ends the redirect chain at login when a signed token outlives its session", async () => {
    getUser.mockResolvedValue({
      data: { user: null },
      error: { status: 403, message: "Session from session_id claim in JWT does not exist" },
    });
    const headers = { cookie: "sb-test-auth-token=stale-signed-token" };
    const home = await proxy(new NextRequest("https://companion.example/", { headers }));
    expect(home.status).toBe(307);
    expect(home.headers.get("location")).toBe("https://companion.example/login?next=%2F");

    const login = await proxy(new NextRequest(home.headers.get("location")!, { headers }));
    expect(login.status).toBe(200);
    expect(login.headers.get("x-middleware-next")).toBe("1");
    expect(login.headers.get("location")).toBeNull();
  });

  it("does not redirect away from login when live validation fails", async () => {
    getUser.mockResolvedValue({
      data: { user: { id: "user-123" } },
      error: { status: 503, message: "Authentication unavailable" },
    });
    const login = await proxy(new NextRequest("https://companion.example/login"));
    expect(login.headers.get("location")).toBeNull();
  });

  it.each([
    { path: "/login", authenticated: true, value: "refreshed-token", maxAge: 3600, location: "/" },
    { path: "/characters", authenticated: false, value: "", maxAge: 0, location: "/login?next=%2Fcharacters" },
    { path: "/characters", authenticated: true, value: "refreshed-token", maxAge: 3600, location: null },
  ])("preserves session cookie updates for $path (authenticated: $authenticated)", async ({
    path, authenticated, value, maxAge, location,
  }) => {
    getUser.mockImplementation(async () => {
      const { cookies } = createServerClient.mock.calls[0][2];
      cookies.setAll([{
        name: "sb-test-auth-token",
        value,
        options: { path: "/", maxAge, httpOnly: true, secure: true, sameSite: "lax" },
      }]);
      return { data: { user: authenticated ? { id: "user-123" } : null }, error: null };
    });
    const request = new NextRequest(`https://companion.example${path}`, {
      headers: { cookie: "sb-test-auth-token=old-token" },
    });
    const response = await proxy(request);
    expect(response.headers.get("location")).toBe(location ? `https://companion.example${location}` : null);
    expect(request.cookies.get("sb-test-auth-token")?.value).toBe(value);
    expect(response.cookies.get("sb-test-auth-token")).toMatchObject({
      value, path: "/", maxAge, httpOnly: true, secure: true, sameSite: "lax",
    });
  });
});
