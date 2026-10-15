"use client";

import { useSyncExternalStore } from "react";

export type RollMode = "automatic" | "physical";
const KEY = "dice.mode";
const EVENT = "dice-mode";
let memory: RollMode = "automatic";
let unavailable = false;

function snapshot() {
  try {
    const saved = localStorage.getItem(KEY);
    if (!unavailable) memory = saved === "physical" ? "physical" : "automatic";
  } catch {
    unavailable = true;
  }
  return `${memory}:${unavailable}`;
}

function subscribe(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener(EVENT, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(EVENT, notify);
  };
}

export function useRollMode() {
  const value = useSyncExternalStore(subscribe, snapshot, () => "automatic:false");
  const mode: RollMode = value.startsWith("physical:") ? "physical" : "automatic";
  const remember = (next: RollMode) => {
    memory = next;
    try {
      localStorage.setItem(KEY, next);
      unavailable = false;
    } catch {
      unavailable = true;
    }
    window.dispatchEvent(new Event(EVENT));
  };
  return { mode, remember, unavailable: value.endsWith(":true") };
}
