// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../../../messages/en.json";
import { getCoreContent } from "@/content";
import { campaignStateSchema } from "@/lib/campaign";
import { CampaignHub } from "./campaign-hub";
import { updateCampaignState } from "@/app/campaigns/actions";

const realtime = vi.hoisted(() => ({
  refresh: vi.fn(),
  removeChannel: vi.fn(),
  subscriptions: [] as ((status: string) => void)[],
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/app/campaigns/actions", () => ({
  updateCampaignState: vi.fn().mockResolvedValue({ ok: true }),
  setMyCharacter: vi.fn(), deleteCampaign: vi.fn(), leaveCampaign: vi.fn(),
}));
const router = { refresh: realtime.refresh };
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    channel: () => {
      const channel = {
        on: vi.fn().mockReturnThis(),
        subscribe: (callback: (status: string) => void) => { realtime.subscriptions.push(callback); return channel; },
        track: vi.fn(),
        presenceState: () => ({}),
      };
      return channel;
    },
    removeChannel: realtime.removeChannel,
  }),
}));

beforeEach(() => { vi.clearAllMocks(); realtime.subscriptions.length = 0; vi.mocked(updateCampaignState).mockResolvedValue({ ok: true }); });
afterEach(cleanup);

it("refreshes on realtime reconnection and adopts fresh server snapshots without remounting", () => {
  const state = campaignStateSchema.parse({});
  const content = getCoreContent();
  const members: [] = [];
  const view = (next: typeof state) => <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
    <CampaignHub campaign={{ id: "campaign", name: "Audit", joinCode: "12345678", isOwner: true, state: next }}
      me={{ userId: "user", displayName: "Owner", role: "loremaster", characterId: null }}
      members={members} initialRolls={[]} myCharacters={[]} content={content} />
  </NextIntlClientProvider>;
  const rendered = render(view(state));
  act(() => realtime.subscriptions[0]("SUBSCRIBED"));
  expect(realtime.refresh).toHaveBeenCalledTimes(1);
  rendered.rerender(view({ ...state, patrons: ["gandalf"], fellowship: 2, fellowshipMax: 3,
    songs: [{ uid: "audit-song", title: "Saved song", kind: "walking", used: false }] }));
  expect(screen.getByText(/Saved song/)).toBeTruthy();
  expect(screen.getByText("Gandalf the Grey")).toBeTruthy();
  expect(screen.queryByText("No Patron yet.")).toBeNull();
  expect(realtime.subscriptions).toHaveLength(1);
  act(() => realtime.subscriptions[0]("SUBSCRIBED"));
  expect(realtime.refresh).toHaveBeenCalledTimes(2);
  act(() => window.dispatchEvent(new PopStateEvent("popstate")));
  expect(realtime.refresh).toHaveBeenCalledTimes(3);
  rendered.unmount();
  act(() => window.dispatchEvent(new PopStateEvent("popstate")));
  expect(realtime.refresh).toHaveBeenCalledTimes(3);
  expect(realtime.removeChannel).toHaveBeenCalledTimes(1);
});

it("shows failed campaign saves and retries the unchanged patch", async () => {
  vi.mocked(updateCampaignState).mockResolvedValueOnce({ ok: false });
  render(<NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
    <CampaignHub campaign={{ id: "campaign", name: "Audit", joinCode: "12345678", isOwner: true, state: campaignStateSchema.parse({}) }}
      me={{ userId: "user", displayName: "Owner", role: "loremaster", characterId: null }}
      members={[]} initialRolls={[]} myCharacters={[]} content={getCoreContent()} />
  </NextIntlClientProvider>);
  fireEvent.click(screen.getByRole("button", { name: "+ Current Fellowship rating" }));
  expect((await screen.findByRole("alert")).textContent).toContain(en.campaigns.saveFailed);
  fireEvent.click(screen.getByRole("button", { name: en.characters.retrySave }));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  expect(updateCampaignState).toHaveBeenNthCalledWith(1, "campaign", { fellowshipMax: 1 });
  expect(updateCampaignState).toHaveBeenNthCalledWith(2, "campaign", { fellowshipMax: 1 });
});
