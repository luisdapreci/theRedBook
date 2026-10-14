import { describe, expect, it, vi } from "vitest";
import { createActionRequest } from "./action-request";

describe("retryable action requests", () => {
  it("reuses the same key after an unsuccessful response and rotates after success", async () => {
    const request = createActionRequest();
    const submit = vi.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValue({ ok: true });
    await request.run({ type: "rest" }, submit);
    await request.run({ type: "rest" }, submit);
    await request.run({ type: "rest" }, submit);
    expect(submit.mock.calls[0][0]).toBe(submit.mock.calls[1][0]);
    expect(submit.mock.calls[1][0]).not.toBe(submit.mock.calls[2][0]);
  });

  it("retains failed requests across other actions and property ordering changes", async () => {
    const request = createActionRequest();
    const submit = vi.fn().mockResolvedValue({ ok: false });
    await request.run({ type: "award", points: { skill: 3, adventure: 2 } }, submit);
    await request.run({ type: "rest" }, submit);
    await request.run({ points: { adventure: 2, skill: 3 }, type: "award" }, submit);
    expect(submit.mock.calls[0][0]).toBe(submit.mock.calls[2][0]);
    expect(submit.mock.calls[0][0]).not.toBe(submit.mock.calls[1][0]);
  });

  it("preserves the request key after a network exception", async () => {
    const request = createActionRequest();
    const submit = vi.fn().mockRejectedValueOnce(new Error("connection lost")).mockResolvedValue({ ok: true });
    expect(await request.run({ type: "finishJourney" }, submit)).toEqual({ ok: false, error: "failed" });
    expect((await request.run({ type: "finishJourney" }, submit)).ok).toBe(true);
    expect(submit.mock.calls[0][0]).toBe(submit.mock.calls[1][0]);
  });
});
