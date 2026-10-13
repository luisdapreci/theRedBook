"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { sendMagicLink, type LoginState } from "./actions";

export function LoginForm({ next }: { next: string }) {
  const t = useTranslations("login");
  const [state, action, pending] = useActionState<LoginState, FormData>(sendMagicLink, {
    status: "idle",
  });

  if (state.status === "sent") {
    return <p className="rounded-md border border-gold/40 bg-parchment-dark/40 p-4">{t("sent")}</p>;
  }

  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="next" value={next} />
      <label htmlFor="email" className="text-sm font-semibold">
        {t("email")}
      </label>
      <input
        id="email"
        name="email"
        type="email"
        autoComplete="email"
        required
        className="rounded-md border border-ink/30 bg-white/70 px-3 py-2 text-base outline-none focus:border-blood focus:ring-2 focus:ring-blood/30"
      />
      {state.status === "invalid" && (
        <p role="alert" className="text-sm text-blood">
          {t("invalidEmail")}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="mt-2 rounded-md bg-blood px-4 py-2 font-semibold text-parchment transition hover:bg-blood-dark disabled:opacity-60"
      >
        {t("submit")}
      </button>
    </form>
  );
}
