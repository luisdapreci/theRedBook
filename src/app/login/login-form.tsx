"use client";

import { useActionState, useEffect, useState } from "react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { sendMagicLink, signInWithGoogle, type GoogleLoginState, type LoginState } from "./actions";

export function GoogleSignInForm({ next }: { next: string }) {
  const t = useTranslations("login");
  const [state, action, pending] = useActionState<GoogleLoginState, FormData>(signInWithGoogle, { status: "idle" });

  return (
    <form action={action} aria-busy={pending} className="flex min-w-0 flex-col gap-3">
      <input type="hidden" name="next" value={next} />
      <button
        type="submit"
        disabled={pending}
        className="flex min-h-11 w-full items-center justify-center gap-3 rounded-md border border-ink/40 bg-white px-3 py-2 text-sm font-semibold text-ink transition hover:bg-white/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blood disabled:opacity-60"
      >
        <Image src="/icons/google.png" alt="" width={20} height={20} className="h-5 w-5 shrink-0 object-contain" />
        <span>{t(pending ? "googlePending" : "google")}</span>
      </button>
      {state.status === "error" && <p role="alert" className="text-sm text-blood">{t("googleError")}</p>}
    </form>
  );
}

export function LoginForm({ next }: { next: string }) {
  const t = useTranslations("login");
  const [email, setEmail] = useState("");
  const [editing, setEditing] = useState(true);
  const [retryAt, setRetryAt] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const [state, action, pending] = useActionState<LoginState | { status: "unavailable" }, FormData>(
    async (_previous, formData) => {
      try {
        const result = await sendMagicLink({ status: "idle" }, formData);
        if (result.status === "sent") {
          setEmail(String(formData.get("email") ?? "").trim());
          setEditing(false);
          setRemaining(60);
          setRetryAt(Date.now() + 60_000);
        }
        return result;
      } catch {
        return { status: "unavailable" };
      }
    },
    { status: "idle" },
  );

  useEffect(() => {
    if (!retryAt) return;
    const timer = window.setInterval(() => {
      const seconds = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
      setRemaining(seconds);
      if (seconds === 0) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retryAt]);

  return (
    <form action={action} aria-busy={pending} className="flex min-w-0 flex-col gap-3">
      <input type="hidden" name="next" value={next} />
      {editing ? (
        <>
          <label htmlFor="email" className="text-sm font-semibold">{t("email")}</label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus={state.status === "sent"}
            maxLength={254}
            required
            readOnly={pending}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={state.status === "invalid" || undefined}
            aria-describedby={state.status === "invalid" ? "email-error" : undefined}
            className="min-w-0 rounded-md border border-ink/30 bg-white/70 px-3 py-2 text-base outline-none focus:border-blood focus:ring-2 focus:ring-blood/30"
          />
        </>
      ) : (
        <>
          <input type="hidden" name="email" value={email} />
          <div role="status" className="min-w-0 space-y-2">
            <h3 className="font-display text-lg text-blood">{t("checkInbox")}</h3>
            <p className="break-words text-sm">{t("sent", { email })}</p>
          </div>
        </>
      )}
      {state.status === "invalid" && (
        <p id="email-error" role="alert" className="text-sm text-blood">
          {t("invalidEmail")}
        </p>
      )}
      {state.status === "unavailable" && (
        <p role="alert" className="text-sm text-blood">{t("unavailable")}</p>
      )}
      <button
        type="submit"
        disabled={pending || remaining > 0}
        className="mt-2 min-h-11 rounded-md bg-blood px-4 py-2 font-semibold text-parchment transition hover:bg-blood-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blood disabled:opacity-60"
      >
        {pending ? t("sending") : remaining > 0 ? t("retryIn", { seconds: remaining }) : t(editing ? "submit" : "resend")}
      </button>
      {!editing && (
        <button
          type="button"
          disabled={pending}
          onClick={() => setEditing(true)}
          className="min-h-11 text-sm font-semibold text-blood underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blood disabled:opacity-60"
        >
          {t("changeEmail")}
        </button>
      )}
    </form>
  );
}
