import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { signInWithGoogle } from "./actions";

vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
const signInWithOAuth = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(headers).mockResolvedValue(new Headers({ origin: "http://localhost:3000" }));
  vi.mocked(createClient).mockResolvedValue({ auth: { signInWithOAuth } } as unknown as Awaited<ReturnType<typeof createClient>>);
  signInWithOAuth.mockResolvedValue({ data: { url: "https://auth.example/authorize?provider=google" }, error: null });
  vi.mocked(redirect).mockImplementation(() => { throw new Error("NEXT_REDIRECT"); });
});
afterEach(() => vi.unstubAllEnvs());

describe("Google sign-in", () => {
  it("starts OAuth on the requesting origin and does not swallow the redirect", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://production.example");
    const form = new FormData();
    form.set("next", "/campaigns/company?tab=journal");
    await expect(signInWithGoogle({ status: "idle" }, form)).rejects.toThrow("NEXT_REDIRECT");
    const options = signInWithOAuth.mock.calls[0][0];
    expect(options.provider).toBe("google");
    expect(options.options.queryParams).toEqual({ prompt: "select_account" });
    expect(options.options.skipBrowserRedirect).toBe(true);
    const callback = new URL(options.options.redirectTo);
    expect(callback.origin).toBe("http://localhost:3000");
    expect(callback.pathname).toBe("/auth/callback");
    expect(callback.searchParams.get("next")).toBe("/campaigns/company?tab=journal");
    expect(callback.searchParams.get("provider")).toBe("google");
    expect(redirect).toHaveBeenCalledWith("https://auth.example/authorize?provider=google");
  });

  it.each(["https://untrusted.example", "//untrusted.example"])("rejects external return paths: %s", async (next) => {
    const form = new FormData();
    form.set("next", next);
    await expect(signInWithGoogle({ status: "idle" }, form)).rejects.toThrow("NEXT_REDIRECT");
    expect(new URL(signInWithOAuth.mock.calls[0][0].options.redirectTo).searchParams.get("next")).toBe("/");
  });

  it("returns a recoverable error when the provider fails", async () => {
    signInWithOAuth.mockResolvedValue({ data: { url: null }, error: { message: "Unavailable" } });
    expect(await signInWithGoogle({ status: "idle" }, new FormData())).toEqual({ status: "error" });
    expect(redirect).not.toHaveBeenCalled();
  });

  it("returns a recoverable error when the request throws", async () => {
    signInWithOAuth.mockRejectedValue(new Error("Network failure"));
    expect(await signInWithGoogle({ status: "idle" }, new FormData())).toEqual({ status: "error" });
    expect(redirect).not.toHaveBeenCalled();
  });
});