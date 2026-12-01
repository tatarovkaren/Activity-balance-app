-- Share report arrival only for the current curator relationship. The diary date can be earlier.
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
               - case
                   when jsonb_typeof(d.data->'reportSentAt') = 'number' then
                     case when (d.data->>'reportSentAt')::numeric >= extract(epoch from l.created_at) * 1000
                       then '{}'::text[] else array['reportSentAt'] end
                   else array['reportSentAt']
                 end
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
