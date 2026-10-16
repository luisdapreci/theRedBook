"use client";

import { createContext, useContext, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useTranslations } from "next-intl";

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function isInstallPrompt(event: Event): event is InstallPromptEvent {
  return "prompt" in event && typeof event.prompt === "function" && "userChoice" in event;
}

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator && navigator.standalone === true);
}

function subscribeDisplayMode(onChange: () => void) {
  const media = window.matchMedia("(display-mode: standalone)");
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

type InstallStatus = "idle" | "prompting" | "accepted" | "dismissed" | "error";
const installedStorageKey = "red-book-companion-installed";

function isInstallationRemembered() {
  try {
    return window.localStorage.getItem(installedStorageKey) === "true";
  } catch {
    return false;
  }
}

function subscribeInstallation(onChange: () => void) {
  const onInstalled = () => {
    try {
      window.localStorage.setItem(installedStorageKey, "true");
    } catch {
      // Keep the current session updated even when storage is unavailable.
    }
    onChange();
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === installedStorageKey) onChange();
  };
  window.addEventListener("appinstalled", onInstalled);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener("appinstalled", onInstalled);
    window.removeEventListener("storage", onStorage);
  };
}

const InstallContext = createContext<{
  installed: boolean;
  available: boolean;
  status: InstallStatus;
  install: () => Promise<void>;
} | null>(null);

export function InstallAppProvider({ children }: { children: ReactNode }) {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [status, setStatus] = useState<InstallStatus>("idle");
  const running = useRef(false);
  const standalone = useSyncExternalStore(subscribeDisplayMode, isStandalone, () => true);
  const installed = useSyncExternalStore(subscribeInstallation, isInstallationRemembered, () => false);

  useEffect(() => {
    const onInstalled = () => {
      setPrompt(null);
      setStatus("idle");
    };
    const onPrompt = (event: Event) => {
      if (!isInstallPrompt(event)) return;
      event.preventDefault();
      setPrompt(event);
      setStatus("idle");
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = async () => {
    if (!prompt || running.current) return;
    running.current = true;
    // Browser install events are single-use, including when the user dismisses them.
    setPrompt(null);
    setStatus("prompting");
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      setStatus(choice.outcome);
    } catch {
      setStatus("error");
    } finally {
      running.current = false;
    }
  };

  return (
    <InstallContext.Provider value={{ installed: installed || standalone, available: prompt !== null, status, install }}>
      {children}
    </InstallContext.Provider>
  );
}

export function InstallAppButton() {
  const context = useContext(InstallContext);
  const t = useTranslations("installApp");
  const helpId = useId();
  const [help, setHelp] = useState<"ios" | "browser" | null>(null);
  if (!context) throw new Error("InstallAppButton requires InstallAppProvider");
  if (context.installed) return null;

  const onClick = () => {
    if (context.available) {
      setHelp(null);
      void context.install();
    } else {
      const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      setHelp(ios ? "ios" : "browser");
    }
  };

  return (
    <div className="mb-4 text-sm">
      <button type="button" onClick={onClick} disabled={context.status === "prompting"}
        aria-describedby={help ? helpId : undefined}
        className="min-h-11 rounded-md border border-gold/50 bg-parchment-light px-4 py-2 font-display text-blood shadow-sm transition hover:border-blood hover:shadow-md disabled:opacity-50">
        {t(context.status === "prompting" ? "prompting" : "button")}
      </button>
      {help && <p id={helpId} role="status" className="mt-2 max-w-prose text-ink/80">{t(help)}</p>}
      {context.status !== "idle" && context.status !== "prompting" && (
        <p role={context.status === "error" ? "alert" : "status"} className="mt-2 max-w-prose text-ink/80">
          {t(context.status)}
        </p>
      )}
    </div>
  );
}
