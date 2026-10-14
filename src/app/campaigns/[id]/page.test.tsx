import { beforeEach, describe, expect, it, vi } from "vitest";
import CampaignPage, { generateMetadata } from "./page";

const database = vi.hoisted(() => ({ from: vi.fn(), read: vi.fn(), user: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from: database.from }) }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: database.user }));
vi.mock("@/components/app-header", () => ({ AppHeader: () => null }));
vi.mock("@/components/campaigns/campaign-hub", () => ({ CampaignHub: () => null }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("next-intl/server", () => ({ getTranslations: async () => () => "Campaigns" }));

const id = "11111111-2222-4333-8444-555555555555";
const user = { id: "user-id", email: "reader@example.com", displayName: "Reader" };
const campaign = { id, name: "The Company", join_code: "code", owner_id: user.id, state: {} };
const props = (value = id) => ({ params: Promise.resolve({ id: value }), searchParams: Promise.resolve({}) });

beforeEach(() => {
  vi.clearAllMocks();
  database.user.mockResolvedValue(user);
  database.read.mockImplementation((table: string) => ({
    data: table === "campaigns" ? campaign
      : table === "campaign_members" ? [{ user_id: user.id, role: "player", character_id: null }]
        : table === "profiles" ? [{ id: user.id, display_name: user.displayName }]
          : table === "encounters" ? null : [],
  }));
  database.from.mockImplementation((table: string) => {
    const query = {
      select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(),
      maybeSingle: () => Promise.resolve(database.read(table)),
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(database.read(table)).then(resolve),
    };
    return query;
  });
});

describe("campaign page loading", () => {
  it("preserves campaign titles and member access", async () => {
    expect(await generateMetadata(props())).toEqual({ title: campaign.name });
    const page = await CampaignPage(props());
    expect(page.props.children[1].props.children.props).toMatchObject({
      campaign: { id, name: campaign.name, isOwner: true },
      me: { userId: user.id, role: "player" },
      members: [{ userId: user.id, displayName: user.displayName }],
      rollTables: [], saruman: null,
    });
  });

  it("starts the campaign query without waiting for the user profile", async () => {
    const pending = Promise.withResolvers<typeof user>();
    database.user.mockReturnValue(pending.promise);
    const page = CampaignPage(props());
    try {
      await vi.waitFor(() => expect(database.user).toHaveBeenCalled());
      expect(database.read).toHaveBeenCalledWith("campaigns");
    } finally {
      pending.resolve(user);
      await page;
    }
  });

  it("rejects non-members and does not fetch invalid IDs", async () => {
    await expect(CampaignPage(props("invalid"))).rejects.toThrow("NOT_FOUND");
    expect(database.from).not.toHaveBeenCalled();
    database.user.mockResolvedValue({ ...user, id: "non-member" });
    await expect(CampaignPage(props())).rejects.toThrow("NOT_FOUND");
    expect(await generateMetadata(props())).toEqual({ title: "Campaigns" });
  });

  it("does not render a campaign if authentication fails", async () => {
    database.user.mockRejectedValue(new Error("LOGIN"));
    await expect(CampaignPage(props())).rejects.toThrow("LOGIN");
  });
});
