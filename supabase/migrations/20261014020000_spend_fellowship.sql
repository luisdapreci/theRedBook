-- Any member can spend the shared Fellowship pool on a Patron's advantage; only the pool changes.
create function public.spend_fellowship(cid uuid, points int)
returns int language plpgsql security definer set search_path = '' as $$
declare
  remaining int;
begin
  if points < 1 or points > 99 or not private.is_campaign_member(cid) then
    return null;
  end if;
  update public.campaigns
    set state = jsonb_set(state, '{fellowship}', to_jsonb(coalesce((state->>'fellowship')::int, 0) - points))
    where id = cid and coalesce((state->>'fellowship')::int, 0) >= points
    returning (state->>'fellowship')::int into remaining;
  return remaining;
end;
$$;

revoke execute on function public.spend_fellowship(uuid, int) from public, anon;
grant execute on function public.spend_fellowship(uuid, int) to authenticated;
