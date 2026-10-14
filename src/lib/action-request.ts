import type { CampaignState } from "./campaign";

type ActionResponse = { ok: boolean; error?: string; errors?: Record<string, string>; state?: CampaignState; activity?: unknown };

export function createActionRequest() {
  const pending = new Map<string, string>();
  return {
    async run(intent: unknown, submit: (requestId: string) => Promise<ActionResponse>): Promise<ActionResponse> {
      const signature = JSON.stringify(intent, (_key, value) => value && typeof value === "object" && !Array.isArray(value)
        ? Object.fromEntries(Object.entries(value).sort(([first], [second]) => first.localeCompare(second))) : value);
      const requestId = pending.get(signature) ?? crypto.randomUUID();
      pending.set(signature, requestId);
      try {
        const result = await submit(requestId);
        if (result.ok && pending.get(signature) === requestId) pending.delete(signature);
        return result;
      } catch {
        return { ok: false, error: "failed" };
      }
    },
  };
}
