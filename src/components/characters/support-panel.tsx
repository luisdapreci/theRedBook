"use client";

import { SearchableSelect } from "@/components/ui/searchable-select";
import { useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { Character } from "@/rules/character";
import { SKILLS, type SkillId } from "@/rules/constants";
import type { AvailableSupport } from "@/rules/support";
import { grantSupport, listSupport, revokeSupport } from "@/app/campaigns/support-actions";
import { createActionRequest } from "@/lib/action-request";

export function SupportPanel({ campaignId, characterId, character, party, offers, onOffers }: {
  campaignId: string; characterId: string; character: Character; party: { id: string; name: string }[];
  offers: AvailableSupport[]; onOffers: (offers: AvailableSupport[]) => void;
}) {
  const t = useTranslations("support");
  const terms = useTranslations("terms");
  const recipients = party.filter((hero) => hero.id !== characterId);
  const skills = SKILLS.filter((skill) => character.skills[skill] > 0);
  const [recipientId, setRecipient] = useState("");
  const [skill, setSkill] = useState<SkillId>(skills[0] ?? "lore");
  const [recipientSkill, setRecipientSkill] = useState<SkillId>("craft");
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const request = useRef(createActionRequest());
  const recipient = recipients.some((hero) => hero.id === recipientId) ? recipientId : recipients[0]?.id ?? "";
  const grant = () => startTransition(async () => {
    const input = { supporterId: characterId, recipientId: recipient, skill, recipientSkill };
    const result = await request.current.run({ campaignId, ...input }, (requestId) => grantSupport(campaignId, input, requestId));
    setMessage(t(result.ok ? "offered" : "failed"));
    if (result.ok) onOffers(await listSupport(campaignId));
  });
  return <section className="border-t border-gold/50 pt-3" aria-label={t("title")}>
    <h2 className="font-display text-xl">{t("title")}</h2>
    <div className="mt-2 flex flex-wrap items-end gap-2 text-sm">
      <label className="flex min-w-0 flex-col">{t("recipient")}<SearchableSelect className="h-9 rounded-md border border-ink/30 bg-white/70 px-2" value={recipient} disabled={pending} onChange={(event) => setRecipient(event.target.value)}>{recipients.map((hero) => <option key={hero.id} value={hero.id}>{hero.name}</option>)}</SearchableSelect></label>
      <label className="flex flex-col">{t("supportSkill")}<SearchableSelect className="h-9 rounded-md border border-ink/30 bg-white/70 px-2" value={skill} disabled={pending} onChange={(event) => setSkill(event.target.value as SkillId)}>{skills.map((skill) => <option key={skill} value={skill}>{terms(`skills.${skill}`)}</option>)}</SearchableSelect></label>
      <label className="flex flex-col">{t("recipientSkill")}<SearchableSelect className="h-9 rounded-md border border-ink/30 bg-white/70 px-2" value={recipientSkill} disabled={pending} onChange={(event) => setRecipientSkill(event.target.value as SkillId)}>{SKILLS.map((skill) => <option key={skill} value={skill}>{terms(`skills.${skill}`)}</option>)}</SearchableSelect></label>
      <button type="button" className="h-9 rounded-md bg-blood px-3 text-parchment disabled:opacity-40" disabled={pending || !recipient || !skills.length || character.state.hope < 1} onClick={grant}>{t("offer")}</button>
    </div>
    {message && <p className="mt-2 text-sm text-blood" role="status">{message}</p>}
    <ul className="mt-2 space-y-1 text-sm">{offers.filter((offer) => offer.supporter_id === characterId && offer.campaign_id === campaignId).map((offer) => <li key={offer.id} className="flex flex-wrap items-center gap-2">
      <span>{party.find((hero) => hero.id === offer.recipient_id)?.name ?? "?"}: {terms(`skills.${offer.recipient_skill}`)} (+{offer.dice}d)</span>
      <button type="button" className="rounded-md border border-ink/30 px-2 py-1" disabled={pending} onClick={() => startTransition(async () => { const result = await revokeSupport(campaignId, offer.id); setMessage(t(result.ok ? "revoked" : "failed")); if (result.ok) onOffers(await listSupport(campaignId)); })}>{t("revoke")}</button>
    </li>)}</ul>
  </section>;
}