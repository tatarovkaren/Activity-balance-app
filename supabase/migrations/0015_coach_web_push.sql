-- Internal event outbox. No backfill and no diary text or metrics in notifications.
create table if not exists public.coach_push_events (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('report','comment')),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  curator_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null references auth.users(id) on delete cascade,
  diary_date date not null,
  linked_at timestamptz not null,
  event_ref text not null,
  comment_id bigint references public.day_comments(id) on delete cascade,
  report_ms numeric,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  check ((kind = 'report' and report_ms is not null and comment_id is null)
      or (kind = 'comment' and comment_id is not null and report_ms is null)),
  unique (recipient_id, client_id, kind, diary_date, event_ref)
);
alter table public.coach_push_events enable row level security;
revoke all on public.coach_push_events from public, anon, authenticated;
grant select, delete on public.coach_push_events to service_role;
create index if not exists coach_push_events_pending on public.coach_push_events(created_at, id) where claimed_at is null;

create or replace function public.enqueue_coach_report_push() returns trigger
language plpgsql security definer set search_path = '' as $$
declare stamp numeric; old_stamp numeric; age_ms numeric;
begin
  if jsonb_typeof(new.data->'reportSentAt') is distinct from 'number' then return new; end if;
  stamp := (new.data->>'reportSentAt')::numeric;
  if stamp <> trunc(stamp) then return new; end if;
  stamp := trunc(stamp);
  if tg_op = 'UPDATE' then
    if jsonb_typeof(old.data->'reportSentAt') = 'number' then
      old_stamp := (old.data->>'reportSentAt')::numeric;
      if stamp <= old_stamp then return new; end if;
    end if;
  end if;
  age_ms := extract(epoch from now()) * 1000 - stamp;
  -- Suppress old backups/historical replays and clearly invalid future clocks.
  if age_ms < -300000 or age_ms > 86400000 then return new; end if;
  insert into public.coach_push_events (kind, recipient_id, curator_id, client_id, diary_date, linked_at, event_ref, report_ms)
  select 'report', l.curator_id, l.curator_id, l.client_id, new.date, l.created_at, stamp::text, stamp
  from public.curator_links l
  where l.client_id = new.user_id and l.status = 'active' and l.curator_id <> l.client_id
    and stamp >= extract(epoch from l.created_at) * 1000
    and new.date >= coalesce(l.diary_from, (l.created_at at time zone 'UTC')::date)
  on conflict do nothing;
  return new;
end $$;
revoke execute on function public.enqueue_coach_report_push() from public, anon, authenticated;
drop trigger if exists coach_report_push on public.day_entries;
create trigger coach_report_push after insert or update of data on public.day_entries
for each row execute function public.enqueue_coach_report_push();

create or replace function public.enqueue_coach_comment_push() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.coach_push_events (kind, recipient_id, curator_id, client_id, diary_date, linked_at, event_ref, comment_id)
  select 'comment', l.client_id, l.curator_id, l.client_id, new.date, l.created_at, new.id::text, new.id
  from public.curator_links l
  where l.client_id = new.client_id and l.curator_id = new.curator_id and l.status = 'active'
    and l.curator_id <> l.client_id and new.created_at >= l.created_at
    and new.date >= coalesce(l.diary_from, (l.created_at at time zone 'UTC')::date)
  on conflict do nothing;
  return new;
end $$;
revoke execute on function public.enqueue_coach_comment_push() from public, anon, authenticated;
drop trigger if exists coach_comment_push on public.day_comments;
create trigger coach_comment_push after insert on public.day_comments
for each row execute function public.enqueue_coach_comment_push();

-- Resolve access at send time and on each click, not just when the event is queued.
create or replace function public.coach_push_is_current(e public.coach_push_events) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.curator_links l
    where l.curator_id = e.curator_id and l.client_id = e.client_id and l.status = 'active'
      and l.created_at = e.linked_at and e.diary_date >= coalesce(l.diary_from, (l.created_at at time zone 'UTC')::date)
  ) and case e.kind
    when 'report' then exists (
      select 1 from public.day_entries d where d.user_id = e.client_id and d.date = e.diary_date
      and case when jsonb_typeof(d.data->'reportSentAt') = 'number'
        then (d.data->>'reportSentAt')::numeric >= e.report_ms else false end
    )
    when 'comment' then exists (
      select 1 from public.day_comments c where c.id = e.comment_id and c.client_id = e.client_id
        and c.curator_id = e.curator_id and c.date = e.diary_date
    )
    else false end
$$;
revoke execute on function public.coach_push_is_current(public.coach_push_events) from public, anon, authenticated;

-- Atomically reserve an event for one send attempt even when cron ticks overlap.
create or replace function public.claim_coach_push_events(batch_size integer default 40)
returns table(id uuid, kind text, recipient_id uuid)
language sql security definer set search_path = '' as $$
  with picked as (
    select e.id from public.coach_push_events e
    where e.claimed_at is null and e.created_at >= now() - interval '1 day'
      and public.coach_push_is_current(e)
      and (e.kind = 'report' or exists (
        select 1 from public.day_comments c where c.id = e.comment_id and c.notified_at is null
      ))
    order by e.created_at, e.id limit least(100, greatest(1,coalesce(batch_size,40))) for update of e skip locked
  ), done as (
    update public.coach_push_events e set claimed_at = now() from picked p where e.id = p.id returning e.*
  ), legacy_guard as (
    update public.day_comments c set notified_at = now() from done d
    where d.kind = 'comment' and c.id = d.comment_id returning c.id
  )
  select d.id, d.kind, d.recipient_id from done d
$$;
revoke execute on function public.claim_coach_push_events(integer) from public, anon, authenticated;
grant execute on function public.claim_coach_push_events(integer) to service_role;

create or replace function public.resolve_coach_push_notice(notice_id uuid)
returns table(kind text, diary_date date, client_id uuid)
language sql stable security definer set search_path = '' as $$
  select e.kind, e.diary_date, case when e.kind = 'report' then e.client_id else null end
  from public.coach_push_events e
  where e.id = notice_id and e.recipient_id = (select auth.uid()) and e.claimed_at is not null
    and e.created_at >= now() - interval '7 days' and public.coach_push_is_current(e)
$$;
revoke execute on function public.resolve_coach_push_notice(uuid) from public, anon;
grant execute on function public.resolve_coach_push_notice(uuid) to authenticated;
