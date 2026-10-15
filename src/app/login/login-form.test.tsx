// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import { sendMagicLink, signInWithGoogle } from "./actions";
import { GoogleSignInForm, LoginForm } from "./login-form";

vi.mock("./actions", () => ({ sendMagicLink: vi.fn(), signInWithGoogle: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
});

function mount(locale: "en" | "es" = "en") {
  render(
    <NextIntlClientProvider locale={locale} messages={locale === "es" ? es : en}>
      <LoginForm next="/campaigns/company" />
    </NextIntlClientProvider>,
  );
}

async function submit(email: string) {
  fireEvent.change(screen.getByRole("textbox"), { target: { value: email } });
  await act(async () => { fireEvent.submit(screen.getByRole("textbox").closest("form")!); });
}

describe("Google sign-in form", () => {
  it.each(["en", "es"] as const)("submits without an email and recovers from errors (%s)", async (locale) => {
    const messages = locale === "es" ? es : en;
    vi.mocked(signInWithGoogle).mockResolvedValue({ status: "error" });
    render(
      <NextIntlClientProvider locale={locale} messages={messages}>
        <GoogleSignInForm next="/campaigns/company" />
        <LoginForm next="/campaigns/company" />
      </NextIntlClientProvider>,
    );
    await act(async () => {
      fireEvent.submit(screen.getByRole("button", { name: messages.login.google }).closest("form")!);
    });
    expect(vi.mocked(signInWithGoogle).mock.calls[0][1].get("next")).toBe("/campaigns/company");
    expect(sendMagicLink).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe(messages.login.googleError);
    expect(screen.getByRole("button", { name: messages.login.google }).hasAttribute("disabled")).toBe(false);
  });

  it("disables the Google button while redirecting", async () => {
    let finish!: (state: { status: "error" }) => void;
    vi.mocked(signInWithGoogle).mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    render(<NextIntlClientProvider locale="en" messages={en}><GoogleSignInForm next="/" /></NextIntlClientProvider>);
    await act(async () => { fireEvent.submit(screen.getByRole("button").closest("form")!); });
    expect(screen.getByRole("button", { name: en.login.googlePending }).hasAttribute("disabled")).toBe(true);
    await act(async () => { finish({ status: "error" }); });
  });
});

describe("sign-in recovery", () => {
  it("confirms the address, waits before resending, and preserves the destination", async () => {
    vi.useFakeTimers();
    vi.mocked(sendMagicLink).mockResolvedValue({ status: "sent" });
    mount();
    await submit("bilbo@example.com");
    expect(screen.getByRole("status").textContent).toContain("bilbo@example.com");
    expect(screen.getByRole("button", { name: "Send again in 60s" }).hasAttribute("disabled")).toBe(true);
    await act(async () => { vi.advanceTimersByTime(60_000); });
    await act(async () => {
      fireEvent.submit(screen.getByRole("button", { name: en.login.resend }).closest("form")!);
    });
    const submitted = vi.mocked(sendMagicLink).mock.calls[1][1];
    expect(submitted.get("email")).toBe("bilbo@example.com");
    expect(submitted.get("next")).toBe("/campaigns/company");
    expect(screen.getByRole("button", { name: "Send again in 60s" }).hasAttribute("disabled")).toBe(true);
  });

  it("lets the user correct the address without bypassing the cooldown", async () => {
    vi.useFakeTimers();
    vi.mocked(sendMagicLink).mockResolvedValue({ status: "sent" });
    mount();
    await submit("bilbo@example.com");
    fireEvent.click(screen.getByRole("button", { name: en.login.changeEmail }));
    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("bilbo@example.com");
    expect(document.activeElement).toBe(screen.getByRole("textbox"));
    expect(screen.getByRole("button").hasAttribute("disabled")).toBe(true);
    await act(async () => { vi.advanceTimersByTime(60_000); });
    await submit("frodo@example.com");
    expect(screen.getByRole("status").textContent).toContain("frodo@example.com");
  });

  it("shows pending feedback and retains the address after a network failure", async () => {
    let rejectRequest!: (reason: Error) => void;
    vi.mocked(sendMagicLink).mockImplementation(() => new Promise((_resolve, reject) => { rejectRequest = reject; }));
    mount();
    await submit("bilbo@example.com");
    expect(screen.getByRole("button", { name: en.login.sending }).hasAttribute("disabled")).toBe(true);
    await act(async () => { rejectRequest(new Error("Network unavailable")); });
    expect(screen.getByRole("alert").textContent).toBe(en.login.unavailable);
    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("bilbo@example.com");
    expect(screen.getByRole("button", { name: en.login.submit }).hasAttribute("disabled")).toBe(false);
  });

  it("associates validation feedback with the email field", async () => {
    vi.mocked(sendMagicLink).mockResolvedValue({ status: "invalid" });
    mount();
    await submit("invalid");
    expect(screen.getByRole("textbox").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("textbox").getAttribute("aria-describedby")).toBe(screen.getByRole("alert").id);
  });

  it.each(["en", "es"] as const)("shows provider failures without confirmation or cooldown (%s)", async (locale) => {
    const messages = locale === "es" ? es : en;
    vi.mocked(sendMagicLink).mockResolvedValue({ status: "unavailable" });
    mount(locale);
    await submit("new-player@example.com");
    expect(screen.getByRole("alert").textContent).toBe(messages.login.unavailable);
    expect(screen.queryByRole("status")).toBeNull();
    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("new-player@example.com");
    expect(screen.getByRole("button", { name: messages.login.submit }).hasAttribute("disabled")).toBe(false);
  });

  it("renders the confirmation and recovery action in Spanish", async () => {
    vi.mocked(sendMagicLink).mockResolvedValue({ status: "sent" });
    mount("es");
    await submit("bilbo@example.com");
    expect(screen.getByRole("status").textContent).toContain(es.login.checkInbox);
    expect(screen.getByRole("button", { name: es.login.changeEmail })).toBeTruthy();
  });
});