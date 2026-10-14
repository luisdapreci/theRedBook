"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { encounterSchema, type Encounter } from "@/rules/combat";
import { activityDataSchema, ACTIVITY_KINDS, type ActivityData, type ActivityKind } from "@/rules/activities";
import { campaignStateSchema, type CampaignState } from "@/lib/campaign";
import { listSupport } from "@/app/campaigns/support-actions";
import type { AvailableSupport } from "@/rules/support";

export type ActiveEncounter = { campaignId: string; encounter: Encounter };
export type ActiveActivities = { campaignId: string; data: Partial<ActivityData> };
export type ActiveCampaign = { id: string; state: CampaignState };
export type PartyMember = { id: string; name: string };

/** Live encounter, journey/council/endeavour and party of the campaigns this hero belongs to, kept in sync over Realtime. */
export function useCampaignEncounter(campaignIds: string[]) {
  const key = campaignIds.join(",");
  const [active, setActive] = useState<ActiveEncounter | null>(null);
  const [activities, setActivities] = useState<ActiveActivities | null>(null);
  const [campaign, setCampaign] = useState<ActiveCampaign | null>(null);
  const [party, setParty] = useState<PartyMember[]>([]);
  const [supportOffers, setSupportOffers] = useState<AvailableSupport[]>([]);

  useEffect(() => {
    const ids = key ? key.split(",") : [];
    if (!ids.length) return;
    const supabase = createClient();
    let cancelled = false;
    const refreshSupport = async () => {
      const offers: AvailableSupport[] = [];
      for (const id of ids) offers.push(...await listSupport(id));
      if (!cancelled) setSupportOffers(offers);
    };
    void refreshSupport();
    const accept = (campaignId: string, data: unknown) => {
      const parsed = encounterSchema.safeParse(data);
      if (!cancelled && parsed.success) setActive({ campaignId, encounter: parsed.data });
    };
    const acceptActivity = (campaignId: string, kind: string, data: unknown) => {
      if (!(ACTIVITY_KINDS as readonly string[]).includes(kind)) return;
      const k = kind as ActivityKind;
      const parsed = activityDataSchema[k].safeParse(data);
      if (!cancelled && parsed.success)
        setActivities((a) => ({ campaignId, data: { ...(a?.campaignId === campaignId ? a.data : {}), [k]: parsed.data } }));
    };

    void supabase
      .from("activities")
      .select("campaign_id, kind, data")
      .in("campaign_id", ids)
      .then(({ data }) => {
        for (const row of data ?? []) acceptActivity(row.campaign_id as string, row.kind as string, row.data);
      });

    void supabase
      .from("encounters")
      .select("campaign_id, data")
      .in("campaign_id", ids)
      .then(({ data }) => {
        const row = data?.[0];
        if (row) accept(row.campaign_id as string, row.data);
      });
    void supabase
      .from("campaigns")
      .select("id, state")
      .in("id", ids)
      .then(({ data }) => {
        const row = data?.[0];
        if (row && !cancelled) setCampaign({ id: row.id as string, state: campaignStateSchema.parse(row.state ?? {}) });
      });
    void supabase
      .from("campaign_members")
      .select("character_id")
      .in("campaign_id", ids)
      .then(async ({ data }) => {
        const charIds = [...new Set((data ?? []).flatMap((m) => (m.character_id ? [m.character_id as string] : [])))];
        if (!charIds.length) return;
        const { data: chars } = await supabase.from("characters").select("id, name").in("id", charIds);
        if (!cancelled) setParty((chars ?? []).map((c) => ({ id: c.id as string, name: c.name as string })));
      });

    const channel = supabase
      .channel(`encounters:${key}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "roll_support" }, () => { void refreshSupport(); })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "characters" }, () => { void refreshSupport(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "encounters" }, (payload) => {
        if (payload.eventType === "DELETE") {
          const old = payload.old as { campaign_id?: string };
          setActive((a) => (a && (!old.campaign_id || old.campaign_id === a.campaignId) ? null : a));
          return;
        }
        const row = payload.new as { campaign_id: string; data: unknown };
        if (ids.includes(row.campaign_id)) accept(row.campaign_id, row.data);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "activities" }, (payload) => {
        if (payload.eventType === "DELETE") {
          const old = payload.old as { campaign_id?: string; kind?: ActivityKind };
          setActivities((a) => {
            if (!a || (old.campaign_id && old.campaign_id !== a.campaignId) || !old.kind) return a;
            const data = { ...a.data };
            delete data[old.kind];
            return { ...a, data };
          });
          return;
        }
        const row = payload.new as { campaign_id: string; kind: string; data: unknown };
        if (ids.includes(row.campaign_id)) acceptActivity(row.campaign_id, row.kind, row.data);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "campaigns" }, (payload) => {
        const row = payload.new as { id: string; state: unknown };
        if (ids.includes(row.id)) setCampaign((c) => (!c || c.id === row.id ? { id: row.id, state: campaignStateSchema.parse(row.state ?? {}) } : c));
      })
      .subscribe();
    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [key]);

  return { active, setActive, activities, setActivities, campaign, setCampaign, party, supportOffers, setSupportOffers };
}
