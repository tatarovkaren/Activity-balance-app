-- Apply the mode captured with each report version, not the current profile.
create or replace function public.curator_clients_snapshot(since date)
returns table (client_id uuid, name text, profile jsonb, days jsonb)
language sql security definer set search_path = '' stable as $$
  select l.client_id,
         coalesce(nullif(trim(p.data->>'name'), ''), 'Клиент') as name,
         (coalesce(p.data, '{}'::jsonb) - 'planHistory') as profile,
         coalesce((
           select jsonb_object_agg(d.date::text,
             (d.data
               - case when access.food_allowed and not report.without_food then '{}'::text[] else array['kcal','protein','fat','carbs','kcalManual'] end
               - case when access.food_allowed and not report.without_food and coalesce((l.share->>'photos')::boolean, false) then '{}'::text[] else array['photoMeals'] end
               - case when coalesce((l.share->>'workouts')::boolean, false) then '{}'::text[] else array['steps','workoutType','workoutKind','workoutMin','hrAvg','hrMax','workoutSteps','workouts','additionalWorkouts'] end
               - case when coalesce((l.share->>'measurements')::boolean, false) then '{}'::text[] else array['weight','neck','waist','hips','chest','biceps'] end
               - case when coalesce((l.share->>'comments')::boolean, false) then '{}'::text[] else array['comment','wellbeing'] end
               - case when access.report_allowed then '{}'::text[] else array['reportSentAt'] end
               - array['botAt','fatsecretImportId','reportNutrition'])
             || case
               when report.without_food then jsonb_build_object('reportNutrition',
                 jsonb_build_object('sentAt', d.data->'reportSentAt', 'withoutFood', true, 'targets', null))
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
           cross join lateral (select coalesce(access.report_allowed
             and d.data->'reportNutrition'->'sentAt' = d.data->'reportSentAt'
             and d.data->'reportNutrition'->'withoutFood' = 'true'::jsonb,false) as without_food) report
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

create or replace function public.curator_dashboard_delta(known jsonb, selected uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with active as materialized (
    select l.*, (coalesce(p.data,'{}'::jsonb) - 'planHistory') as profile,
      md5(jsonb_build_array(l.created_at,l.share,l.diary_from,
        coalesce(p.data,'{}'::jsonb) - 'planHistory',coalesce(l.client_id=selected,false),
        (select string_agg(d.date::text || ':' || d.xmin::text || ':' || d.ctid::text, ',' order by d.date)
         from public.day_entries d where d.user_id=l.client_id
          and d.date>=coalesce(l.diary_from,(l.created_at at time zone 'UTC')::date)))::text) as tag
    from public.curator_links l left join public.profiles p on p.id=l.client_id
    where l.curator_id=auth.uid() and l.status='active'
  )
  select coalesce(jsonb_agg(jsonb_build_object('client_id',l.client_id,'tag',l.tag) ||
    case when known->>l.client_id::text=l.tag then '{}'::jsonb else
      jsonb_build_object('name',coalesce(nullif(trim(l.profile->>'name'),''),'Клиент'),
        'profile',l.profile,'days',coalesce((
           select jsonb_object_agg(d.date::text,
             ((d.data
               - case when access.food_allowed and not report.without_food then '{}'::text[] else array['kcal','protein','fat','carbs','kcalManual'] end
               - case when access.food_allowed and not report.without_food and coalesce((l.share->>'photos')::boolean, false) then '{}'::text[] else array['photoMeals'] end
               - case when coalesce((l.share->>'workouts')::boolean, false) then '{}'::text[] else array['steps','workoutType','workoutKind','workoutMin','hrAvg','hrMax','workoutSteps','workouts','additionalWorkouts'] end
               - case when coalesce((l.share->>'measurements')::boolean, false) then '{}'::text[] else array['weight','neck','waist','hips','chest','biceps'] end
               - case when coalesce((l.share->>'comments')::boolean, false) then '{}'::text[] else array['comment','wellbeing'] end
               - case when access.report_allowed then '{}'::text[] else array['reportSentAt'] end
               - array['botAt','fatsecretImportId','reportNutrition'])
             || case
               when report.without_food then jsonb_build_object('reportNutrition',
                 jsonb_build_object('sentAt', d.data->'reportSentAt', 'withoutFood', true, 'targets', null))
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
             - case when l.client_id = selected then '{}'::text[] else array['photoMeals','comment','reportNutrition'] end)
           from public.day_entries d
           cross join lateral (select
             coalesce((l.share->>'food')::boolean, false) as food_allowed,
             case when jsonb_typeof(d.data->'reportSentAt') = 'number'
               then (d.data->>'reportSentAt')::numeric >= extract(epoch from l.created_at) * 1000
               else false end as report_allowed) access
           cross join lateral (select coalesce(access.report_allowed
             and d.data->'reportNutrition'->'sentAt' = d.data->'reportSentAt'
             and d.data->'reportNutrition'->'withoutFood' = 'true'::jsonb,false) as without_food) report
           cross join lateral (select d.data->'reportNutrition'->'targets' as targets) goal
           where d.user_id = l.client_id
             and d.date >= coalesce(l.diary_from, (l.created_at at time zone 'UTC')::date)
         ), '{}'::jsonb))
    end order by l.client_id),'[]'::jsonb) from active l
$$;
revoke all on function public.curator_dashboard_delta(jsonb,uuid) from public,anon;
grant execute on function public.curator_dashboard_delta(jsonb,uuid) to authenticated;
