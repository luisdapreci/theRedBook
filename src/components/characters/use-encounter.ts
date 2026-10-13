"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { encounterSchema, type Encounter } from "@/rules/combat";

export type ActiveEncounter = { campaignId: string; encounter: Encounter };
export type PartyMember = { id: string; name: string };

/** The live encounter (if any) in the campaigns this hero belongs to, kept in sync over Realtime. */
export function useCampaignEncounter(campaignIds: string[]) {
  const key = campaignIds.join(",");
  const [active, setActive] = useState<ActiveEncounter | null>(null);
  const [party, setParty] = useState<PartyMember[]>([]);

  useEffect(() => {
    const ids = key ? key.split(",") : [];
    if (!ids.length) return;
    const supabase = createClient();
    let cancelled = false;
    const accept = (campaignId: string, data: unknown) => {
      const parsed = encounterSchema.safeParse(data);
      if (!cancelled && parsed.success) setActive({ campaignId, encounter: parsed.data });
    };

    void supabase
      .from("encounters")
      .select("campaign_id, data")
      .in("campaign_id", ids)
      .then(({ data }) => {
        const row = data?.[0];
        if (row) accept(row.campaign_id as string, row.data);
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
      .on("postgres_changes", { event: "*", schema: "public", table: "encounters" }, (payload) => {
        if (payload.eventType === "DELETE") {
          const old = payload.old as { campaign_id?: string };
          setActive((a) => (a && (!old.campaign_id || old.campaign_id === a.campaignId) ? null : a));
          return;
        }
        const row = payload.new as { campaign_id: string; data: unknown };
        if (ids.includes(row.campaign_id)) accept(row.campaign_id, row.data);
      })
      .subscribe();
    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [key]);

  return { active, setActive, party };
}
