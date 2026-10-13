-- Players' Eye results and Shadow gains raise the Company's Eye Awareness (p. 170) when the Loremaster tracks it.
create function public.raise_eye_awareness(cid uuid, points int)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if points < 1 or points > 10 or not private.is_campaign_member(cid) then
    return false;
  end if;
  update public.campaigns
    set state = jsonb_set(state, '{eyeAwareness}', to_jsonb(least(99, coalesce((state->>'eyeAwareness')::int, 0) + points)))
    where id = cid and coalesce((state->>'eyeTracking')::boolean, false);
  return found;
end;
$$;

revoke execute on function public.raise_eye_awareness(uuid, int) from public, anon;
grant execute on function public.raise_eye_awareness(uuid, int) to authenticated;
