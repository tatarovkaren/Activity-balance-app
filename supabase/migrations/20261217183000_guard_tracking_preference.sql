-- A legacy profile write, or another device with a stale revision, cannot
-- silently change the owner’s food-tracking choice. Other fields keep syncing.
create or replace function public.guard_tracking_preference()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  old_revision integer := 0;
  incoming_revision integer := 0;
  old_mode text := null;
  incoming_mode text := new.data->>'trackingMode';
begin
  if tg_op = 'UPDATE' then
    old_mode := old.data->>'trackingMode';
    if coalesce(old.data->>'trackingModeRevision','') ~ '^[0-9]{1,9}$' then
      old_revision := (old.data->>'trackingModeRevision')::integer;
    end if;
  end if;
  if coalesce(new.data->>'trackingModeRevision','') ~ '^[0-9]{1,9}$' then
    incoming_revision := (new.data->>'trackingModeRevision')::integer;
  end if;
  if incoming_mode in ('withFood','withoutFood') and incoming_revision = old_revision + 1 then
    return new;
  end if;
  new.data := new.data - array['trackingMode', 'trackingModeRevision'];
  if old_mode in ('withFood','withoutFood') then
    new.data := new.data || jsonb_build_object('trackingMode',old_mode,'trackingModeRevision',old_revision);
  end if;
  return new;
end $$;
revoke all on function public.guard_tracking_preference() from public, anon, authenticated;
create trigger guard_tracking_preference before insert or update of data
on public.profiles for each row execute function public.guard_tracking_preference();

-- Only change the two preference fields, with the revision the device read.
-- A stale selection returns no row so the client can refresh instead of retrying blindly.
create or replace function public.set_diary_tracking(p_mode text, p_expected_revision integer)
returns table(mode text, revision integer)
language sql security invoker set search_path = '' as $$
  update public.profiles p
    set data = p.data || jsonb_build_object('trackingMode',p_mode,'trackingModeRevision',p_expected_revision + 1)
  where p.id = auth.uid()
    and p_mode in ('withFood','withoutFood')
    and p_expected_revision between 0 and 999999998
    and case when coalesce(p.data->>'trackingModeRevision','') ~ '^[0-9]{1,9}$'
      then (p.data->>'trackingModeRevision')::integer
      else 0 end = p_expected_revision
  returning p.data->>'trackingMode', (p.data->>'trackingModeRevision')::integer
$$;
revoke all on function public.set_diary_tracking(text,integer) from public, anon;
grant execute on function public.set_diary_tracking(text,integer) to authenticated;
