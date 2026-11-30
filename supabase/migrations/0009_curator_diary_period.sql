-- The client grants a separate diary period for each connection.
alter table public.curator_links add column if not exists diary_from date;

create or replace function public.reset_curator_diary_period()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.diary_from := null;
  return new;
end;
$$;

drop trigger if exists reset_curator_diary_period on public.curator_links;
create trigger reset_curator_diary_period
before update on public.curator_links
for each row when (
  old.created_at is distinct from new.created_at
  or (old.status is distinct from new.status and new.status = 'active')
)
execute function public.reset_curator_diary_period();

-- Keep the original link RPC for older clients.
create or replace function public.my_curator_link_with_period()
returns table (curator_name text, invite_code text, linked_at timestamptz, share jsonb, diary_from date)
language sql security definer set search_path = '' stable as $$
  select c.name, c.invite_code, l.created_at, l.share,
         coalesce(l.diary_from, (l.created_at at time zone 'UTC')::date)
  from public.curator_links l
  join public.curators c on c.id = l.curator_id
  where l.client_id = auth.uid() and l.status = 'active'
  order by l.created_at desc, l.curator_id
  limit 1;
$$;

create or replace function public.set_curator_diary_period(
  curator_code text, linked_at timestamptz, start_date date
)
returns date
language plpgsql security definer set search_path = '' as $$
begin
  -- Allow for the client's calendar being one day ahead of UTC.
  if start_date is null or not isfinite(start_date)
     or start_date < date '0001-01-01'
     or start_date > (now() at time zone 'UTC')::date + 1 then
    raise exception 'invalid_diary_date';
  end if;

  update public.curator_links l
  set diary_from = start_date
  from public.curators c
  where c.id = l.curator_id and c.invite_code = curator_code
    and l.client_id = auth.uid() and l.status = 'active'
    and l.created_at = linked_at;
  if not found then
    raise exception 'curator_link_changed';
  end if;
  return start_date;
end;
$$;

-- The optional requested lower bound can narrow access, never extend it.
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
               - case when coalesce((l.share->>'workouts')::boolean, false) then '{}'::text[] else array['steps','workoutType','workoutKind','workoutMin','hrAvg','hrMax','workoutSteps'] end
               - case when coalesce((l.share->>'measurements')::boolean, false) then '{}'::text[] else array['weight','neck','waist','hips','chest','biceps'] end
               - case when coalesce((l.share->>'comments')::boolean, false) then '{}'::text[] else array['comment','wellbeing'] end
               - 'botAt'))
           from public.day_entries d
           where d.user_id = l.client_id
             and d.date >= greatest(since, coalesce(l.diary_from, (l.created_at at time zone 'UTC')::date))
         ), '{}'::jsonb) as days
  from public.curator_links l
  left join public.profiles p on p.id = l.client_id
  where l.curator_id = auth.uid() and l.status = 'active';
$$;

revoke all on function public.reset_curator_diary_period() from public, anon, authenticated;
revoke all on function public.my_curator_link_with_period() from public, anon;
revoke all on function public.set_curator_diary_period(text, timestamptz, date) from public, anon;
revoke all on function public.curator_clients_snapshot(date) from public, anon;
grant execute on function public.my_curator_link_with_period() to authenticated;
grant execute on function public.set_curator_diary_period(text, timestamptz, date) to authenticated;
grant execute on function public.curator_clients_snapshot(date) to authenticated;
