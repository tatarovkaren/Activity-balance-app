-- Additional sessions follow the same sharing permission as the first workout.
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
               - case when coalesce((l.share->>'workouts')::boolean, false) then '{}'::text[] else array['steps','workoutType','workoutKind','workoutMin','hrAvg','hrMax','workoutSteps','workouts','additionalWorkouts'] end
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

revoke all on function public.curator_clients_snapshot(date) from public, anon;
grant execute on function public.curator_clients_snapshot(date) to authenticated;

-- An older diary writer can omit the new field. An explicit empty array clears it.
create or replace function public.preserve_additional_workouts()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.data ? 'additionalWorkouts' and not (new.data ? 'additionalWorkouts') then
    new.data := new.data || pg_catalog.jsonb_build_object('additionalWorkouts', old.data->'additionalWorkouts');
  end if;
  return new;
end;
$$;

create trigger preserve_additional_workouts
before update of data on public.day_entries
for each row execute function public.preserve_additional_workouts();

revoke all on function public.preserve_additional_workouts() from public, anon, authenticated;

-- Clients check this before writing additional sessions to a cloud project.
create or replace function public.workout_lists_supported()
returns boolean language sql stable set search_path = '' as $$ select true; $$;

revoke all on function public.workout_lists_supported() from public, anon;
grant execute on function public.workout_lists_supported() to authenticated;
