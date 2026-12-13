-- General messages only. Report comments and their replies keep their original IDs,
-- dates, permissions and notification workflow in the existing tables.
create table public.coach_stream_messages (
  id uuid primary key default gen_random_uuid(),
  curator_id uuid not null,
  client_id uuid not null,
  linked_at timestamptz not null,
  sender_id uuid not null default auth.uid(),
  text text not null check (char_length(text) between 1 and 2000 and text ~ '[^[:space:]]'),
  created_at timestamptz not null default now(),
  foreign key (curator_id, client_id) references public.curator_links(curator_id, client_id) on delete cascade,
  check (curator_id <> client_id and sender_id in (curator_id, client_id))
);

create index coach_stream_messages_pair_timeline
  on public.coach_stream_messages (curator_id, client_id, linked_at, created_at, id);

alter table public.coach_stream_messages enable row level security;
revoke all on public.coach_stream_messages from public, anon, authenticated;
grant select on public.coach_stream_messages to authenticated;
grant insert (curator_id, client_id, linked_at, text) on public.coach_stream_messages to authenticated;

create policy coach_stream_messages_read on public.coach_stream_messages
for select to authenticated using (
  (select auth.uid()) in (curator_id, client_id)
  and exists (
    select 1 from public.curator_links l
    where l.curator_id = coach_stream_messages.curator_id and l.client_id = coach_stream_messages.client_id
      and l.status = 'active' and l.created_at = coach_stream_messages.linked_at
  )
);
create policy coach_stream_messages_send on public.coach_stream_messages
for insert to authenticated with check (
  (select auth.uid()) = sender_id and sender_id in (curator_id, client_id)
  and exists (
    select 1 from public.curator_links l
    where l.curator_id = coach_stream_messages.curator_id and l.client_id = coach_stream_messages.client_id
      and l.status = 'active' and l.created_at = coach_stream_messages.linked_at
  )
);
