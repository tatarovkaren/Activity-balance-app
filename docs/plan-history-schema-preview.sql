-- DRAFT ONLY. Review and test on isolated Supabase before generating a deployable migration.
-- No application of this SQL to the production project is authorized.
create table public.plan_history (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null check (length(id) between 1 and 128),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object' and snapshot->>'id' = id and snapshot->>'version' = '1'),
  received_at timestamptz not null default now(),
  primary key (user_id,id)
);
alter table public.plan_history enable row level security;
revoke all on public.plan_history from public, anon, authenticated;
grant select, insert on public.plan_history to authenticated;
create policy plan_history_select_own on public.plan_history for select to authenticated
  using ((select auth.uid()) = user_id);
create policy plan_history_insert_own on public.plan_history for insert to authenticated
  with check ((select auth.uid()) = user_id);
-- No update/delete grants or policies. Account deletion cascades.
-- No curator RPC join; history is intentionally excluded from profiles.data.
-- Test two isolated users, anon, insert conflict DO NOTHING, update/delete denied, pagination,
-- offline edits, logout/login, concurrent append, account deletion and curator isolation.
