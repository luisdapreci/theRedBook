"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { createCampaign, joinCampaign, type FormState } from "@/app/campaigns/actions";

const input = "h-11 flex-1 rounded-md border border-ink/30 bg-white/70 px-3";
const button = "h-11 rounded-md bg-blood px-4 font-display text-parchment disabled:opacity-50";

export function CampaignForms() {
  const t = useTranslations("campaigns");
  const [createState, create, creating] = useActionState<FormState, FormData>(createCampaign, {});
  const [joinState, join, joining] = useActionState<FormState, FormData>(joinCampaign, {});

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <form action={create} className="flex flex-col gap-2 rounded-lg border border-gold/50 bg-parchment-light p-4">
        <label htmlFor="campaign-name" className="font-display text-lg">
          {t("create")}
        </label>
        <p className="text-sm text-ink/70">{t("createHelp")}</p>
        <div className="flex gap-2">
          <input id="campaign-name" name="name" required maxLength={80} className={input} placeholder={t("namePlaceholder")} />
          <button type="submit" disabled={creating} className={button}>
            {t("createButton")}
          </button>
        </div>
        {createState.error && <p role="alert" className="text-sm text-blood">{t(`errors.${createState.error}`)}</p>}
      </form>
      <form action={join} className="flex flex-col gap-2 rounded-lg border border-gold/50 bg-parchment-light p-4">
        <label htmlFor="join-code" className="font-display text-lg">
          {t("join")}
        </label>
        <p className="text-sm text-ink/70">{t("joinHelp")}</p>
        <div className="flex gap-2">
          <input
            id="join-code"
            name="code"
            required
            maxLength={8}
            autoCapitalize="characters"
            autoComplete="off"
            className={`${input} uppercase tracking-widest`}
            placeholder="A1B2C3D4"
          />
          <button type="submit" disabled={joining} className={button}>
            {t("joinButton")}
          </button>
        </div>
        {joinState.error && <p role="alert" className="text-sm text-blood">{t(`errors.${joinState.error}`)}</p>}
      </form>
    </div>
  );
}
