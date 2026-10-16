// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { InstallAppButton, InstallAppProvider } from "./install-app";
import en from "../../messages/en.json";
import es from "../../messages/es.json";

let media: EventTarget & { matches: boolean };

beforeEach(() => {
  media = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", vi.fn(() => media));
});
afterEach(() => { cleanup(); window.localStorage.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function Menu({ locale = "en", visible = true }: { locale?: "en" | "es"; visible?: boolean }) {
  return (
    <NextIntlClientProvider locale={locale} messages={locale === "es" ? es : en}>
      <InstallAppProvider>{visible && <InstallAppButton />}</InstallAppProvider>
    </NextIntlClientProvider>
  );
}

function offerInstall(outcome: "accepted" | "dismissed" = "accepted", prompt = vi.fn(async () => {})) {
  const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
    prompt,
    userChoice: Promise.resolve({ outcome }),
  });
  act(() => { window.dispatchEvent(event); });
  return event;
}

describe("main menu installation", () => {
  it.each(["en", "es"] as const)("opens the native prompt only after a click (%s)", async (locale) => {
    render(<Menu locale={locale} />);
    const event = offerInstall();
    expect(event.defaultPrevented).toBe(true);
    expect(event.prompt).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: (locale === "es" ? es : en).installApp.button }));
    await screen.findByText((locale === "es" ? es : en).installApp.accepted);
    expect(event.prompt).toHaveBeenCalledOnce();
    act(() => { window.dispatchEvent(new Event("appinstalled")); });
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows browser guidance when no native prompt is available", () => {
    render(<Menu />);
    fireEvent.click(screen.getByRole("button", { name: en.installApp.button }));
    expect(screen.getByRole("status").textContent).toBe(en.installApp.browser);
    expect(screen.getByRole("button").getAttribute("aria-describedby")).toBe(screen.getByRole("status").id);
  });

  it.each([
    { userAgent: "iPhone", platform: "iPhone", maxTouchPoints: 1 },
    { userAgent: "Macintosh", platform: "MacIntel", maxTouchPoints: 5 },
  ])("shows iOS guidance, including desktop-mode iPads (%j)", (navigator) => {
    vi.stubGlobal("navigator", navigator);
    render(<Menu locale="es" />);
    fireEvent.click(screen.getByRole("button", { name: es.installApp.button }));
    expect(screen.getByRole("status").textContent).toBe(es.installApp.ios);
  });

  it("does not reuse a dismissed event and accepts a fresh offer", async () => {
    render(<Menu />);
    const first = offerInstall("dismissed");
    fireEvent.click(screen.getByRole("button"));
    await screen.findByText(en.installApp.dismissed);
    fireEvent.click(screen.getByRole("button"));
    expect(first.prompt).toHaveBeenCalledOnce();
    expect(screen.getByText(en.installApp.browser)).toBeTruthy();
    const next = offerInstall();
    fireEvent.click(screen.getByRole("button"));
    await screen.findByText(en.installApp.accepted);
    expect(next.prompt).toHaveBeenCalledOnce();
    expect(screen.queryByText(en.installApp.browser)).toBeNull();
  });

  it("prevents duplicate prompts while the browser is responding", async () => {
    let finish!: () => void;
    render(<Menu />);
    const prompt = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    offerInstall("accepted", prompt);
    fireEvent.click(screen.getByRole("button"));
    const button = screen.getByRole("button", { name: en.installApp.prompting });
    expect(button.hasAttribute("disabled")).toBe(true);
    fireEvent.click(button);
    expect(prompt).toHaveBeenCalledOnce();
    await act(async () => { finish(); });
    await screen.findByText(en.installApp.accepted);
  });

  it("reports prompt errors and allows a fresh prompt", async () => {
    render(<Menu />);
    const failed = offerInstall("accepted", vi.fn(async () => { throw new Error("Prompt blocked"); }));
    fireEvent.click(screen.getByRole("button"));
    expect((await screen.findByRole("alert")).textContent).toBe(en.installApp.error);
    fireEvent.click(screen.getByRole("button"));
    expect(failed.prompt).toHaveBeenCalledOnce();
    const next = offerInstall();
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(next.prompt).toHaveBeenCalledOnce());
    await screen.findByText(en.installApp.accepted);
  });

  it("retains the deferred prompt while navigating to and from the main menu", async () => {
    const view = render(<Menu visible={false} />);
    const event = offerInstall();
    view.rerender(<Menu />);
    view.rerender(<Menu visible={false} />);
    view.rerender(<Menu />);
    fireEvent.click(screen.getByRole("button"));
    await screen.findByText(en.installApp.accepted);
    expect(event.prompt).toHaveBeenCalledOnce();
  });

  it("hides the button in standalone mode and reacts to display-mode changes", () => {
    media.matches = true;
    render(<Menu />);
    expect(screen.queryByRole("button")).toBeNull();
    act(() => { media.matches = false; media.dispatchEvent(new Event("change")); });
    expect(screen.getByRole("button")).toBeTruthy();
    act(() => { media.matches = true; media.dispatchEvent(new Event("change")); });
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("hides the button in iOS standalone mode", () => {
    vi.stubGlobal("navigator", { standalone: true });
    render(<Menu />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("remembers an installation after the provider is remounted", async () => {
    const view = render(<Menu />);
    act(() => { window.dispatchEvent(new Event("appinstalled")); });
    expect(screen.queryByRole("button")).toBeNull();
    view.unmount();

    render(<Menu />);
    await waitFor(() => expect(screen.queryByRole("button")).toBeNull());
    expect(window.localStorage.getItem("red-book-companion-installed")).toBe("true");
  });

  it("removes browser listeners on unmount", () => {
    const view = render(<Menu />);
    view.unmount();
    expect(offerInstall().defaultPrevented).toBe(false);
  });
});
