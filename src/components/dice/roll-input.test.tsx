// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import { DiceRoller } from "./dice-roller";
import { useRollInput } from "./roll-input";

beforeEach(() => {
  localStorage.clear();
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { configurable: true, value() { this.setAttribute("open", ""); } },
    close: { configurable: true, value() { this.removeAttribute("open"); } },
  });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe.each(["en", "es"] as const)("physical entry (%s)", (locale) => {
  const messages = locale === "en" ? en : es;
  const t = messages.dice;
  it("starts blank, calculates entered faces, and leaves cancelled rolls out of history", async () => {
    const { container } = render(<NextIntlClientProvider locale={locale} messages={messages}><DiceRoller /></NextIntlClientProvider>);
    fireEvent.change(screen.getByLabelText(t.input.mode), { target: { value: "physical" } });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${t.roll}`) }));
    expect(screen.getByRole("button", { name: t.input.calculate }).hasAttribute("disabled")).toBe(true);
    for (const [kind, index, value] of [["feat", 1, "8"], ["success", 1, "4"], ["success", 2, "6"]] as const) {
      fireEvent.change(screen.getByLabelText(t.input[kind].replace("{n}", String(index))), { target: { value } });
    }
    fireEvent.click(screen.getByRole("button", { name: t.input.calculate }));
    await waitFor(() => expect(container.querySelectorAll("article")).toHaveLength(1));
    expect(container.querySelector("article")?.textContent).toContain("18");
    expect((screen.getByLabelText(t.input.mode) as HTMLSelectElement).value).toBe("automatic");
    fireEvent.change(screen.getByLabelText(t.input.mode), { target: { value: "physical" } });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${t.roll}`) }));
    fireEvent.click(screen.getByRole("button", { name: messages.confirmation.cancel }));
    expect(container.querySelectorAll("article")).toHaveLength(1);
    expect(localStorage.getItem("dice.mode")).toBeNull();
  });
});

it("remembers a default without persisting one-roll overrides", () => {
  const mount = () => render(<NextIntlClientProvider locale="en" messages={en}><DiceRoller /></NextIntlClientProvider>);
  const first = mount();
  fireEvent.change(screen.getByLabelText(en.dice.input.mode), { target: { value: "physical" } });
  fireEvent.click(screen.getByRole("button", { name: en.dice.input.remember }));
  expect(localStorage.getItem("dice.mode")).toBe("physical");
  first.unmount();
  mount();
  expect((screen.getByLabelText(en.dice.input.mode) as HTMLSelectElement).value).toBe("physical");
  fireEvent.change(screen.getByLabelText(en.dice.input.mode), { target: { value: "automatic" } });
  expect(localStorage.getItem("dice.mode")).toBe("physical");
});

it("does not commit any part of a cancelled multi-step action", async () => {
  const complete = vi.fn();
  function Harness() {
    const input = useRollInput();
    return <>{input.controls}{input.dialog}<button onClick={() => input.run(() => 0, async (ask) => {
      await ask({ feat: 1 });
      return (await ask({ success: 1 })).successDice[0];
    }, complete)}>Start</button></>;
  }
  render(<NextIntlClientProvider locale="en" messages={en}><Harness /></NextIntlClientProvider>);
  fireEvent.change(screen.getByLabelText(en.dice.input.mode), { target: { value: "physical" } });
  fireEvent.click(screen.getByText("Start"));
  fireEvent.change(screen.getByLabelText("Feat die 1"), { target: { value: "11" } });
  fireEvent.click(screen.getByRole("button", { name: en.dice.input.calculate }));
  await screen.findByLabelText("Success die 1");
  fireEvent.click(screen.getByRole("button", { name: en.confirmation.cancel }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(complete).not.toHaveBeenCalled();
});

it("discards stale entries when the pool changes, and can start a new action", async () => {
  const complete = vi.fn();
  function Harness({ rating }: { rating: number }) {
    const input = useRollInput(rating);
    return <>{input.controls}{input.dialog}<button onClick={() => input.test({ rating }, complete)}>Start</button></>;
  }
  const wrap = (rating: number) => <NextIntlClientProvider locale="en" messages={en}><Harness rating={rating} /></NextIntlClientProvider>;
  const view = render(wrap(1));
  fireEvent.change(screen.getByLabelText(en.dice.input.mode), { target: { value: "physical" } });
  fireEvent.click(screen.getByText("Start"));
  view.rerender(wrap(2));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByRole("alert").textContent).toBe(en.dice.input.changed);
  expect(complete).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Start"));
  expect(screen.getByLabelText("Success die 2")).toBeTruthy();
});

it("keeps the chosen mode usable when preference storage is unavailable", () => {
  render(<NextIntlClientProvider locale="en" messages={en}><DiceRoller /></NextIntlClientProvider>);
  const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("Unavailable"); });
  fireEvent.change(screen.getByLabelText(en.dice.input.mode), { target: { value: "physical" } });
  fireEvent.click(screen.getByRole("button", { name: en.dice.input.remember }));
  expect(screen.getByText(en.dice.input.storage)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /^Roll ·/ }));
  expect(screen.getByRole("dialog", { name: en.dice.input.physical })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: en.confirmation.cancel }));
  write.mockRestore();
  fireEvent.change(screen.getByLabelText(en.dice.input.mode), { target: { value: "automatic" } });
  fireEvent.click(screen.getByRole("button", { name: en.dice.input.remember }));
});
