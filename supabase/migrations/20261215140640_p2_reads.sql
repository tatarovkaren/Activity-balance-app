-- Retain the exact permission filters of curator_clients_snapshot. Only the
-- selected client needs photo detail, text notes and historical report targets.
-- The tag is a cache hint, never an authorization or write token. A changed
-- link, projection, profile or visible row invalidates this client's snapshot.
create function public.curator_dashboard_delta(known jsonb, selected uuid)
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
             - case when l.client_id = selected then '{}'::text[] else array['photoMeals','comment','reportNutrition'] end)
           from public.day_entries d
           cross join lateral (select
             coalesce((l.share->>'food')::boolean, false) as food_allowed,
             case when jsonb_typeof(d.data->'reportSentAt') = 'number'
               then (d.data->>'reportSentAt')::numeric >= extract(epoch from l.created_at) * 1000
               else false end as report_allowed) access
           cross join lateral (select d.data->'reportNutrition'->'targets' as targets) goal
           where d.user_id = l.client_id
             and d.date >= coalesce(l.diary_from, (l.created_at at time zone 'UTC')::date)
         ), '{}'::jsonb))
    end order by l.client_id),'[]'::jsonb) from active l
$$;
revoke all on function public.curator_dashboard_delta(jsonb,uuid) from public,anon;
grant execute on function public.curator_dashboard_delta(jsonb,uuid) to authenticated;

-- A diary badge needs only the report version, never a profile or meal.
create function public.curator_report_index()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('client_id',l.client_id,'days',
    coalesce((select jsonb_object_agg(d.date::text,jsonb_build_object('reportSentAt',d.data->'reportSentAt'))
      from public.day_entries d where d.user_id=l.client_id
      and d.date>=coalesce(l.diary_from,(l.created_at at time zone 'UTC')::date)
      and case when jsonb_typeof(d.data->'reportSentAt')='number'
        then (d.data->>'reportSentAt')::numeric >= extract(epoch from l.created_at)*1000 else false end),
    '{}'::jsonb))),'[]'::jsonb)
  from public.curator_links l where l.curator_id=auth.uid() and l.status='active'
$$;
revoke all on function public.curator_report_index() from public,anon;
grant execute on function public.curator_report_index() to authenticated;

-- Validate the same active relationship and apply RLS within one statement.
-- Replies remain visible even if their parent is outside the current window.
create function public.coach_stream_window(coach uuid, client uuid, linked timestamptz, take integer, known text)
returns jsonb language sql stable security invoker set search_path = '' as $$
 with valid as (
   select 1 from public.curator_links l where l.curator_id=coach and l.client_id=client
     and l.status='active' and l.created_at=linked and auth.uid() in (coach,client)
 ), items as (
   (select 'm:'||m.id as k,m.created_at as t,m.text as body,
      case when m.sender_id=coach then 'coach' else 'client' end as who,
      null::date as report,null::text as parent,null::text as legacy
    from public.coach_stream_messages m where m.curator_id=coach and m.client_id=client
    order by m.created_at desc,m.id desc limit greatest(take,1)+1)
   union all
   (select 'c:'||c.id,c.created_at,c.text,'coach',c.date,null,c.id::text
    from public.day_comments c where c.curator_id=coach and c.client_id=client
    order by c.created_at desc,c.id::text desc limit greatest(take,1)+1)
   union all
   (select 'r:'||r.id,r.created_at,r.text,'client',c.date,'c:'||c.id,null
    from public.client_comment_replies r join public.day_comments c on c.id=r.comment_id
    where c.curator_id=coach and c.client_id=client
    order by r.created_at desc,r.id desc limit greatest(take,1)+1)
 ), recent as (
   select * from items order by t desc,k desc limit greatest(take,1)+1
 ), payload as (
   select jsonb_build_object('more',(select count(*) from recent)>take,
      'messages',coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'key',k,'at',t,'text',body,'from',who,'report',report,'parent',parent,'legacyComment',legacy))
        order by t,k),'[]'::jsonb)) as body
   from (select * from recent order by t desc,k desc limit greatest(take,1)) s
 )
 select jsonb_build_object('tag',md5(body::text)) ||
   case when known=md5(body::text) then '{}'::jsonb else body end
 from payload where exists(select 1 from valid)
$$;
revoke all on function public.coach_stream_window(uuid,uuid,timestamptz,integer,text) from public,anon;
grant execute on function public.coach_stream_window(uuid,uuid,timestamptz,integer,text) to authenticated;
