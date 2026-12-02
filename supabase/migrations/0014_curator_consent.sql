-- Existing connections keep their previously granted permissions.
alter table public.curator_links add column if not exists access_consented_at timestamptz;

create or replace function public.preview_curator_connection(code text)
returns table (curator_id uuid, curator_name text)
language sql security definer set search_path = '' stable as $$
  select c.id, c.name
  from public.curators c
  where auth.uid() is not null and c.id <> auth.uid()
    and c.invite_code = upper(regexp_replace(code, '[\s-]', '', 'g'));
$$;

create or replace function public.connect_curator_with_consent(
  code text, expected_curator uuid, start_date date, consent boolean, share_photos boolean
)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  client uuid := auth.uid();
  c public.curators;
  connected_at timestamptz := now();
begin
  if client is null or consent is distinct from true then
    raise exception 'curator_consent_required';
  end if;
  if start_date is null or start_date not between
    (now() at time zone 'UTC')::date - 1 and (now() at time zone 'UTC')::date + 1 then
    raise exception 'invalid_diary_date';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(client::text, 0));
  select * into c from public.curators
  where id = expected_curator and id <> client
    and invite_code = upper(regexp_replace(code, '[\s-]', '', 'g'))
  for update;
  if not found then raise exception 'not_found'; end if;

  if exists (select 1 from public.curator_links where client_id = client and status = 'active') then
    if exists (select 1 from public.curator_links where client_id = client
      and curator_id = c.id and status = 'active' and access_consented_at is not null) then
      return c.name;
    end if;
    raise exception 'curator_link_changed';
  end if;
  if (select count(*) from public.curator_links where curator_id = c.id and status = 'active')
    >= public.curator_seats(c.plan) then
    raise exception 'no_seats';
  end if;

  insert into public.curator_links (curator_id, client_id, via, created_at)
    values (c.id, client, 'code', connected_at)
    on conflict (curator_id, client_id) do update set
      status = 'active', via = 'code', ended_at = null, created_at = excluded.created_at;

  -- Set the new period after the existing reset trigger has run on reconnection.
  update public.curator_links
  set access_consented_at = connected_at, diary_from = start_date,
      share = jsonb_build_object('food', true, 'workouts', true, 'measurements', true,
        'comments', true, 'photos', coalesce(share_photos, false))
  where curator_id = c.id and client_id = client;
  return c.name;
end;
$$;

revoke all on function public.link_curator_by_code(text) from public, anon, authenticated;
revoke all on function public.preview_curator_connection(text) from public, anon;
revoke all on function public.connect_curator_with_consent(text, uuid, date, boolean, boolean) from public, anon;
grant execute on function public.preview_curator_connection(text) to authenticated;
grant execute on function public.connect_curator_with_consent(text, uuid, date, boolean, boolean) to authenticated;
