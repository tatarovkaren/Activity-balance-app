begin;

-- Only the owner (including the SECURITY DEFINER wrappers) should call this helper.
revoke execute on function public.end_link(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.link_curator_by_code(text) from public, anon;
grant execute on function public.link_curator_by_code(text) to authenticated;

-- Keep the client's history. A coach can read only entries from the current link.
alter policy comments_read on public.day_comments using (
  client_id = auth.uid() or (curator_id = auth.uid() and exists (
    select 1 from public.curator_links l
    where l.curator_id = auth.uid() and l.client_id = day_comments.client_id
      and l.status = 'active' and day_comments.created_at >= l.created_at
  ))
);

alter policy goal_proposals_read on public.goal_proposals using (
  client_id = auth.uid() or (curator_id = auth.uid() and exists (
    select 1 from public.curator_links l
    where l.curator_id = auth.uid() and l.client_id = goal_proposals.client_id
      and l.status = 'active' and goal_proposals.created_at >= l.created_at
  ))
);

create or replace function public.curator_clients_snapshot(since date)
returns table (client_id uuid, name text, profile jsonb, days jsonb)
language sql security definer set search_path = public stable as $$
  select l.client_id,
         coalesce(nullif(trim(p.data->>'name'), ''), 'Клиент'),
         coalesce((
           select jsonb_object_agg(field.key, field.value)
           from jsonb_each(p.data) field
           where field.key in ('goalWeightKg', 'stepGoal', 'workoutGoal', 'bmrFormula', 'goals', 'goalRecalc')
              or (l.share->>'measurements' = 'true' and field.key in ('sex', 'birthDate', 'heightCm'))
         ), '{}'::jsonb),
         coalesce((
           select jsonb_object_agg(d.date::text, visible.entry)
           from public.day_entries d
           cross join lateral (
             select jsonb_object_agg(field.key, field.value) as entry
             from jsonb_each(d.data) field
             where field.key = 'reportSentAt'
                or (l.share->>'food' = 'true' and field.key in ('kcal', 'protein', 'fat', 'carbs', 'kcalManual'))
                or (l.share->>'food' = 'true' and l.share->>'photos' = 'true' and field.key = 'photoMeals')
                or (l.share->>'workouts' = 'true' and field.key in ('steps', 'workoutType', 'workoutKind', 'workoutMin', 'hrAvg', 'hrMax', 'workoutSteps'))
                or (l.share->>'measurements' = 'true' and field.key in ('weight', 'neck', 'waist', 'hips', 'chest', 'biceps'))
                or (l.share->>'comments' = 'true' and field.key in ('comment', 'wellbeing', 'anomaly'))
           ) visible
           where d.user_id = l.client_id and d.date >= since and visible.entry is not null
         ), '{}'::jsonb)
  from public.curator_links l
  left join public.profiles p on p.id = l.client_id
  where l.curator_id = auth.uid() and l.status = 'active';
$$;

revoke execute on function public.curator_clients_snapshot(date) from public, anon;
grant execute on function public.curator_clients_snapshot(date) to authenticated;

-- Previous proposals remain in the client's history but cannot resurface on re-link.
create or replace function public.my_goal_proposals()
returns table (id bigint, curator_name text, created_at timestamptz, setting jsonb, note text)
language sql security definer set search_path = public stable as $$
  select g.id, c.name, g.created_at, g.setting, g.note
  from public.goal_proposals g
  join public.curators c on c.id = g.curator_id
  join public.curator_links l on l.curator_id = g.curator_id and l.client_id = g.client_id and l.status = 'active'
  where g.client_id = auth.uid() and g.status = 'pending' and g.created_at >= l.created_at
  order by g.created_at;
$$;

alter policy goal_proposals_answer on public.goal_proposals using (
  client_id = auth.uid() and status = 'pending' and exists (
    select 1 from public.curator_links l
    where l.client_id = auth.uid() and l.curator_id = goal_proposals.curator_id
      and l.status = 'active' and goal_proposals.created_at >= l.created_at
  )
);

commit;
