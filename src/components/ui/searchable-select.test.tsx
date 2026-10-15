// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import { SearchableSelect } from "./searchable-select";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function Fixture({ locale = "en", disabled = false, onChange = vi.fn() }: {
  locale?: "en" | "es"; disabled?: boolean; onChange?: (value: string) => void;
}) {
  const [value, setValue] = useState("chief");
  return <NextIntlClientProvider locale={locale} messages={locale === "en" ? en : es}>
    <label>Adversary<SearchableSelect value={value} disabled={disabled} onChange={(event) => {
      setValue(event.target.value);
      onChange(event.target.value);
    }}>
      <option value="chief">Great Orc Chief (level 7)</option>
      <option value="guard" disabled>Orc Guard (level 4)</option>
      <optgroup label="Mordor">
        <option value="fanatic">Udûn-orc Fanatic (level 4)</option>
        <option value="archer">Goblin Archer (level 2)</option>
      </optgroup>
      <optgroup label="Unavailable" disabled>
        <option value="soldier">Orc Soldier (level 3)</option>
      </optgroup>
    </SearchableSelect></label>
    <button type="button">Next field</button>
  </NextIntlClientProvider>;
}

function open() {
  const select = screen.getByRole<HTMLSelectElement>("combobox", { name: "Adversary" });
  fireEvent.click(select);
  return select;
}

describe("SearchableSelect", () => {
  it.each(["en", "es"] as const)("searches accents and case, commits once and restores focus (%s)", (locale) => {
    const onChange = vi.fn();
    render(<Fixture locale={locale} onChange={onChange} />);
    const select = open();
    const search = screen.getByRole("combobox", { name: (locale === "en" ? en : es).dropdown.search });
    expect(document.activeElement).toBe(search);
    fireEvent.change(search, { target: { value: "  UDUN  " } });
    expect(screen.getAllByRole("option")).toHaveLength(1);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("option", { name: /Udûn-orc Fanatic/ }));
    expect(select.value).toBe("fanatic");
    expect(onChange).toHaveBeenCalledExactlyOnceWith("fanatic");
    expect(document.activeElement).toBe(select);
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("navigates with arrows and Home/End, skipping disabled options and groups", () => {
    render(<Fixture />);
    const select = screen.getByRole("combobox", { name: "Adversary" });
    fireEvent.keyDown(select, { key: "ArrowDown" });
    const search = screen.getByRole("combobox", { name: en.dropdown.search });
    const list = screen.getByRole("listbox");
    expect(within(list).getByRole("option", { name: /Orc Guard/ }).getAttribute("aria-disabled")).toBe("true");
    expect(within(list).getByRole("option", { name: /Orc Soldier/ }).getAttribute("aria-disabled")).toBe("true");
    fireEvent.keyDown(search, { key: "ArrowDown" });
    expect(document.getElementById(search.getAttribute("aria-activedescendant")!)?.textContent).toContain("Udûn");
    fireEvent.keyDown(search, { key: "End" });
    expect(document.getElementById(search.getAttribute("aria-activedescendant")!)?.textContent).toContain("Goblin");
    fireEvent.keyDown(search, { key: "Home" });
    fireEvent.keyDown(search, { key: "ArrowDown" });
    fireEvent.keyDown(search, { key: "Enter" });
    expect((select as HTMLSelectElement).value).toBe("fanatic");
  });

  it("searches group labels, announces no matches and cancels without selecting", () => {
    const onChange = vi.fn();
    render(<Fixture onChange={onChange} />);
    const select = open();
    const search = screen.getByRole("combobox", { name: en.dropdown.search });
    fireEvent.change(search, { target: { value: "mordor" } });
    expect(screen.getAllByRole("option")).toHaveLength(2);
    fireEvent.change(search, { target: { value: "no-such-adversary" } });
    expect(screen.getByRole("status").textContent).toBe(en.dropdown.empty);
    expect(search.getAttribute("aria-activedescendant")).toBeNull();
    fireEvent.keyDown(search, { key: "Enter" });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(search, { key: "Escape" });
    expect(select.value).toBe("chief");
    expect(document.activeElement).toBe(select);
    open();
    expect(screen.getByRole<HTMLInputElement>("combobox", { name: en.dropdown.search }).value).toBe("");
    fireEvent.pointerDown(screen.getByRole("button", { name: "Next field" }));
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("opens on typed characters and lets Tab leave without changing selection", () => {
    render(<Fixture />);
    const select = screen.getByRole<HTMLSelectElement>("combobox", { name: "Adversary" });
    fireEvent.keyDown(select, { key: "g" });
    const search = screen.getByRole<HTMLInputElement>("combobox", { name: en.dropdown.search });
    expect(search.value).toBe("g");
    expect(fireEvent.keyDown(search, { key: "Tab" })).toBe(true);
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(document.activeElement).toBe(select);
    expect(select.value).toBe("chief");
  });

  it("prevents the device picker and does not open disabled controls", () => {
    const view = render(<Fixture />);
    const select = screen.getByRole("combobox", { name: "Adversary" });
    expect(fireEvent.pointerDown(select)).toBe(false);
    expect(fireEvent.mouseDown(select)).toBe(false);
    expect(fireEvent.click(select)).toBe(false);
    fireEvent.keyDown(screen.getByRole("combobox", { name: en.dropdown.search }), { key: "Escape" });
    view.rerender(<Fixture disabled />);
    fireEvent.click(select);
    fireEvent.keyDown(select, { key: "ArrowDown" });
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("ignores disabled choices and reselecting the current option", () => {
    const onChange = vi.fn();
    render(<Fixture onChange={onChange} />);
    open();
    fireEvent.click(screen.getByRole("option", { name: /Orc Guard/ }));
    fireEvent.click(screen.getByRole("option", { name: /Orc Soldier/ }));
    expect(screen.getByRole("listbox")).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("option", { name: /Great Orc Chief/ }));
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each([{ key: "F4" }, { key: "ArrowDown", altKey: true }])("replaces native keyboard picker shortcuts (%j)", (shortcut) => {
    render(<Fixture />);
    const select = screen.getByRole("combobox", { name: "Adversary" });
    expect(fireEvent.keyDown(select, shortcut)).toBe(false);
    expect(screen.getByRole("listbox")).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("combobox", { name: en.dropdown.search }), { key: "ArrowUp", altKey: true });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(document.activeElement).toBe(select);
  });

  it("retains labels, numeric/empty values, native form events and reset behavior", () => {
    const changed = vi.fn();
    render(<NextIntlClientProvider locale="en" messages={en}>
      <form aria-label="Filters" onChange={(event) => {
        expect(event.target).toBeInstanceOf(HTMLSelectElement);
        changed(new FormData(event.currentTarget).get("level"));
      }}>
        <label htmlFor="level">Level</label>
        <SearchableSelect id="level" name="level" defaultValue={2}>
          <option value="">Any level</option><option value={2}>Two</option><option value={7}>Seven</option>
        </SearchableSelect>
      </form>
    </NextIntlClientProvider>);
    const form = screen.getByRole<HTMLFormElement>("form");
    const select = screen.getByLabelText<HTMLSelectElement>("Level");
    fireEvent.click(select);
    fireEvent.change(screen.getByRole("combobox", { name: en.dropdown.search }), { target: { value: "Seven" } });
    expect(changed).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole("combobox", { name: en.dropdown.search }), { key: "Enter" });
    expect(changed).toHaveBeenCalledExactlyOnceWith("7");
    expect(new FormData(form).get("level")).toBe("7");
    fireEvent.click(select);
    fireEvent.click(screen.getByRole("option", { name: "Any level" }));
    expect(new FormData(form).get("level")).toBe("");
    fireEvent.click(select);
    act(() => form.reset());
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(select.value).toBe("2");
    expect(new FormData(form).get("level")).toBe("2");
  });

  it("refreshes dynamic options and closes if the control becomes disabled", async () => {
    const view = render(<Fixture />);
    const select = open();
    act(() => select.add(new Option("New foe", "new")));
    expect(await screen.findByRole("option", { name: "New foe" })).toBeTruthy();
    view.rerender(<Fixture disabled />);
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    view.rerender(<Fixture />);
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("fits a narrow viewport and opens above a low control", () => {
    render(<Fixture />);
    const select = screen.getByRole("combobox", { name: "Adversary" });
    vi.spyOn(select, "getBoundingClientRect").mockReturnValue({ x: 260, y: 700, width: 200, height: 40, left: 260, top: 700, right: 460, bottom: 740, toJSON() {} });
    vi.spyOn(window, "innerWidth", "get").mockReturnValue(360);
    vi.spyOn(window, "innerHeight", "get").mockReturnValue(800);
    fireEvent.click(select);
    const menu = screen.getByRole("listbox").parentElement!;
    expect(menu.style.width).toBe("280px");
    expect(menu.style.left).toBe("72px");
    expect(menu.style.top).toBe("696px");
    expect(menu.style.maxHeight).toBe("360px");
    expect(menu.style.transform).toBe("translateY(-100%)");
  });
});
