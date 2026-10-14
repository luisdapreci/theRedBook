"use client";

import type { ReactNode } from "react";
import Link from "next/link";

export function GuideFilterReset({ children }: { children: ReactNode }) {
  return <Link href="/guides" className="py-2 text-sm underline underline-offset-2" onClick={(event) => event.currentTarget.closest("form")?.reset()}>{children}</Link>;
}

export function GuideFilterForm({ children }: { children: ReactNode }) {
  return <form method="get" action="/guides" role="search" className="space-y-4 border-b border-gold/50 pb-5" onChange={(event) => {
    const control = event.target;
    if (control instanceof HTMLSelectElement || (control instanceof HTMLInputElement && control.type === "radio")) event.currentTarget.requestSubmit();
  }}>
    {children}
  </form>;
}