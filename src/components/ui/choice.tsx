"use client";

import type { ReactNode } from "react";

export function Chip({
  selected,
  disabled,
  onClick,
  children,
}: {
  selected: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={onClick}
      className={`min-h-9 rounded-full border px-3 text-sm transition disabled:opacity-40 ${
        selected ? "border-blood bg-blood text-parchment" : "border-ink/30 bg-transparent hover:border-blood"
      }`}
    >
      {children}
    </button>
  );
}

export function OptionCard({
  selected,
  onClick,
  title,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`w-full rounded-lg border p-3 text-left transition ${
        selected ? "border-blood bg-parchment-light shadow-md ring-2 ring-blood/30" : "border-gold/40 bg-parchment-light/60 hover:border-blood"
      }`}
    >
      <div className="font-display text-base text-blood">{title}</div>
      {children && <div className="mt-1 text-sm text-ink/80">{children}</div>}
    </button>
  );
}

export function Section({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="font-display text-lg">{title}</h3>
      {children}
    </section>
  );
}
