import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { GET } from "./route";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
const exchangeCodeForSession = vi.fn();
const verifyOtp = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(createClient).mockResolvedValue({
    auth: { exchangeCodeForSession, verifyOtp },
  } as unknown as Awaited<ReturnType<typeof createClient>>);
});

describe("sign-in callback", () => {
  it("handles Google cancellation without exchanging a code or exposing provider details", async () => {
    const response = await GET(new NextRequest("https://companion.example/auth/callback?provider=google&error=access_denied&error_description=private&code=ignored&next=%2Fcampaigns"));
    const location = new URL(response.headers.get("location")!);
    expect(location.searchParams.get("error")).toBe("google");
    expect(location.searchParams.get("next")).toBe("/campaigns");
    expect(location.searchParams.has("error_description")).toBe(false);
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it("handles Google code exchange network failures", async () => {
    exchangeCodeForSession.mockRejectedValue(new Error("Network failure"));
    const response = await GET(new NextRequest("https://companion.example/auth/callback?provider=google&code=valid&next=%2Fcampaigns"));
    const location = new URL(response.headers.get("location")!);
    expect(location.searchParams.get("error")).toBe("google");
    expect(location.searchParams.get("next")).toBe("/campaigns");
  });

  it("preserves the destination when a link has expired", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: { message: "Expired" } });
    const request = new NextRequest("https://companion.example/auth/callback?code=expired&next=%2Fcampaigns%2Fcompany%3Ftab%3Djournal");
    const response = await GET(request);
    const location = new URL(response.headers.get("location")!);
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("error")).toBe("link");
    expect(location.searchParams.get("next")).toBe("/campaigns/company?tab=journal");
  });

  it.each(["https://untrusted.example", "//untrusted.example"])("rejects external recovery destinations: %s", async (next) => {
    const request = new NextRequest(`https://companion.example/auth/callback?next=${encodeURIComponent(next)}`);
    const response = await GET(request);
    const location = new URL(response.headers.get("location")!);
    expect(location.origin).toBe("https://companion.example");
    expect(location.searchParams.get("next")).toBe("/");
  });

  it("continues to the destination after a successful code exchange", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: null });
    const response = await GET(new NextRequest("https://companion.example/auth/callback?code=valid&next=%2Fcampaigns%2Fcompany"));
    expect(exchangeCodeForSession).toHaveBeenCalledWith("valid");
    expect(response.headers.get("location")).toBe("https://companion.example/campaigns/company");
  });
});