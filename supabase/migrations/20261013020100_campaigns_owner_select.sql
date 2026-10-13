-- INSERT ... RETURNING checks SELECT policies before the owner-membership trigger runs.
drop policy "campaigns_select_member" on public.campaigns;
create policy "campaigns_select_member" on public.campaigns
  for select to authenticated using ((select auth.uid()) = owner_id or public.is_campaign_member(id));
