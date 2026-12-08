-- Client responses to a specific coach comment. This is not a general messaging inbox.
create table public.client_comment_replies (
  id uuid primary key default gen_random_uuid(),
  comment_id bigint not null references public.day_comments(id) on delete cascade,
  text text not null check (char_length(text) between 1 and 2000 and text ~ '[^[:space:]]'),
  created_at timestamptz not null default now()
);
create index client_comment_replies_parent on public.client_comment_replies (comment_id, created_at, id);
alter table public.client_comment_replies enable row level security;
revoke all on public.client_comment_replies from public, anon, authenticated;
grant select on public.client_comment_replies to authenticated;
grant insert (comment_id, text) on public.client_comment_replies to authenticated;

create policy client_comment_replies_read on public.client_comment_replies
for select to authenticated using (
  exists (
    select 1 from public.day_comments c
    where c.id = client_comment_replies.comment_id and (
      c.client_id = (select auth.uid()) or (
        c.curator_id = (select auth.uid()) and exists (
          select 1 from public.curator_links l
          where l.curator_id = c.curator_id and l.client_id = c.client_id and l.status = 'active'
            and c.created_at >= l.created_at
            and c.date >= coalesce(l.diary_from, (l.created_at at time zone 'UTC')::date)
        )
      )
    )
  )
);

create policy client_comment_replies_send on public.client_comment_replies
for insert to authenticated with check (
  exists (
    select 1 from public.day_comments c
    join public.curator_links l on l.curator_id = c.curator_id and l.client_id = c.client_id
    where c.id = client_comment_replies.comment_id
      and c.client_id = (select auth.uid()) and l.status = 'active'
      and c.created_at >= l.created_at
      and c.date >= coalesce(l.diary_from, (l.created_at at time zone 'UTC')::date)
  )
);
