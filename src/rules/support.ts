import type { Character } from "./character";
import type { SkillId } from "./constants";
import { hasCurse } from "./treasure";
import { z } from "zod";
import { SKILLS } from "./constants";
import type { RollChoices } from "./rolls";
import type { Encounter } from "./combat";

export const supportOfferSchema = z.object({
  id: z.uuid(), campaign_id: z.uuid(), supporter_id: z.uuid(), recipient_id: z.uuid(),
  skill: z.enum(SKILLS), recipient_skill: z.enum(SKILLS), granted_by: z.uuid(),
  encounter_id: z.uuid().nullable(), round: z.number().int().nullable(), expires_at: z.string(),
  used_by: z.uuid().nullable(), revoked: z.boolean(),
});
export type SupportOffer = z.infer<typeof supportOfferSchema>;
export type AvailableSupport = SupportOffer & { dice: 1 | 2; supporterName: string };

export function resolveSupport(party: Record<string, Character>, recipientId: string, skill: SkillId, choices: RollChoices, offer?: SupportOffer, encounter?: Encounter): { choices: RollChoices; supporterId: string | null } | { error: "invalidSupport" } {
  if (!choices.supportId) return choices.supported || choices.supportedByFocus ? { error: "invalidSupport" as const } : { choices, supporterId: null };
  if (!offer || offer.id !== choices.supportId || offer.recipient_id !== recipientId || offer.recipient_skill !== skill || offer.revoked || offer.used_by || Date.parse(offer.expires_at) <= Date.now()
    || offer.encounter_id !== (encounter?.instanceId ?? null) || offer.round !== (encounter?.round ?? null)
    || encounter?.escaped.some((id) => id === recipientId || id === offer.supporter_id)) return { error: "invalidSupport" as const };
  const bonus = supportBonus(party, recipientId, offer.supporter_id, offer.skill);
  if ("error" in bonus) return bonus;
  return { choices: { ...choices, supported: true, supportedByFocus: bonus.dice === 2 }, supporterId: offer.supporter_id };
}

export function supportBonus(party: Record<string, Character>, recipientId: string, supporterId: string, skill: SkillId): { dice: 1 | 2 } | { error: "invalidSupport" } {
  const recipient = party[recipientId];
  const supporter = party[supporterId];
  if (!recipient || !supporter || recipientId === supporterId || supporter.retired || supporter.succumbed || supporter.state.dying || supporter.state.endurance === 0 || supporter.state.conditions.includes("unconscious")) return { error: "invalidSupport" };
  if (supporter.state.hope < 1 || supporter.state.conditions.includes("daunted") || hasCurse(supporter, "malice") || supporter.skills[skill] < 1) return { error: "invalidSupport" };
  const namedFocus = supporter.fellowshipFocus === recipient.name && Object.values(party).filter((hero) => hero.name === recipient.name).length === 1;
  const focus = !supporter.striderMode && (supporter.fellowshipFocus === recipientId || namedFocus);
  return { dice: focus ? 2 : 1 };
}