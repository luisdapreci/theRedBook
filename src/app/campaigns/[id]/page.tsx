import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { AppHeader } from "@/components/app-header";
import { CampaignHub, type HubMember } from "@/components/campaigns/campaign-hub";
import { getCoreContent, getTables } from "@/content";
import { getCurrentUser } from "@/lib/auth";
import { campaignStateSchema, type CampaignRole } from "@/lib/campaign";
import type { RollLogRow } from "@/lib/roll-log";
import { createClient } from "@/lib/supabase/server";
import { characterSchema } from "@/rules/character";
import { encounterSchema } from "@/rules/combat";
import { activityDataSchema, ACTIVITY_KINDS, type ActivityData } from "@/rules/activities";

const load = cache(async (id: string) => {
  if (!z.uuid().safeParse(id).success) return null;
  const supabase = await createClient();
  const [user, { data: campaign }] = await Promise.all([
    getCurrentUser(),
    supabase.from("campaigns").select("id, name, join_code, owner_id, state").eq("id", id).maybeSingle(),
  ]);
  if (!campaign) return null;

  const [{ data: members }, { data: rolls }, { data: mine }, { data: encounterRow }, { data: activityRows }] = await Promise.all([
    supabase.from("campaign_members").select("user_id, role, character_id").eq("campaign_id", id),
    supabase.from("roll_log").select("id, user_id, character_id, label, roll, created_at").eq("campaign_id", id).order("created_at", { ascending: false }).limit(50),
    supabase.from("characters").select("id, name").eq("owner_id", user.id).order("name"),
    supabase.from("encounters").select("data").eq("campaign_id", id).maybeSingle(),
    supabase.from("activities").select("kind, data").eq("campaign_id", id),
  ]);

  const activities: Partial<ActivityData> = {};
  for (const kind of ACTIVITY_KINDS) {
    const parsed = activityDataSchema[kind].safeParse((activityRows ?? []).find((r) => r.kind === kind)?.data);
    if (parsed.success) Object.assign(activities, { [kind]: parsed.data });
  }

  const userIds = (members ?? []).map((m) => m.user_id as string);
  const characterIds = (members ?? []).flatMap((m) => (m.character_id ? [m.character_id as string] : []));
  const [{ data: profiles }, { data: characters }] = await Promise.all([
    supabase.from("profiles").select("id, display_name").in("id", userIds),
    characterIds.length ? supabase.from("characters").select("id, data").in("id", characterIds) : Promise.resolve({ data: [] }),
  ]);

  const parsedCharacters = new Map(
    (characters ?? []).flatMap((c) => {
      const parsed = characterSchema.safeParse(c.data);
      return parsed.success ? [[c.id as string, parsed.data] as const] : [];
    }),
  );

  const hubMembers: HubMember[] = (members ?? []).map((m) => ({
    userId: m.user_id as string,
    role: m.role as CampaignRole,
    displayName: (profiles ?? []).find((p) => p.id === m.user_id)?.display_name ?? "?",
    characterId: (m.character_id as string | null) ?? null,
    character: m.character_id ? (parsedCharacters.get(m.character_id as string) ?? null) : null,
  }));

  const me = hubMembers.find((m) => m.userId === user.id);
  if (!me) return null;

  return {
    user,
    me,
    campaign: {
      id: campaign.id as string,
      name: campaign.name as string,
      joinCode: campaign.join_code as string,
      isOwner: campaign.owner_id === user.id,
      state: campaignStateSchema.parse(campaign.state ?? {}),
    },
    members: hubMembers,
    rolls: (rolls ?? []) as RollLogRow[],
    myCharacters: (mine ?? []).map((c) => ({ id: c.id as string, name: c.name as string })),
    encounter: encounterRow ? (encounterSchema.safeParse(encounterRow.data).data ?? null) : null,
    activities,
  };
});

export async function generateMetadata({ params }: PageProps<"/campaigns/[id]">): Promise<Metadata> {
  const data = await load((await params).id);
  return { title: data?.campaign.name ?? (await getTranslations("campaigns"))("title") };
}

export default async function CampaignPage({ params }: PageProps<"/campaigns/[id]">) {
  const data = await load((await params).id);
  if (!data) notFound();
  // Remount the hub when membership changes so server-loaded props win over local state.
  const membershipKey = data.members.map((m) => `${m.userId}:${m.characterId}`).join("|");

  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 p-4 lg:max-w-[100rem] lg:px-8 lg:py-6">
        <CampaignHub
          key={membershipKey}
          campaign={data.campaign}
          me={{ userId: data.user.id, displayName: data.user.displayName, role: data.me.role, characterId: data.me.characterId }}
          members={data.members}
          initialRolls={data.rolls}
          myCharacters={data.myCharacters}
          content={getCoreContent()}
          rollTables={data.me.role === "loremaster" ? getTables().rolls.filter((r) => r.use !== "") : []}
          saruman={data.me.role === "loremaster" ? (getTables().saruman ?? null) : null}
          initialEncounter={data.encounter}
          initialActivities={data.activities}
        />
      </main>
    </>
  );
}
