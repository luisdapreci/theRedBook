"use client";

import { useCallback, useId, useLayoutEffect, useRef, useState, type ComponentPropsWithoutRef, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";

type Props = Omit<ComponentPropsWithoutRef<"select">, "multiple" | "size" | "onPointerDown" | "onMouseDown" | "onClick" | "onKeyDown">;
type Option = { index: number; value: string; label: string; disabled: boolean; group: string };

const normalize = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase();
const readOptions = (select: HTMLSelectElement): Option[] => Array.from(select.options, (option, index) => {
  const group = option.parentElement instanceof HTMLOptGroupElement ? option.parentElement : null;
  return { index, value: option.value, label: option.label, disabled: option.disabled || Boolean(group?.disabled), group: group?.label ?? "" };
});

function SelectMenu({ select, listId, initialQuery, onClose, onChoose }: {
  select: HTMLSelectElement;
  listId: string;
  initialQuery: string;
  onClose: () => void;
  onChoose: (index: number) => void;
}) {
  const t = useTranslations("dropdown");
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [options, setOptions] = useState(() => readOptions(select));
  const [query, setQuery] = useState(initialQuery);
  const [activeIndex, setActiveIndex] = useState(select.selectedIndex);
  const [position, setPosition] = useState<CSSProperties>({});
  const filtered = options.filter((option) => normalize(`${option.label} ${option.group}`).includes(normalize(query.trim())));
  const enabled = filtered.filter((option) => !option.disabled);
  const active = enabled.find((option) => option.index === activeIndex) ?? enabled[0];

  const dismiss = () => {
    select.focus({ preventScroll: true });
    onClose();
  };

  const choose = (option: Option) => {
    const current = select.options[option.index];
    if (select.matches(":disabled") || !current || current.value !== option.value || current.matches(":disabled")) return;
    dismiss();
    onChoose(option.index);
  };

  useLayoutEffect(() => {
    const positionMenu = () => {
      const rect = select.getBoundingClientRect();
      const viewport = window.visualViewport;
      const left = (viewport?.offsetLeft ?? 0) + 8;
      const top = (viewport?.offsetTop ?? 0) + 8;
      const width = (viewport?.width ?? window.innerWidth) - 16;
      const bottom = top + (viewport?.height ?? window.innerHeight) - 16;
      const below = Math.max(0, bottom - rect.bottom - 4);
      const above = Math.max(0, Math.min(rect.top, bottom) - top - 4);
      const upwards = below < 240 && above > below;
      const menuWidth = Math.min(Math.max(rect.width, 280), width);
      setPosition({
        left: Math.max(left, Math.min(rect.left, left + width - menuWidth)),
        top: upwards ? Math.min(rect.top - 4, bottom) : Math.max(top, rect.bottom + 4),
        width: menuWidth,
        maxHeight: Math.min(360, upwards ? above : below),
        transform: upwards ? "translateY(-100%)" : undefined,
      });
    };
    const outside = (event: Event) => {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target) && event.target !== select) onClose();
    };
    const refreshOptions = () => {
      if (select.matches(":disabled")) onClose();
      else setOptions(readOptions(select));
    };
    const observer = new MutationObserver(refreshOptions);
    observer.observe(select, { childList: true, subtree: true, attributes: true, characterData: true });
    const fieldset = select.closest("fieldset");
    if (fieldset) observer.observe(fieldset, { attributes: true, attributeFilter: ["disabled"] });
    positionMenu();
    searchRef.current?.focus({ preventScroll: true });
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    window.addEventListener("resize", positionMenu);
    window.addEventListener("scroll", positionMenu, true);
    window.visualViewport?.addEventListener("resize", positionMenu);
    window.visualViewport?.addEventListener("scroll", positionMenu);
    select.form?.addEventListener("reset", onClose);
    return () => {
      observer.disconnect();
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      window.removeEventListener("resize", positionMenu);
      window.removeEventListener("scroll", positionMenu, true);
      window.visualViewport?.removeEventListener("resize", positionMenu);
      window.visualViewport?.removeEventListener("scroll", positionMenu);
      select.form?.removeEventListener("reset", onClose);
    };
  }, [select, onClose]);

  useLayoutEffect(() => {
    if (active) document.getElementById(`${listId}-${active.index}`)?.scrollIntoView?.({ block: "nearest" });
  }, [active, listId]);

  return createPortal(
    <div ref={menuRef} style={position} className="fixed z-[100] flex flex-col overflow-hidden rounded-lg border border-gold bg-parchment-light p-1 text-ink shadow-xl">
      <input
        ref={searchRef}
        type="text"
        role="combobox"
        aria-label={t("search")}
        aria-expanded="true"
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active ? `${listId}-${active.index}` : undefined}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        placeholder={t("search")}
        value={query}
        onChange={(event) => {
          event.stopPropagation();
          setQuery(event.target.value);
          setActiveIndex(-1);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape" || event.key === "F4" || (event.altKey && event.key === "ArrowUp")) {
            event.preventDefault();
            event.stopPropagation();
            dismiss();
          } else if (event.key === "Tab") {
            dismiss();
          } else if (event.key === "Enter") {
            event.preventDefault();
            if (active) choose(active);
          } else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
            event.preventDefault();
            const current = enabled.findIndex((option) => option.index === active?.index);
            const next = event.key === "Home" ? 0 : event.key === "End" ? enabled.length - 1
              : Math.max(0, Math.min(enabled.length - 1, current + (event.key === "ArrowDown" ? 1 : -1)));
            setActiveIndex(enabled[next]?.index ?? -1);
          }
        }}
        className="m-1 min-h-11 shrink-0 rounded-md border border-gold/60 bg-white/70 px-3 text-base outline-none focus:border-blood focus:ring-2 focus:ring-blood/20"
      />
      <div id={listId} role="listbox" aria-label={select.getAttribute("aria-label") ?? t("options")} className="min-h-0 overflow-y-auto overscroll-contain">
        {filtered.map((option, index) => (
          <div key={option.index} role="presentation">
            {option.group && option.group !== filtered[index - 1]?.group && (
              <div role="presentation" className="px-3 pb-1 pt-3 font-display text-xs text-blood">{option.group}</div>
            )}
            <div
              id={`${listId}-${option.index}`}
              role="option"
              aria-selected={select.selectedIndex === option.index}
              aria-disabled={option.disabled || undefined}
              aria-label={option.group ? `${option.group}: ${option.label}` : undefined}
              onPointerMove={() => { if (!option.disabled) setActiveIndex(option.index); }}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(option)}
              className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-base leading-snug [overflow-wrap:anywhere] ${
                option.disabled ? "cursor-not-allowed opacity-40"
                  : active?.index === option.index ? "bg-blood text-parchment"
                    : select.selectedIndex === option.index ? "bg-gold/15 font-semibold text-blood" : "hover:bg-gold/10"
              }`}
            >
              <span className="min-w-0 flex-1">{option.label}</span>
              {select.selectedIndex === option.index && <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2"><path d="m4 10 4 4 8-8" /></svg>}
            </div>
          </div>
        ))}
        {filtered.length === 0 && <p role="status" className="px-3 py-4 text-sm text-ink/70">{t("empty")}</p>}
      </div>
    </div>,
    select.closest("dialog") ?? document.body,
  );
}

/** Enhances the actual form control so labels, validation and GET forms keep working. */
export function SearchableSelect({ className = "", ...props }: Props) {
  const selectRef = useRef<HTMLSelectElement>(null);
  const listId = useId();
  const [menu, setMenu] = useState<{ select: HTMLSelectElement; query: string } | null>(null);
  const close = useCallback(() => setMenu(null), []);
  const choose = (index: number) => {
    const select = selectRef.current;
    if (!select || select.selectedIndex === index) return;
    // Keep real change events and form values, including delegated auto-submit handlers.
    select.selectedIndex = index;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const open = (query = "") => {
    const select = selectRef.current;
    if (select && !select.matches(":disabled")) setMenu({ select, query });
  };

  return <>
    <select
      {...props}
      ref={selectRef}
      className={`searchable-select ${className}`}
      aria-expanded={Boolean(menu)}
      aria-controls={menu ? listId : undefined}
      aria-hidden={menu ? true : undefined}
      onPointerDown={(event) => { event.preventDefault(); }}
      onMouseDown={(event) => { event.preventDefault(); }}
      onClick={(event) => {
        event.preventDefault();
        if (menu) close();
        else open();
      }}
      onKeyDown={(event) => {
        if (event.ctrlKey || event.metaKey || event.nativeEvent.isComposing || event.key === "Tab") return;
        if (["ArrowDown", "ArrowUp", "Home", "End", "Enter", " ", "F4"].includes(event.key)) {
          event.preventDefault();
          open();
        } else if (!event.altKey && event.key.length === 1) {
          event.preventDefault();
          open(event.key);
        }
      }}
    />
    {menu && <SelectMenu select={menu.select} listId={listId} initialQuery={menu.query} onClose={close} onChoose={choose} />}
  </>;
}
