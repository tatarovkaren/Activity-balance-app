-- Applied only to activity-balance-preview, migration version 20261210071139.
create table public.plan_history (
 user_id uuid not null references auth.users(id) on delete cascade,
 id text not null check (length(id) between 1 and 128),
 snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object' and (snapshot->>'id') is not distinct from id and (snapshot->>'version') is not distinct from '1' and octet_length(snapshot::text) <= 16384),
 received_at timestamptz not null default now(),
 primary key (user_id,id)
);
alter table public.plan_history enable row level security;
revoke all on public.plan_history from public, anon, authenticated;
grant select, insert on public.plan_history to authenticated;
create policy plan_history_select_own on public.plan_history for select to authenticated using ((select auth.uid()) = user_id);
create policy plan_history_insert_own on public.plan_history for insert to authenticated with check ((select auth.uid()) = user_id);
