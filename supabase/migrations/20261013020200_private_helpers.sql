-- Trigger functions are never called directly.
revoke execute on function public.add_campaign_owner(), public.handle_new_user(), public.set_updated_at()
  from public, anon, authenticated;

-- RLS helpers move out of the API-exposed schema; policies reference them by OID and keep working.
create schema if not exists private;
grant usage on schema private to authenticated;
alter function public.is_campaign_member(uuid) set schema private;
alter function public.is_campaign_loremaster(uuid) set schema private;
alter function public.shares_campaign_with(uuid) set schema private;
alter function public.character_campaign_role(uuid) set schema private;
