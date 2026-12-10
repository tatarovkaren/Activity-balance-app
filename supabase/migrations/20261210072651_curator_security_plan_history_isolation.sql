-- Restrict the internal helper; authenticated users use owner-scoped wrappers.
revoke all on function public.end_link(uuid,uuid,text) from public, anon, authenticated;
alter function public.curator_seats(text) set search_path = '';

-- Expose report-specific nutrition goals only with nutrition permission and an eligible report.
create or replace function public.curator_clients_snapshot(since date)
returns table (client_id uuid, name text, profile jsonb, days jsonb)
language sql security definer set search_path = '' stable as $$
  select l.client_id,
         coalesce(nullif(trim(p.data->>'name'), ''), 'Клиент') as name,
         (coalesce(p.data, '{}'::jsonb) - 'planHistory') as profile,
         coalesce((
           select jsonb_object_agg(d.date::text,
             (d.data
               - case when coalesce((l.share->>'food')::boolean, false) then '{}'::text[] else array['kcal','protein','fat','carbs','kcalManual'] end
               - case when coalesce((l.share->>'food')::boolean, false) and coalesce((l.share->>'photos')::boolean, false) then '{}'::text[] else array['photoMeals'] end
               - case when coalesce((l.share->>'workouts')::boolean, false) then '{}'::text[] else array['steps','workoutType','workoutKind','workoutMin','hrAvg','hrMax','workoutSteps','workouts','additionalWorkouts'] end
               - case when coalesce((l.share->>'measurements')::boolean, false) then '{}'::text[] else array['weight','neck','waist','hips','chest','biceps'] end
               - case when coalesce((l.share->>'comments')::boolean, false) then '{}'::text[] else array['comment','wellbeing'] end
               - case when access.report_allowed then '{}'::text[] else array['reportSentAt'] end
               - array['botAt','fatsecretImportId','reportNutrition'])
             || case
               when not access.food_allowed then jsonb_build_object('reportNutrition', null)
               when access.report_allowed and d.data->'reportNutrition'->'sentAt' = d.data->'reportSentAt' then
                 jsonb_build_object('reportNutrition', jsonb_build_object(
                   'sentAt', d.data->'reportSentAt',
                   'targets', case when jsonb_typeof(goal.targets->'kcal') = 'number'
                      and jsonb_typeof(goal.targets->'protein') = 'number'
                      and jsonb_typeof(goal.targets->'fat') = 'number'
                      and jsonb_typeof(goal.targets->'carbs') = 'number'
                     then jsonb_build_object('kcal', goal.targets->'kcal', 'protein', goal.targets->'protein',
                       'fat', goal.targets->'fat', 'carbs', goal.targets->'carbs')
                     else null end))
               else '{}'::jsonb end)
           from public.day_entries d
           cross join lateral (select
             coalesce((l.share->>'food')::boolean, false) as food_allowed,
             case when jsonb_typeof(d.data->'reportSentAt') = 'number'
               then (d.data->>'reportSentAt')::numeric >= extract(epoch from l.created_at) * 1000
               else false end as report_allowed) access
           cross join lateral (select d.data->'reportNutrition'->'targets' as targets) goal
           where d.user_id = l.client_id
             and d.date >= greatest(since, coalesce(l.diary_from, (l.created_at at time zone 'UTC')::date))
         ), '{}'::jsonb) as days
  from public.curator_links l
  left join public.profiles p on p.id = l.client_id
  where l.curator_id = auth.uid() and l.status = 'active';
$$;

revoke all on function public.curator_clients_snapshot(date) from public, anon;
grant execute on function public.curator_clients_snapshot(date) to authenticated;
