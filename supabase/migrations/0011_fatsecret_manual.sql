-- Manual import. Apply to Preview first. The FatSecret Edge Function has a separate Preview gate.
create schema if not exists fatsecret_private;
revoke all on schema fatsecret_private from public, anon, authenticated;

create table fatsecret_private.manual_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  access_pair text,
  pending_pair text,
  request_hash text unique,
  reservation text,
  expires_at timestamptz,
  started_at timestamptz,
  last_read_at timestamptz
);
alter table fatsecret_private.manual_connections enable row level security;
revoke all on fatsecret_private.manual_connections from public, anon, authenticated;

-- The Edge Function supplies the account ID only after verifying its Supabase access token.
create or replace function public.fatsecret_manual_connection(
  p_user uuid, p_action text, p_value text, p_hash text, p_lock text
) returns text
language plpgsql security definer set search_path = '' as $$
declare result text;
begin
  case p_action
    when 'status' then
      select 'connected' into result from fatsecret_private.manual_connections
      where user_id = p_user and access_pair is not null;
    when 'reserve_start' then
      insert into fatsecret_private.manual_connections as connection(user_id, reservation, started_at)
      values(p_user, p_lock, now())
      on conflict (user_id) do update set reservation = excluded.reservation, started_at = now(),
        pending_pair = null, request_hash = null, expires_at = null
      where connection.started_at is null or connection.started_at < now() - interval '5 seconds'
      returning 'reserved' into result;
    when 'start' then
      update fatsecret_private.manual_connections
      set pending_pair = p_value, request_hash = p_hash, expires_at = now() + interval '10 minutes', reservation = null
      where user_id = p_user and reservation = p_lock
      returning 'pending' into result;
    when 'consume' then
      select pending_pair into result from fatsecret_private.manual_connections
      where user_id = p_user and request_hash = p_hash and expires_at > now()
      for update;
      if result is not null then
        update fatsecret_private.manual_connections set pending_pair = null where user_id = p_user;
      end if;
    when 'connect' then
      update fatsecret_private.manual_connections
      set access_pair = p_value, request_hash = null, expires_at = null
      where user_id = p_user and request_hash = p_hash and pending_pair is null and expires_at > now()
      returning 'connected' into result;
    when 'read' then
      update fatsecret_private.manual_connections set last_read_at = now()
      where user_id = p_user and access_pair is not null and
        (last_read_at is null or last_read_at < now() - interval '5 seconds')
      returning access_pair into result;
      if result is null and exists(select 1 from fatsecret_private.manual_connections where user_id = p_user and access_pair is not null) then
        result := 'rate_limited';
      end if;
    when 'expire_access' then
      update fatsecret_private.manual_connections set access_pair = null, last_read_at = null
      where user_id = p_user and access_pair = p_value;
    when 'disconnect' then
      delete from fatsecret_private.manual_connections where user_id = p_user;
    else
      raise exception 'invalid_action';
  end case;
  return result;
end $$;
revoke all on function public.fatsecret_manual_connection(uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.fatsecret_manual_connection(uuid,text,text,text,text) to service_role;

-- Keep imported nutrition when a client overwrites a day using a snapshot taken before import.
create or replace function public.fatsecret_preserve_import()
returns trigger language plpgsql set search_path = '' as $$
declare receipt text := old.data->>'fatsecretImportId';
declare nutrition_fields text[] := array['kcal','protein','fat','carbs','kcalManual','photoMeals','fatsecretImportId'];
begin
  if tg_op = 'DELETE' then
    if current_user in ('authenticated','anon') and receipt is not null and current_setting('activity_balance.fatsecret_delete', true) is distinct from
      old.user_id::text || ':' || old.date::text || ':' || receipt then
      return null;
    end if;
    return old;
  end if;
  if receipt is not null and new.data->>'fatsecretImportId' is distinct from receipt then
    new.data := (new.data - nutrition_fields) || (
      select coalesce(jsonb_object_agg(key,value), '{}'::jsonb)
      from jsonb_each(old.data) where key = any(nutrition_fields)
    );
  end if;
  return new;
end $$;
revoke all on function public.fatsecret_preserve_import() from public, anon, authenticated;
create trigger fatsecret_preserve_import before update of data or delete on public.day_entries
for each row execute function public.fatsecret_preserve_import();

-- An explicit clear is accepted only for the exact saved day shown to the account owner.
create or replace function public.fatsecret_clear_day(p_date date, p_expected jsonb)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare uid uuid := auth.uid();
declare receipt text := p_expected->>'fatsecretImportId';
declare deleted integer;
begin
  if uid is null or coalesce(auth.jwt()->>'is_anonymous','false') <> 'false' or receipt is null then return false; end if;
  perform set_config('activity_balance.fatsecret_delete', uid::text || ':' || p_date::text || ':' || receipt, true);
  delete from public.day_entries where user_id = uid and date = p_date and data = p_expected;
  get diagnostics deleted = row_count;
  return deleted = 1;
end $$;
revoke all on function public.fatsecret_clear_day(date,jsonb) from public, anon;
grant execute on function public.fatsecret_clear_day(date,jsonb) to authenticated;

-- The owner already has permission to edit their own nutrition. A concurrent nutrition entry wins.
create or replace function public.fatsecret_import_manual(p_rows jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare uid uuid := auth.uid();
declare item jsonb;
declare item_date date;
declare payload jsonb;
declare actual jsonb;
declare imported jsonb := '[]'::jsonb;
declare skipped jsonb := '[]'::jsonb;
begin
  if uid is null or coalesce(auth.jwt()->>'is_anonymous','false') <> 'false' then raise exception 'unauthorized'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'invalid_rows'; end if;
  if jsonb_array_length(p_rows) not between 1 and 93 then raise exception 'invalid_rows'; end if;
  if (select count(distinct row->>'date') from jsonb_array_elements(p_rows) row) <> jsonb_array_length(p_rows) then
    raise exception 'duplicate_dates';
  end if;
  for item in select value from jsonb_array_elements(p_rows) order by value->>'date' loop
    if coalesce(item->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'invalid_date'; end if;
    item_date := (item->>'date')::date;
    if item_date < date '1970-01-01' or item_date > current_date then raise exception 'invalid_date'; end if;
    if exists (
      select 1 from unnest(array['kcal','protein','fat','carbs']) as field
      where case when jsonb_typeof(item->field) = 'number'
        then (item->>field)::numeric not between 0 and 100000
        else true end
    ) then raise exception 'invalid_nutrition'; end if;
    payload := jsonb_build_object('kcal', item->'kcal', 'protein', item->'protein',
      'fat', item->'fat', 'carbs', item->'carbs', 'kcalManual', true,
      'fatsecretImportId', gen_random_uuid(),
      'updatedAt', floor(extract(epoch from clock_timestamp()) * 1000));
    insert into public.day_entries as entry(user_id,date,data)
    values(uid,item_date,payload)
    on conflict(user_id,date) do update set data = entry.data || excluded.data, updated_at = clock_timestamp()
    where not (entry.data ?| array['kcal','protein','fat','carbs','fatsecretImportId'])
      and coalesce(entry.data->'photoMeals','[]'::jsonb) = '[]'::jsonb
    returning data into actual;
    if found then
      imported := imported || jsonb_build_array(jsonb_build_object('date',item_date,'data',actual));
    else
      skipped := skipped || jsonb_build_array(item_date);
    end if;
  end loop;
  return jsonb_build_object('imported', imported, 'skipped', skipped);
end $$;
revoke all on function public.fatsecret_import_manual(jsonb) from public, anon;
grant execute on function public.fatsecret_import_manual(jsonb) to authenticated;

-- Internal import receipt is never part of a curator snapshot.
create or replace function public.curator_clients_snapshot(since date)
returns table (client_id uuid, name text, profile jsonb, days jsonb)
language sql security definer set search_path = '' stable as $$
  select l.client_id,
         coalesce(nullif(trim(p.data->>'name'), ''), 'Клиент') as name,
         coalesce(p.data, '{}'::jsonb) as profile,
         coalesce((
           select jsonb_object_agg(d.date::text,
             (d.data
               - case when coalesce((l.share->>'food')::boolean, false) then '{}'::text[] else array['kcal','protein','fat','carbs','kcalManual'] end
               - case when coalesce((l.share->>'food')::boolean, false) and coalesce((l.share->>'photos')::boolean, false) then '{}'::text[] else array['photoMeals'] end
               - case when coalesce((l.share->>'workouts')::boolean, false) then '{}'::text[] else array['steps','workoutType','workoutKind','workoutMin','hrAvg','hrMax','workoutSteps','workouts','additionalWorkouts'] end
               - case when coalesce((l.share->>'measurements')::boolean, false) then '{}'::text[] else array['weight','neck','waist','hips','chest','biceps'] end
               - case when coalesce((l.share->>'comments')::boolean, false) then '{}'::text[] else array['comment','wellbeing'] end
               - array['botAt','fatsecretImportId']))
           from public.day_entries d
           where d.user_id = l.client_id
             and d.date >= greatest(since, coalesce(l.diary_from, (l.created_at at time zone 'UTC')::date))
         ), '{}'::jsonb) as days
  from public.curator_links l
  left join public.profiles p on p.id = l.client_id
  where l.curator_id = auth.uid() and l.status = 'active';
$$;

revoke all on function public.curator_clients_snapshot(date) from public, anon;
grant execute on function public.curator_clients_snapshot(date) to authenticated;
