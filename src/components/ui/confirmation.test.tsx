// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { StrictMode, type ReactNode } from "react";
import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import { ConfirmButton, ConfirmForm } from "./confirmation";
import { RecoveryPanel } from "@/components/characters/sheet-panels";
import { getCoreContent } from "@/content";
import { instantiatePregen } from "@/content/pregens";
import { deriveStats } from "@/rules/character";
import { rollFeat } from "@/rules/tools";

vi.mock("@/rules/tools", async (original) => ({
  ...await original<typeof import("@/rules/tools")>(),
  rollFeat: vi.fn(() => 7),
}));

beforeEach(() => {
  // jsdom does not implement the native dialog API or browser focus trapping.
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value() { this.setAttribute("open", ""); } },
    close: { configurable: true, value() { this.removeAttribute("open"); } },
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

function mount(children: ReactNode, locale: "en" | "es" = "en") {
  return render(<StrictMode><NextIntlClientProvider locale={locale} messages={locale === "en" ? en : es} timeZone="UTC">{children}</NextIntlClientProvider></StrictMode>);
}

describe("in-app confirmations", () => {
  it.each(["en", "es"] as const)("requires explicit confirmation and restores focus (%s)", (locale) => {
    const labels = (locale === "en" ? en : es).confirmation;
    const onConfirm = vi.fn();
    mount(<ConfirmButton message="Continue?" onConfirm={onConfirm}>Action</ConfirmButton>, locale);
    const trigger = screen.getByRole("button", { name: "Action" });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: labels.title });
    expect(dialog.getAttribute("aria-describedby")).toBe(within(dialog).getByText("Continue?").id);
    expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: labels.cancel }));
    expect(document.body.style.overflow).toBe("hidden");
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: labels.cancel }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(document.body.style.overflow).toBe("");
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: labels.confirm }));
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("cancels on Escape and restores scrolling on unmount", () => {
    const onConfirm = vi.fn();
    const result = mount(<ConfirmButton message="Continue?" onConfirm={onConfirm}>Action</ConfirmButton>);
    const trigger = screen.getByRole("button", { name: "Action" });
    trigger.focus();
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onConfirm).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(trigger);
    fireEvent.click(trigger);
    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(trigger);
    result.unmount();
    expect(document.body.style.overflow).toBe("");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("cannot open a disabled action or confirm an action that becomes disabled", () => {
    const onConfirm = vi.fn();
    const wrapper = (disabled: boolean) => <NextIntlClientProvider locale="en" messages={en}><ConfirmButton disabled={disabled} message="Continue?" onConfirm={onConfirm}>Action</ConfirmButton></NextIntlClientProvider>;
    const result = render(wrapper(true));
    fireEvent.click(screen.getByRole("button", { name: "Action" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    result.rerender(wrapper(false));
    fireEvent.click(screen.getByRole("button", { name: "Action" }));
    result.rerender(wrapper(true));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([true, false])("preserves form actions and submits exactly once (submitter: %s)", async (withSubmitter) => {
    const action = vi.fn();
    mount(<ConfirmForm message="Delete this character?" action={action}>
      <input type="hidden" name="characterId" value="hero-1" />
      <button type="submit" name="intent" value="delete">Delete</button>
    </ConfirmForm>);
    const trigger = screen.getByRole<HTMLButtonElement>("button", { name: "Delete" });
    const submit = () => withSubmitter ? fireEvent.click(trigger) : fireEvent.submit(trigger.form!);
    submit();
    expect(action).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(action).not.toHaveBeenCalled();
    submit();
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(action).toHaveBeenCalledOnce());
    const data = action.mock.calls[0][0] as FormData;
    expect(data.get("characterId")).toBe("hero-1");
    expect(data.get("intent")).toBe(withSubmitter ? "delete" : null);
    expect(screen.queryByRole("dialog")).toBeNull();
    submit();
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(action).toHaveBeenCalledOnce();
  });

  it.each(["en", "es"] as const)("rolls the Mirror die only after confirming (%s)", (locale) => {
    const messages = locale === "en" ? en : es;
    const content = getCoreContent();
    const character = instantiatePregen("geira")!;
    const run = vi.fn();
    mount(<RecoveryPanel character={character} derived={deriveStats(content, character)} content={content} busy={false} run={run} openRoll={vi.fn()} />, locale);
    const trigger = screen.getByRole("button", { name: messages.sheet.recovery.mirror });
    fireEvent.click(trigger);
    expect(screen.getByText(messages.sheet.recovery.mirrorConfirm)).toBeTruthy();
    expect(rollFeat).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: messages.confirmation.cancel }));
    expect(run).not.toHaveBeenCalled();
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: messages.confirmation.confirm }));
    expect(rollFeat).toHaveBeenCalledOnce();
    expect(run).toHaveBeenCalledExactlyOnceWith({ type: "gazeMirror", face: 7 });
  });
});
