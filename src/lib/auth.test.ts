import { beforeEach, describe, expect, it, vi } from "vitest";
import { getCurrentUser } from "./auth";

const mocks = vi.hoisted(() => ({
  getClaims: vi.fn(),
  maybeSingle: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getClaims: mocks.getClaims },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: mocks.maybeSingle }) }),
    }),
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => { throw new Error(`Redirect: ${path}`); },
}));

beforeEach(() => {
  mocks.maybeSingle.mockResolvedValue({ data: { display_name: "reader" } });
});

describe("account display names", () => {
  it.each([
    [{ display_name: "Chosen Name", full_name: "Full Name", name: "Name" }, "Chosen Name"],
    [{ full_name: "Full Name", name: "Name" }, "Full Name"],
    [{ name: "Name" }, "Name"],
    [{ display_name: " ", full_name: " Full Name " }, "Full Name"],
    [{ display_name: 42, full_name: null, name: "Name" }, "Name"],
    [{}, "reader"],
    [undefined, "reader"],
  ])("resolves metadata %j", async (user_metadata, expected) => {
    mocks.getClaims.mockResolvedValue({
      data: { claims: { sub: "user-id", email: "reader@example.test", user_metadata } },
    });
    expect(await getCurrentUser()).toEqual({
      id: "user-id", email: "reader@example.test", displayName: expected,
    });
  });

  it("retains the email fallback when neither account nor profile has a name", async () => {
    mocks.getClaims.mockResolvedValue({
      data: { claims: { sub: "user-id", email: "reader@example.test" } },
    });
    mocks.maybeSingle.mockResolvedValue({ data: null });
    expect((await getCurrentUser()).displayName).toBe("reader");
  });

  it("still redirects unauthenticated visitors", async () => {
    mocks.getClaims.mockResolvedValue({ data: null });
    await expect(getCurrentUser()).rejects.toThrow("Redirect: /login");
  });
});
