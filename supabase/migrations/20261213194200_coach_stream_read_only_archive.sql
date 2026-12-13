-- Access to the conversation is separate from access to diaries or reports.
-- Participants can read their own dialogue after ending the link. Sending still
-- requires the exact active link and its current linked_at; there is no archive write policy.
alter policy coach_stream_messages_read on public.coach_stream_messages using (
  (select auth.uid()) in (curator_id, client_id)
  and exists (
    select 1 from public.curator_links l
    where l.curator_id = coach_stream_messages.curator_id and l.client_id = coach_stream_messages.client_id
  )
);

-- Existing replies belong to their original coach comment. Retain only that
-- coach's ability to read the reply; do not grant any access to day_entries.
create policy client_comment_replies_archive_coach on public.client_comment_replies
for select to authenticated using (
  exists (
    select 1 from public.day_comments c
    join public.curator_links l on l.curator_id = c.curator_id and l.client_id = c.client_id
    where c.id = client_comment_replies.comment_id and c.curator_id = (select auth.uid())
  )
);

-- A client cannot read arbitrary curator profiles, and an archived coach cannot
-- read a former client's profile. This narrowly scoped function returns only
-- the conversation participant's display name, link IDs and link dates.
create schema if not exists coach_stream_internal;
revoke all on schema coach_stream_internal from public, anon, authenticated;
grant usage on schema coach_stream_internal to authenticated;

create function coach_stream_internal.archived_peers(view_as_coach boolean)
returns table (curator_id uuid, client_id uuid, linked_at timestamptz, ended_at timestamptz, peer_name text)
language sql stable security definer set search_path = '' as $$
  select l.curator_id, l.client_id, l.created_at, l.ended_at,
    case when view_as_coach then left(nullif(btrim(p.data->>'name'), ''), 140)
         else left(nullif(btrim(c.name), ''), 140) end
  from public.curator_links l
  left join public.curators c on c.id = l.curator_id and not view_as_coach
  left join public.profiles p on p.id = l.client_id and view_as_coach
  where l.status <> 'active'
    and case when view_as_coach then l.curator_id = (select auth.uid()) else l.client_id = (select auth.uid()) end
$$;
revoke all on function coach_stream_internal.archived_peers(boolean) from public, anon, authenticated;
grant execute on function coach_stream_internal.archived_peers(boolean) to authenticated;

create function public.coach_stream_archived_peers(view_as_coach boolean)
returns table (curator_id uuid, client_id uuid, linked_at timestamptz, ended_at timestamptz, peer_name text)
language sql stable security invoker set search_path = '' as $$
  select * from coach_stream_internal.archived_peers(view_as_coach)
$$;
revoke all on function public.coach_stream_archived_peers(boolean) from public, anon, authenticated;
grant execute on function public.coach_stream_archived_peers(boolean) to authenticated;
