import { beforeEach, describe, expect, it, vi } from "vitest";
import { getContentRole, visibleContent } from "./content-access";

const getUser = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser } }) }));
vi.mock("next/navigation", () => ({ redirect: () => { throw new Error("LOGIN"); } }));
beforeEach(() => getUser.mockReset());

describe("content access", () => {
  it("trusts only the exact admin-controlled account role", async () => {
    for (const account_role of [undefined, "player", "admin", "Loremaster", null]) {
      getUser.mockResolvedValue({ data: { user: { app_metadata: { account_role }, user_metadata: { account_role: "loremaster" } } }, error: null });
      expect(await getContentRole()).toBe("player");
    }
    getUser.mockResolvedValue({ data: { user: { app_metadata: { account_role: "loremaster" } } }, error: null });
    expect(await getContentRole()).toBe("loremaster");
    getUser.mockResolvedValue({ data: { user: { app_metadata: {} } }, error: null });
    expect(await getContentRole()).toBe("player");
  });

  it("rejects signed-out and failed authentication", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    await expect(getContentRole()).rejects.toThrow("LOGIN");
    getUser.mockResolvedValue({ data: { user: { app_metadata: { account_role: "loremaster" } } }, error: new Error("expired") });
    await expect(getContentRole()).rejects.toThrow("LOGIN");
  });

  it("filters before disclosure and fails closed for unclassified content", () => {
    const entries = [{ id: "shared", visibility: "player" }, { id: "secret", visibility: "loremaster" }, { id: "missing" }, { id: "unknown", visibility: "public" }];
    expect(visibleContent(entries, "player").map((entry) => entry.id)).toEqual(["shared"]);
    expect(visibleContent(entries, "loremaster").map((entry) => entry.id)).toEqual(["shared", "secret"]);
    expect(entries).toHaveLength(4);
  });
});