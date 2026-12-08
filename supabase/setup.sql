-- Activity Balance: вся схема базы одним файлом. Собрано командой `npm run db:setup` из supabase/migrations.
-- Выполняется один раз в новом проекте Supabase: SQL Editor → New query → вставить всё → Run.
-- Не править руками: меняйте миграции и пересоберите.

-- ======== 0001_init.sql ========

-- Activity Balance: схема базы (PostgreSQL / Supabase). Данные о здоровье — особая категория:
-- доступ только через правила на уровне строк (RLS). Каждый видит только своё;
-- куратор видит клиента, только пока клиент держит связь активной, и только разрешённые поля.

create extension if not exists pgcrypto;

-- Профиль пользователя (пол, рост, цель, настройки) и дни, возвращённые в расчёт вручную.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  anomaly_keep jsonb not null default '{}'::jsonb,
  sex text check (sex in ('male','female')),
  market text not null default 'ru' check (market in ('ru','eu','intl')), -- контур данных
  updated_at timestamptz not null default now()
);

-- Запись дня: вес, шаги, КБЖУ, тренировка, замеры, комментарий, отметка «необычный день».
-- jsonb, чтобы пустое поле = «нет данных», а не 0.
create table public.day_entries (
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, date)
);
create index day_entries_user_date on public.day_entries (user_id, date desc);

-- Согласия (152-ФЗ, GDPR): здоровье, фото для ИИ, показ фото куратору.
create table public.consents (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('health','photo_ai','photo_to_curator')),
  given_at timestamptz not null default now(),
  revoked_at timestamptz
);

-- Куратор и код приглашения.
create table public.curators (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  invite_code text not null unique,
  plan text not null default 'start' check (plan in ('start','pro')),
  max_clients int not null default 10
);

-- Связь куратор — клиент. Клиент сам решает, что видит куратор.
create table public.curator_links (
  curator_id uuid not null references public.curators(id) on delete cascade,
  client_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'active' check (status in ('active','revoked')),
  share jsonb not null default '{"food":true,"workouts":true,"measurements":true,"comments":true,"photos":false}'::jsonb,
  created_at timestamptz not null default now(),
  primary key (curator_id, client_id)
);

-- Комментарии куратора к дню клиента.
create table public.day_comments (
  id bigserial primary key,
  client_id uuid not null references auth.users(id) on delete cascade,
  curator_id uuid not null default auth.uid() references public.curators(id) on delete cascade,
  date date not null,
  text text not null check (length(text) between 1 and 2000),
  created_at timestamptz not null default now()
);

-- Подтверждённые оценки по фото (без самих снимков: снимки удаляются после подтверждения).
create table public.photo_estimates (
  id bigserial primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date date not null,
  provider text not null,          -- id провайдера, не модель: модель выбирает сервер
  draft jsonb not null,            -- компоненты, граммы, ккал, диапазон
  real_grams numeric,              -- если взвесили — для ошибки в %
  created_at timestamptz not null default now()
);

-- Учёт автоматических оценок для лимитов тарифа.
create table public.photo_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  used_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.day_entries enable row level security;
alter table public.consents enable row level security;
alter table public.curators enable row level security;
alter table public.curator_links enable row level security;
alter table public.day_comments enable row level security;
alter table public.photo_estimates enable row level security;
alter table public.photo_usage enable row level security;

create policy own_profile on public.profiles for all using (id = auth.uid()) with check (id = auth.uid());
create policy own_days on public.day_entries for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_consents on public.consents for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_estimates on public.photo_estimates for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_usage_read on public.photo_usage for select using (user_id = auth.uid());
-- photo_usage пишет только сервер оценки (service role), чтобы лимит нельзя было обойти.

create policy curator_self on public.curators for all using (id = auth.uid()) with check (id = auth.uid());
create policy link_parties on public.curator_links for select using (client_id = auth.uid() or curator_id = auth.uid());
-- клиент может отозвать доступ и менять, что видно куратору
create policy link_client_update on public.curator_links for update using (client_id = auth.uid()) with check (client_id = auth.uid());
create policy link_client_delete on public.curator_links for delete using (client_id = auth.uid());

create policy comments_read on public.day_comments for select using (client_id = auth.uid() or curator_id = auth.uid());
create policy comments_write on public.day_comments for insert with check (
  curator_id = auth.uid() and exists (
    select 1 from public.curator_links l
    where l.curator_id = auth.uid() and l.client_id = day_comments.client_id and l.status = 'active'
  )
);

-- Клиент подключает куратора по коду. Возвращает имя куратора.
create or replace function public.link_curator_by_code(invite_code text) returns text
language plpgsql security definer set search_path = public as $$
declare c public.curators;
declare n int;
begin
  select * into c from public.curators where curators.invite_code = link_curator_by_code.invite_code;
  if c.id is null then raise exception 'Код не найден'; end if;
  select count(*) into n from public.curator_links where curator_id = c.id and status = 'active';
  if n >= c.max_clients then raise exception 'У куратора заполнен тариф'; end if;
  insert into public.curator_links (curator_id, client_id) values (c.id, auth.uid())
    on conflict (curator_id, client_id) do update set status = 'active';
  insert into public.consents (user_id, kind) values (auth.uid(), 'health');
  return c.name;
end $$;

-- Снимок данных клиентов для кабинета куратора: только активные связи и только разрешённые поля.
create or replace function public.curator_clients_snapshot(since date)
returns table (client_id uuid, name text, profile jsonb, days jsonb)
language sql security definer set search_path = public stable as $$
  select l.client_id,
         coalesce(p.data->>'name', 'Клиент') as name,
         p.data as profile,
         coalesce((
           select jsonb_object_agg(d.date::text,
             (d.data
               - case when (l.share->>'food')::boolean then '{}'::text[] else array['kcal','protein','fat','carbs','kcalManual'] end
               - case when (l.share->>'workouts')::boolean then '{}'::text[] else array['steps','workoutType','workoutMin','hrAvg','hrMax','workoutSteps'] end
               - case when (l.share->>'measurements')::boolean then '{}'::text[] else array['weight','neck','waist','hips'] end
               - case when (l.share->>'comments')::boolean then '{}'::text[] else array['comment','wellbeing'] end))
           from public.day_entries d
           where d.user_id = l.client_id and d.date >= since
         ), '{}'::jsonb) as days
  from public.curator_links l
  join public.profiles p on p.id = l.client_id
  where l.curator_id = auth.uid() and l.status = 'active';
$$;

revoke all on function public.curator_clients_snapshot(date) from public;
grant execute on function public.curator_clients_snapshot(date) to authenticated;
grant execute on function public.link_curator_by_code(text) to authenticated;

-- ======== 0002_legal_consents.sql ========

-- Галочки на экране входа: условия, политика, согласие на обработку ПДн (включая здоровье), рассылки.
-- В журнал согласий добавляются новые виды и версия документов, которую принял пользователь.

alter table public.consents drop constraint if exists consents_kind_check;
alter table public.consents add constraint consents_kind_check
  check (kind in ('health','photo_ai','photo_to_curator','terms','privacy','marketing'));

alter table public.consents add column if not exists doc_version text;
alter table public.consents alter column user_id set default auth.uid();

-- снять согласие (рассылки) может сам пользователь; политика own_consents из 0001 это уже разрешает
create index if not exists consents_user_kind on public.consents (user_id, kind) where revoked_at is null;

-- ======== 0003_goal_proposals.sql ========

-- Режим и цели по калориям и БЖУ (ТЗ v36, раздел 8).
-- Сам режим и его история хранятся в профиле клиента (profiles.data → goals), куратор видит их
-- через curator_clients_snapshot. Изменить режим куратор не может — только предложить:
-- предложение применяется на устройстве клиента после его подтверждения.

create table public.goal_proposals (
  id bigserial primary key,
  client_id uuid not null references auth.users(id) on delete cascade,
  curator_id uuid not null default auth.uid() references public.curators(id) on delete cascade,
  setting jsonb not null,          -- { mode, pacePct?, targetDate?, proteinPerLean? }
  note text check (note is null or length(note) <= 1000),
  status text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(),
  responded_at timestamptz
);
create index goal_proposals_client on public.goal_proposals (client_id, status);

alter table public.goal_proposals enable row level security;

create policy goal_proposals_read on public.goal_proposals for select
  using (client_id = auth.uid() or curator_id = auth.uid());

-- предложить может только куратор с активной связью
create policy goal_proposals_write on public.goal_proposals for insert with check (
  curator_id = auth.uid() and status = 'pending' and exists (
    select 1 from public.curator_links l
    where l.curator_id = auth.uid() and l.client_id = goal_proposals.client_id and l.status = 'active'
  )
);

-- ответить (принять / отклонить) может только клиент
create policy goal_proposals_answer on public.goal_proposals for update
  using (client_id = auth.uid() and status = 'pending')
  with check (client_id = auth.uid() and status in ('accepted','declined'));

-- Ждущие предложения текущего пользователя с именем куратора (таблица curators клиенту не видна).
create or replace function public.my_goal_proposals()
returns table (id bigint, curator_name text, created_at timestamptz, setting jsonb, note text)
language sql security definer set search_path = public stable as $$
  select g.id, c.name, g.created_at, g.setting, g.note
  from public.goal_proposals g
  join public.curators c on c.id = g.curator_id
  join public.curator_links l on l.curator_id = g.curator_id and l.client_id = g.client_id and l.status = 'active'
  where g.client_id = auth.uid() and g.status = 'pending'
  order by g.created_at;
$$;

revoke all on function public.my_goal_proposals() from public;
grant execute on function public.my_goal_proposals() to authenticated;

-- ======== 0004_curator_promo_codes.sql ========

-- Промокоды кураторов (схема от 18.11.2026).
-- Код = фамилия куратора латиницей + сквозной номер по всей системе (последовательность): IVANOV0001.
-- Клиент вводит код → связь «на ведении», Премиум бесплатно, место в тарифе куратора занято.
-- Код не работает, если свободных мест нет. Куратор видит, кто пришёл по коду, и может отвязать.
-- Ведение закончилось → клиенту предложение Премиума −30 % на 3 месяца (действует 30 дней),
-- куратору — месяц тарифа за каждые 3 оплаты. Скидка и бонус — гипотезы; оплата пока не подключена,
-- поле paid_at заполнит обработчик платежей.

-- ---- Тарифы: пробный (2 места), «Старт» (10), «Про» (50) ----
alter table public.curators drop constraint if exists curators_plan_check;
alter table public.curators add constraint curators_plan_check check (plan in ('trial','start','pro'));
alter table public.curators add column if not exists surname text;
alter table public.curators add column if not exists code_no bigint;
alter table public.curators add column if not exists created_at timestamptz not null default now();

create sequence if not exists public.curator_code_seq start 1;

create or replace function public.curator_seats(plan text) returns int
language sql immutable as $$
  select case plan when 'trial' then 2 when 'pro' then 50 else 10 end;
$$;

-- ---- Связи: как пришёл клиент и чем закончилось ведение ----
alter table public.curator_links drop constraint if exists curator_links_status_check;
alter table public.curator_links add constraint curator_links_status_check
  check (status in ('active','revoked','ended','removed'));
alter table public.curator_links add column if not exists via text not null default 'code' check (via in ('code','manual'));
alter table public.curator_links add column if not exists ended_at timestamptz;

-- ---- Предложение со скидкой после ведения ----
create table if not exists public.referral_offers (
  id bigserial primary key,
  client_id uuid not null references auth.users(id) on delete cascade,
  curator_id uuid not null references public.curators(id) on delete cascade,
  discount_pct int not null default 30 check (discount_pct between 0 and 100),
  months int not null default 3 check (months between 1 and 24),
  created_at timestamptz not null default now(),
  valid_until date not null default (current_date + 30),
  paid_at timestamptz
);
create index if not exists referral_offers_client on public.referral_offers (client_id);
create index if not exists referral_offers_curator on public.referral_offers (curator_id) where paid_at is not null;

alter table public.referral_offers enable row level security;
-- читают обе стороны; пишут только функции ниже и обработчик платежей (service role)
create policy referral_offers_read on public.referral_offers for select
  using (client_id = auth.uid() or curator_id = auth.uid());

-- ---- Куратор: создать код ----
create or replace function public.create_curator_code(display_name text, surname_latin text) returns text
language plpgsql security definer set search_path = public as $$
declare s text := upper(regexp_replace(coalesce(surname_latin, ''), '[^A-Za-z]', '', 'g'));
declare n bigint;
declare code text;
declare existing text;
begin
  select invite_code into existing from public.curators where id = auth.uid();
  if existing is not null then return existing; end if; -- код постоянный, второй не выдаём
  s := left(s, 12);
  if length(s) < 2 then raise exception 'bad_format'; end if;
  n := nextval('public.curator_code_seq');
  code := s || lpad(n::text, 4, '0');
  insert into public.curators (id, name, invite_code, plan, max_clients, surname, code_no)
    values (auth.uid(), coalesce(nullif(trim(display_name), ''), initcap(s)), code, 'start', 10, s, n);
  return code;
end $$;

create or replace function public.my_curator_account()
returns table (display_name text, surname text, invite_code text, plan text)
language sql security definer set search_path = public stable as $$
  select c.name, c.surname, c.invite_code, c.plan from public.curators c where c.id = auth.uid();
$$;

-- ---- Клиент: привязка по коду (заменяет версию из 0001) ----
create or replace function public.link_curator_by_code(invite_code text) returns text
language plpgsql security definer set search_path = public as $$
declare c public.curators;
declare n int;
declare code text := upper(regexp_replace(coalesce(invite_code, ''), '[\s-]', '', 'g'));
begin
  if code !~ '^[A-Z]{2,12}[0-9]{4,7}$' then raise exception 'bad_format'; end if;
  select * into c from public.curators where curators.invite_code = code;
  if c.id is null then raise exception 'not_found'; end if;
  if c.id = auth.uid() then raise exception 'not_found'; end if; -- свой код не подходит
  select count(*) into n from public.curator_links where curator_id = c.id and status = 'active' and client_id <> auth.uid();
  if n >= public.curator_seats(c.plan) then raise exception 'no_seats'; end if;
  insert into public.curator_links (curator_id, client_id, via) values (c.id, auth.uid(), 'code')
    on conflict (curator_id, client_id) do update set status = 'active', via = 'code', ended_at = null, created_at = now();
  insert into public.consents (user_id, kind) values (auth.uid(), 'health');
  return c.name;
end $$;

-- ---- Конец ведения: куратор завершает / отвязывает, или клиент отключает сам ----
create or replace function public.end_link(cur uuid, cli uuid, how text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.curator_links set status = how, ended_at = now()
    where curator_id = cur and client_id = cli and status = 'active';
  if found and how = 'ended' then
    insert into public.referral_offers (client_id, curator_id) values (cli, cur);
  end if;
end $$;
revoke all on function public.end_link(uuid, uuid, text) from public;

create or replace function public.curator_end_link(client uuid, how text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if how not in ('ended','removed') then raise exception 'bad_status'; end if;
  perform public.end_link(auth.uid(), client, how);
end $$;

create or replace function public.client_end_link() returns void
language plpgsql security definer set search_path = public as $$
declare l record;
begin
  for l in select curator_id from public.curator_links where client_id = auth.uid() and status = 'active' loop
    perform public.end_link(l.curator_id, auth.uid(), 'ended');
  end loop;
end $$;

-- ---- Кабинет: кто пришёл по коду ----
create or replace function public.curator_referrals()
returns table (client_id uuid, name text, linked_at timestamptz, status text, ended_at timestamptz, paid_at timestamptz)
language sql security definer set search_path = public stable as $$
  select l.client_id,
         coalesce(p.data->>'name', 'Клиент'),
         l.created_at,
         l.status,
         l.ended_at,
         (select max(o.paid_at) from public.referral_offers o where o.client_id = l.client_id and o.curator_id = l.curator_id)
  from public.curator_links l
  left join public.profiles p on p.id = l.client_id
  where l.curator_id = auth.uid() and l.via = 'code'
  order by l.created_at;
$$;

-- ---- Клиент: открытое предложение со скидкой ----
create or replace function public.my_referral_offer()
returns table (curator_name text, invite_code text, discount_pct int, months int, valid_until date)
language sql security definer set search_path = public stable as $$
  select c.name, c.invite_code, o.discount_pct, o.months, o.valid_until
  from public.referral_offers o
  join public.curators c on c.id = o.curator_id
  where o.client_id = auth.uid() and o.paid_at is null and o.valid_until >= current_date
  order by o.created_at desc
  limit 1;
$$;

revoke all on function public.create_curator_code(text, text) from public;
revoke all on function public.my_curator_account() from public;
revoke all on function public.curator_end_link(uuid, text) from public;
revoke all on function public.client_end_link() from public;
revoke all on function public.curator_referrals() from public;
revoke all on function public.my_referral_offer() from public;
grant execute on function public.create_curator_code(text, text) to authenticated;
grant execute on function public.my_curator_account() to authenticated;
grant execute on function public.curator_end_link(uuid, text) to authenticated;
grant execute on function public.client_end_link() to authenticated;
grant execute on function public.curator_referrals() to authenticated;
grant execute on function public.my_referral_offer() to authenticated;
grant execute on function public.link_curator_by_code(text) to authenticated;

-- Тариф куратора меняет только обработчик платежей; max_clients оставлен для совместимости.
update public.curators set max_clients = public.curator_seats(plan);

-- Куратор больше не правит свою строку напрямую (иначе мог бы сам поднять тариф и число мест):
-- код создаёт create_curator_code, тариф — обработчик платежей.
drop policy if exists curator_self on public.curators;
create policy curator_self_read on public.curators for select using (id = auth.uid());

-- ======== 0005_photo_meals.sql ========

-- Подсчёт по фото: тариф для лимитов и правки граммов для калибровки.
--
-- Тариф берётся из subscriptions, а не из profiles.data: профиль пользователь правит сам (RLS own_profile),
-- поэтому лимит по нему можно обойти. subscriptions пишет только сервер биллинга (service role).
create table public.subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null default 'free' check (plan in ('free','basic','premium')),
  until timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.subscriptions enable row level security;
create policy own_subscription_read on public.subscriptions for select using (user_id = auth.uid());

-- Быстрый подсчёт оценок за последние 24 часа.
create index if not exists photo_usage_user_time on public.photo_usage (user_id, used_at desc);

-- photo_estimates.draft хранит подтверждённый приём (PhotoMeal): продукты, итоговые граммы
-- и граммы оценки ИИ до правки (items[].estGrams). По ним считается личная поправка оценки.
create index if not exists photo_estimates_user_date on public.photo_estimates (user_id, date desc);

-- Ошибки правок по продуктам: (оценка − итог) / итог, %. Для калибровки модели и личной поправки.
create or replace view public.photo_edit_errors with (security_invoker = true) as
select e.user_id, e.date, e.provider,
       it->>'name' as name, it->>'foodId' as food_id,
       (it->>'estGrams')::numeric as est_grams, (it->>'grams')::numeric as grams,
       round(((it->>'estGrams')::numeric - (it->>'grams')::numeric) / nullif((it->>'grams')::numeric, 0) * 100, 1) as error_pct
from public.photo_estimates e, jsonb_array_elements(e.draft->'items') it
where it ? 'estGrams';

-- ======== 0006_pilot_sync.sql ========

-- Пилот с куратором (19.11.2026): клиент и куратор на разных телефонах.
-- 1) Связь с куратором восстанавливается с сервера (новый телефон, другой браузер, куратор отвязал).
-- 2) «Что видит куратор» клиент меняет через функцию: напрямую строку связи править нельзя,
--    иначе клиент мог бы сам вернуть связь, которую куратор завершил, и занять место сверх тарифа.
-- 3) Комментарии куратора видны клиенту на «Дне», а куратору — после перезагрузки кабинета.
-- 4) Куратору не уходят приёмы по фото, если клиент закрыл питание; клиент без профиля тоже виден.

-- ---- 1. Активная связь текущего клиента ----
create or replace function public.my_curator_link()
returns table (curator_name text, invite_code text, linked_at timestamptz, share jsonb)
language sql security definer set search_path = public stable as $$
  select c.name, c.invite_code, l.created_at, l.share
  from public.curator_links l
  join public.curators c on c.id = l.curator_id
  where l.client_id = auth.uid() and l.status = 'active'
  order by l.created_at desc
  limit 1;
$$;

-- ---- 2. Что видит куратор ----
drop policy if exists link_client_update on public.curator_links;
drop policy if exists link_client_delete on public.curator_links;

create or replace function public.set_curator_share(new_share jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare s jsonb := '{}'::jsonb;
declare k text;
begin
  foreach k in array array['food','workouts','measurements','comments','photos'] loop
    s := s || jsonb_build_object(k, coalesce((new_share->>k)::boolean, false));
  end loop;
  update public.curator_links set share = s where client_id = auth.uid() and status = 'active';
end $$;

-- ---- 3. Комментарии куратора ----
create index if not exists day_comments_client_date on public.day_comments (client_id, date desc);

-- Клиенту: комментарии к дням с даты since, с именем куратора (таблица curators клиенту не видна).
create or replace function public.my_day_comments(since date)
returns table (id bigint, date date, text text, curator_name text, created_at timestamptz)
language sql security definer set search_path = public stable as $$
  select m.id, m.date, m.text, c.name, m.created_at
  from public.day_comments m
  join public.curators c on c.id = m.curator_id
  where m.client_id = auth.uid() and m.date >= since
  order by m.date, m.created_at;
$$;

-- ---- 4. Снимок для кабинета куратора (заменяет версию из 0001) ----
create or replace function public.curator_clients_snapshot(since date)
returns table (client_id uuid, name text, profile jsonb, days jsonb)
language sql security definer set search_path = public stable as $$
  select l.client_id,
         coalesce(nullif(trim(p.data->>'name'), ''), 'Клиент') as name,
         coalesce(p.data, '{}'::jsonb) as profile,
         coalesce((
           select jsonb_object_agg(d.date::text,
             (d.data
               - case when coalesce((l.share->>'food')::boolean, false) then '{}'::text[] else array['kcal','protein','fat','carbs','kcalManual','photoMeals'] end
               - case when coalesce((l.share->>'workouts')::boolean, false) then '{}'::text[] else array['steps','workoutType','workoutKind','workoutMin','hrAvg','hrMax','workoutSteps'] end
               - case when coalesce((l.share->>'measurements')::boolean, false) then '{}'::text[] else array['weight','neck','waist','hips'] end
               - case when coalesce((l.share->>'comments')::boolean, false) then '{}'::text[] else array['comment','wellbeing'] end))
           from public.day_entries d
           where d.user_id = l.client_id and d.date >= since
         ), '{}'::jsonb) as days
  from public.curator_links l
  left join public.profiles p on p.id = l.client_id
  where l.curator_id = auth.uid() and l.status = 'active';
$$;

revoke all on function public.my_curator_link() from public;
revoke all on function public.set_curator_share(jsonb) from public;
revoke all on function public.my_day_comments(date) from public;
revoke all on function public.curator_clients_snapshot(date) from public;
grant execute on function public.my_curator_link() to authenticated;
grant execute on function public.set_curator_share(jsonb) to authenticated;
grant execute on function public.my_day_comments(date) to authenticated;
grant execute on function public.curator_clients_snapshot(date) to authenticated;

-- В Supabase функции по умолчанию доступны и роли anon (без входа). Все функции приложения — только после входа.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'link_curator_by_code','curator_clients_snapshot','create_curator_code','my_curator_account',
      'curator_end_link','client_end_link','curator_referrals','my_referral_offer','my_goal_proposals',
      'my_curator_link','set_curator_share','my_day_comments','end_link','curator_seats')
  loop
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke execute on function %s from anon', f.sig);
    end if;
  end loop;
end $$;

-- ======== 0007_notifications.sql ========

-- Уведомления (19.11.2026): веб-пуши в браузере и Telegram-бот.
-- Настройки (что и во сколько присылать, часовой пояс) лежат в профиле: profiles.data.notify.
-- Отправляет Edge Function «notify» (supabase/functions/notify), её каждые 5 минут вызывает pg_cron.

-- ---- Подписки браузеров на пуши ----
create table if not exists public.push_subscriptions (
  id bigserial primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
drop policy if exists push_own_read on public.push_subscriptions;
create policy push_own_read on public.push_subscriptions for select using (user_id = auth.uid());
drop policy if exists push_own_delete on public.push_subscriptions;
create policy push_own_delete on public.push_subscriptions for delete using (user_id = auth.uid());

-- Сохранить подписку этого браузера. Если раньше в нём входил другой пользователь — подписка переходит к текущему.
create or replace function public.save_push_subscription(sub_endpoint text, sub_p256dh text, sub_auth text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'auth'; end if;
  if sub_endpoint !~ '^https://' or length(sub_endpoint) > 1000 then raise exception 'endpoint'; end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (auth.uid(), sub_endpoint, sub_p256dh, sub_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
end $$;

-- ---- Telegram ----
-- Привязка: приложение просит у функции ссылку t.me/<бот>?start=<код>, бот по коду записывает чат.
-- Писать сюда может только сервер; пользователь видит и удаляет свою строку.
create table if not exists public.telegram_links (
  user_id uuid primary key references auth.users(id) on delete cascade,
  chat_id bigint not null,
  username text,
  linked_at timestamptz not null default now()
);
alter table public.telegram_links enable row level security;
drop policy if exists tg_own_read on public.telegram_links;
create policy tg_own_read on public.telegram_links for select using (user_id = auth.uid());
drop policy if exists tg_own_delete on public.telegram_links;
create policy tg_own_delete on public.telegram_links for delete using (user_id = auth.uid());

create table if not exists public.telegram_link_codes (
  code text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null
);
alter table public.telegram_link_codes enable row level security;

-- ---- Журнал отправленного: одно напоминание не уходит дважды ----
create table if not exists public.notify_log (
  user_id uuid not null references auth.users(id) on delete cascade,
  ref text not null,             -- вид + местная дата, например weigh:2026-11-19
  sent_at timestamptz not null default now(),
  primary key (user_id, ref)
);
alter table public.notify_log enable row level security;

-- Комментарий куратора: отметка, что клиенту уже сообщили.
alter table public.day_comments add column if not exists notified_at timestamptz;
create index if not exists day_comments_unnotified on public.day_comments (created_at) where notified_at is null;

-- ---- Секреты сервера: ключи VAPID (создаёт функция) и пароль для вызова по расписанию ----
create table if not exists public.notify_secrets (
  key text primary key,
  value text not null
);
alter table public.notify_secrets enable row level security;
insert into public.notify_secrets (key, value) values ('cron', encode(gen_random_bytes(24), 'hex')) on conflict (key) do nothing;

-- Таблицы без правил доступа: читать и писать может только сервер (service_role).
revoke all on public.telegram_link_codes, public.notify_log, public.notify_secrets from anon, authenticated;

-- ---- Расписание: каждые 5 минут вызвать функцию notify ----
-- pg_cron и pg_net включаются здесь, если можно; если нет — включить в Database → Extensions.
do $$ begin create extension if not exists pg_cron; exception when others then raise notice 'pg_cron: %', sqlerrm; end $$;
do $$ begin create extension if not exists pg_net with schema extensions; exception when others then raise notice 'pg_net: %', sqlerrm; end $$;

-- Функция сама вызывает это при первом запуске со своим адресом — вручную ничего вписывать не нужно.
create or replace function public.ensure_notify_cron(fn_url text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare cmd text;
begin
  if fn_url !~ '^https://[a-z0-9.-]+/functions/v1/notify$' then raise exception 'url'; end if;
  if not exists (select 1 from pg_extension where extname = 'pg_cron') or not exists (select 1 from pg_extension where extname = 'pg_net') then
    return 'no-extensions';
  end if;
  cmd := format(
    $c$select net.http_post(url := %L, body := '{"action":"tick"}'::jsonb,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', (select value from public.notify_secrets where key = 'cron')))$c$,
    fn_url);
  if exists (select 1 from cron.job where jobname = 'activity-balance-notify' and command = cmd) then return 'ok'; end if;
  perform cron.schedule('activity-balance-notify', '*/5 * * * *', cmd);
  return 'scheduled';
end $$;

revoke all on function public.save_push_subscription(text, text, text) from public;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;
revoke all on function public.ensure_notify_cron(text) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function public.save_push_subscription(text, text, text) from anon';
    execute 'revoke execute on function public.ensure_notify_cron(text) from anon, authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.ensure_notify_cron(text) to service_role';
  end if;
end $$;

-- ======== 0008_extra_measurements.sql ========

-- Необязательные замеры (22.11.2026): грудь и бицепс (chest, biceps) в day_entries.data.
-- Отдельных колонок не нужно — день хранится JSON. Куратору они видны вместе с весом и замерами,
-- только если клиент разрешил «вес и замеры»; иначе вырезаются, как шея, живот и бёдра.

create or replace function public.curator_clients_snapshot(since date)
returns table (client_id uuid, name text, profile jsonb, days jsonb)
language sql security definer set search_path = public stable as $$
  select l.client_id,
         coalesce(nullif(trim(p.data->>'name'), ''), 'Клиент') as name,
         coalesce(p.data, '{}'::jsonb) as profile,
         coalesce((
           select jsonb_object_agg(d.date::text,
             (d.data
               - case when coalesce((l.share->>'food')::boolean, false) then '{}'::text[] else array['kcal','protein','fat','carbs','kcalManual','photoMeals'] end
               - case when coalesce((l.share->>'workouts')::boolean, false) then '{}'::text[] else array['steps','workoutType','workoutKind','workoutMin','hrAvg','hrMax','workoutSteps'] end
               - case when coalesce((l.share->>'measurements')::boolean, false) then '{}'::text[] else array['weight','neck','waist','hips','chest','biceps'] end
               - case when coalesce((l.share->>'comments')::boolean, false) then '{}'::text[] else array['comment','wellbeing'] end))
           from public.day_entries d
           where d.user_id = l.client_id and d.date >= since
         ), '{}'::jsonb) as days
  from public.curator_links l
  left join public.profiles p on p.id = l.client_id
  where l.curator_id = auth.uid() and l.status = 'active';
$$;

revoke all on function public.curator_clients_snapshot(date) from public;
grant execute on function public.curator_clients_snapshot(date) to authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.curator_clients_snapshot(date) from anon;
  end if;
end $$;

-- ======== 0009_curator_diary_period.sql ========

-- The client grants a separate diary period for each connection.
alter table public.curator_links add column if not exists diary_from date;

create or replace function public.reset_curator_diary_period()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.diary_from := null;
  return new;
end;
$$;

drop trigger if exists reset_curator_diary_period on public.curator_links;
create trigger reset_curator_diary_period
before update on public.curator_links
for each row when (
  old.created_at is distinct from new.created_at
  or (old.status is distinct from new.status and new.status = 'active')
)
execute function public.reset_curator_diary_period();

-- Keep the original link RPC for older clients.
create or replace function public.my_curator_link_with_period()
returns table (curator_name text, invite_code text, linked_at timestamptz, share jsonb, diary_from date)
language sql security definer set search_path = '' stable as $$
  select c.name, c.invite_code, l.created_at, l.share,
         coalesce(l.diary_from, (l.created_at at time zone 'UTC')::date)
  from public.curator_links l
  join public.curators c on c.id = l.curator_id
  where l.client_id = auth.uid() and l.status = 'active'
  order by l.created_at desc, l.curator_id
  limit 1;
$$;

create or replace function public.set_curator_diary_period(
  curator_code text, linked_at timestamptz, start_date date
)
returns date
language plpgsql security definer set search_path = '' as $$
begin
  -- Allow for the client's calendar being one day ahead of UTC.
  if start_date is null or not isfinite(start_date)
     or start_date < date '0001-01-01'
     or start_date > (now() at time zone 'UTC')::date + 1 then
    raise exception 'invalid_diary_date';
  end if;

  update public.curator_links l
  set diary_from = start_date
  from public.curators c
  where c.id = l.curator_id and c.invite_code = curator_code
    and l.client_id = auth.uid() and l.status = 'active'
    and l.created_at = linked_at;
  if not found then
    raise exception 'curator_link_changed';
  end if;
  return start_date;
end;
$$;

-- The optional requested lower bound can narrow access, never extend it.
create or replace function public.curator_clients_snapshot(since date)
returns table (client_id uuid, name text, profile jsonb, days jsonb)
language sql security definer set search_path = '' stable as $$
  select l.client_id,
         coalesce(nullif(trim(p.data->>'name'), ''), 'Клиент') as name,
         coalesce(p.data, '{}'::jsonb) as profile,
         coalesce((
           select jsonb_object_agg(d.date::text,
             (d.data
               - case when coalesce((l.share->>'food')::boolean, false) then '{}'::text[] else array['kcal','protein','fat','carbs','kcalManual'] end
               - case when coalesce((l.share->>'food')::boolean, false) and coalesce((l.share->>'photos')::boolean, false) then '{}'::text[] else array['photoMeals'] end
               - case when coalesce((l.share->>'workouts')::boolean, false) then '{}'::text[] else array['steps','workoutType','workoutKind','workoutMin','hrAvg','hrMax','workoutSteps'] end
               - case when coalesce((l.share->>'measurements')::boolean, false) then '{}'::text[] else array['weight','neck','waist','hips','chest','biceps'] end
               - case when coalesce((l.share->>'comments')::boolean, false) then '{}'::text[] else array['comment','wellbeing'] end
               - 'botAt'))
           from public.day_entries d
           where d.user_id = l.client_id
             and d.date >= greatest(since, coalesce(l.diary_from, (l.created_at at time zone 'UTC')::date))
         ), '{}'::jsonb) as days
  from public.curator_links l
  left join public.profiles p on p.id = l.client_id
  where l.curator_id = auth.uid() and l.status = 'active';
$$;

revoke all on function public.reset_curator_diary_period() from public, anon, authenticated;
revoke all on function public.my_curator_link_with_period() from public, anon;
revoke all on function public.set_curator_diary_period(text, timestamptz, date) from public, anon;
revoke all on function public.curator_clients_snapshot(date) from public, anon;
grant execute on function public.my_curator_link_with_period() to authenticated;
grant execute on function public.set_curator_diary_period(text, timestamptz, date) to authenticated;
grant execute on function public.curator_clients_snapshot(date) to authenticated;

-- ======== 0010_multiple_workouts.sql ========

-- Additional sessions follow the same sharing permission as the first workout.
-- The optional requested lower bound can narrow access, never extend it.
create or replace function public.curator_clients_snapshot(since date)
returns table (client_id uuid, name text, profile jsonb, days jsonb)
language sql security definer set search_path = '' stable as $$
  select l.client_id,
         coalesce(nullif(trim(p.data->>'name'), ''), 'Клиент') as name,
         coalesce(p.data, '{}'::jsonb) as profile,
         coalesce((
           select jsonb_object_agg(d.date::text,
             (d.data
               - case when coalesce((l.share->>'food')::boolean, false) then '{}'::text[] else array['kcal','protein','fat','carbs','kcalManual'] end
               - case when coalesce((l.share->>'food')::boolean, false) and coalesce((l.share->>'photos')::boolean, false) then '{}'::text[] else array['photoMeals'] end
               - case when coalesce((l.share->>'workouts')::boolean, false) then '{}'::text[] else array['steps','workoutType','workoutKind','workoutMin','hrAvg','hrMax','workoutSteps','workouts','additionalWorkouts'] end
               - case when coalesce((l.share->>'measurements')::boolean, false) then '{}'::text[] else array['weight','neck','waist','hips','chest','biceps'] end
               - case when coalesce((l.share->>'comments')::boolean, false) then '{}'::text[] else array['comment','wellbeing'] end
               - 'botAt'))
           from public.day_entries d
           where d.user_id = l.client_id
             and d.date >= greatest(since, coalesce(l.diary_from, (l.created_at at time zone 'UTC')::date))
         ), '{}'::jsonb) as days
  from public.curator_links l
  left join public.profiles p on p.id = l.client_id
  where l.curator_id = auth.uid() and l.status = 'active';
$$;

revoke all on function public.curator_clients_snapshot(date) from public, anon;
grant execute on function public.curator_clients_snapshot(date) to authenticated;

-- An older diary writer can omit the new field. An explicit empty array clears it.
create or replace function public.preserve_additional_workouts()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.data ? 'additionalWorkouts' and not (new.data ? 'additionalWorkouts') then
    new.data := new.data || pg_catalog.jsonb_build_object('additionalWorkouts', old.data->'additionalWorkouts');
  end if;
  return new;
end;
$$;

create trigger preserve_additional_workouts
before update of data on public.day_entries
for each row execute function public.preserve_additional_workouts();

revoke all on function public.preserve_additional_workouts() from public, anon, authenticated;

-- Clients check this before writing additional sessions to a cloud project.
create or replace function public.workout_lists_supported()
returns boolean language sql stable set search_path = '' as $$ select true; $$;

revoke all on function public.workout_lists_supported() from public, anon;
grant execute on function public.workout_lists_supported() to authenticated;

-- ======== 0011_fatsecret_manual.sql ========

-- Manual import. Apply to Preview first. The FatSecret Edge Function has a separate Preview gate.
create schema if not exists fatsecret_private;
revoke all on schema fatsecret_private from public, anon, authenticated;

create table fatsecret_private.manual_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  access_pair text,
  pending_pair text,
  request_hash text unique,
  reservation text,
  expires_at timestamptz,
  started_at timestamptz,
  last_read_at timestamptz
);
alter table fatsecret_private.manual_connections enable row level security;
revoke all on fatsecret_private.manual_connections from public, anon, authenticated;

-- The Edge Function supplies the account ID only after verifying its Supabase access token.
create or replace function public.fatsecret_manual_connection(
  p_user uuid, p_action text, p_value text, p_hash text, p_lock text
) returns text
language plpgsql security definer set search_path = '' as $$
declare result text;
begin
  case p_action
    when 'status' then
      select 'connected' into result from fatsecret_private.manual_connections
      where user_id = p_user and access_pair is not null;
    when 'reserve_start' then
      insert into fatsecret_private.manual_connections as connection(user_id, reservation, started_at)
      values(p_user, p_lock, now())
      on conflict (user_id) do update set reservation = excluded.reservation, started_at = now(),
        pending_pair = null, request_hash = null, expires_at = null
      where connection.started_at is null or connection.started_at < now() - interval '5 seconds'
      returning 'reserved' into result;
    when 'start' then
      update fatsecret_private.manual_connections
      set pending_pair = p_value, request_hash = p_hash, expires_at = now() + interval '10 minutes', reservation = null
      where user_id = p_user and reservation = p_lock
      returning 'pending' into result;
    when 'consume' then
      select pending_pair into result from fatsecret_private.manual_connections
      where user_id = p_user and request_hash = p_hash and expires_at > now()
      for update;
      if result is not null then
        update fatsecret_private.manual_connections set pending_pair = null where user_id = p_user;
      end if;
    when 'connect' then
      update fatsecret_private.manual_connections
      set access_pair = p_value, request_hash = null, expires_at = null
      where user_id = p_user and request_hash = p_hash and pending_pair is null and expires_at > now()
      returning 'connected' into result;
    when 'read' then
      update fatsecret_private.manual_connections set last_read_at = now()
      where user_id = p_user and access_pair is not null and
        (last_read_at is null or last_read_at < now() - interval '5 seconds')
      returning access_pair into result;
      if result is null and exists(select 1 from fatsecret_private.manual_connections where user_id = p_user and access_pair is not null) then
        result := 'rate_limited';
      end if;
    when 'expire_access' then
      update fatsecret_private.manual_connections set access_pair = null, last_read_at = null
      where user_id = p_user and access_pair = p_value;
    when 'disconnect' then
      delete from fatsecret_private.manual_connections where user_id = p_user;
    else
      raise exception 'invalid_action';
  end case;
  return result;
end $$;
revoke all on function public.fatsecret_manual_connection(uuid,text,text,text,text) from public, anon, authenticated;
grant execute on function public.fatsecret_manual_connection(uuid,text,text,text,text) to service_role;

-- Keep imported nutrition when a client overwrites a day using a snapshot taken before import.
create or replace function public.fatsecret_preserve_import()
returns trigger language plpgsql set search_path = '' as $$
declare receipt text := old.data->>'fatsecretImportId';
declare nutrition_fields text[] := array['kcal','protein','fat','carbs','kcalManual','photoMeals','fatsecretImportId'];
begin
  if tg_op = 'DELETE' then
    if current_user in ('authenticated','anon') and receipt is not null and current_setting('activity_balance.fatsecret_delete', true) is distinct from
      old.user_id::text || ':' || old.date::text || ':' || receipt then
      return null;
    end if;
    return old;
  end if;
  if receipt is not null and new.data->>'fatsecretImportId' is distinct from receipt then
    new.data := (new.data - nutrition_fields) || (
      select coalesce(jsonb_object_agg(key,value), '{}'::jsonb)
      from jsonb_each(old.data) where key = any(nutrition_fields)
    );
  end if;
  return new;
end $$;
revoke all on function public.fatsecret_preserve_import() from public, anon, authenticated;
create trigger fatsecret_preserve_import before update of data or delete on public.day_entries
for each row execute function public.fatsecret_preserve_import();

-- An explicit clear is accepted only for the exact saved day shown to the account owner.
create or replace function public.fatsecret_clear_day(p_date date, p_expected jsonb)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare uid uuid := auth.uid();
declare receipt text := p_expected->>'fatsecretImportId';
declare deleted integer;
begin
  if uid is null or coalesce(auth.jwt()->>'is_anonymous','false') <> 'false' or receipt is null then return false; end if;
  perform set_config('activity_balance.fatsecret_delete', uid::text || ':' || p_date::text || ':' || receipt, true);
  delete from public.day_entries where user_id = uid and date = p_date and data = p_expected;
  get diagnostics deleted = row_count;
  return deleted = 1;
end $$;
revoke all on function public.fatsecret_clear_day(date,jsonb) from public, anon;
grant execute on function public.fatsecret_clear_day(date,jsonb) to authenticated;

-- The owner already has permission to edit their own nutrition. A concurrent nutrition entry wins.
create or replace function public.fatsecret_import_manual(p_rows jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare uid uuid := auth.uid();
declare item jsonb;
declare item_date date;
declare payload jsonb;
declare actual jsonb;
declare imported jsonb := '[]'::jsonb;
declare skipped jsonb := '[]'::jsonb;
begin
  if uid is null or coalesce(auth.jwt()->>'is_anonymous','false') <> 'false' then raise exception 'unauthorized'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'invalid_rows'; end if;
  if jsonb_array_length(p_rows) not between 1 and 93 then raise exception 'invalid_rows'; end if;
  if (select count(distinct row->>'date') from jsonb_array_elements(p_rows) row) <> jsonb_array_length(p_rows) then
    raise exception 'duplicate_dates';
  end if;
  for item in select value from jsonb_array_elements(p_rows) order by value->>'date' loop
    if coalesce(item->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'invalid_date'; end if;
    item_date := (item->>'date')::date;
    if item_date < date '1970-01-01' or item_date > current_date then raise exception 'invalid_date'; end if;
    if exists (
      select 1 from unnest(array['kcal','protein','fat','carbs']) as field
      where case when jsonb_typeof(item->field) = 'number'
        then (item->>field)::numeric not between 0 and 100000
        else true end
    ) then raise exception 'invalid_nutrition'; end if;
    payload := jsonb_build_object('kcal', item->'kcal', 'protein', item->'protein',
      'fat', item->'fat', 'carbs', item->'carbs', 'kcalManual', true,
      'fatsecretImportId', gen_random_uuid(),
      'updatedAt', floor(extract(epoch from clock_timestamp()) * 1000));
    insert into public.day_entries as entry(user_id,date,data)
    values(uid,item_date,payload)
    on conflict(user_id,date) do update set data = entry.data || excluded.data, updated_at = clock_timestamp()
    where not (entry.data ?| array['kcal','protein','fat','carbs','fatsecretImportId'])
      and coalesce(entry.data->'photoMeals','[]'::jsonb) = '[]'::jsonb
    returning data into actual;
    if found then
      imported := imported || jsonb_build_array(jsonb_build_object('date',item_date,'data',actual));
    else
      skipped := skipped || jsonb_build_array(item_date);
    end if;
  end loop;
  return jsonb_build_object('imported', imported, 'skipped', skipped);
end $$;
revoke all on function public.fatsecret_import_manual(jsonb) from public, anon;
grant execute on function public.fatsecret_import_manual(jsonb) to authenticated;

-- Internal import receipt is never part of a curator snapshot.
create or replace function public.curator_clients_snapshot(since date)
returns table (client_id uuid, name text, profile jsonb, days jsonb)
language sql security definer set search_path = '' stable as $$
  select l.client_id,
         coalesce(nullif(trim(p.data->>'name'), ''), 'Клиент') as name,
         coalesce(p.data, '{}'::jsonb) as profile,
         coalesce((
           select jsonb_object_agg(d.date::text,
             (d.data
               - case when coalesce((l.share->>'food')::boolean, false) then '{}'::text[] else array['kcal','protein','fat','carbs','kcalManual'] end
               - case when coalesce((l.share->>'food')::boolean, false) and coalesce((l.share->>'photos')::boolean, false) then '{}'::text[] else array['photoMeals'] end
               - case when coalesce((l.share->>'workouts')::boolean, false) then '{}'::text[] else array['steps','workoutType','workoutKind','workoutMin','hrAvg','hrMax','workoutSteps','workouts','additionalWorkouts'] end
               - case when coalesce((l.share->>'measurements')::boolean, false) then '{}'::text[] else array['weight','neck','waist','hips','chest','biceps'] end
               - case when coalesce((l.share->>'comments')::boolean, false) then '{}'::text[] else array['comment','wellbeing'] end
               - array['botAt','fatsecretImportId']))
           from public.day_entries d
           where d.user_id = l.client_id
             and d.date >= greatest(since, coalesce(l.diary_from, (l.created_at at time zone 'UTC')::date))
         ), '{}'::jsonb) as days
  from public.curator_links l
  left join public.profiles p on p.id = l.client_id
  where l.curator_id = auth.uid() and l.status = 'active';
$$;

revoke all on function public.curator_clients_snapshot(date) from public, anon;
grant execute on function public.curator_clients_snapshot(date) to authenticated;

-- ======== 0012_fatsecret_today.sql ========

-- Keep imported nutrition when a client overwrites a day using a snapshot taken before import.
create or replace function public.fatsecret_preserve_import()
returns trigger language plpgsql set search_path = '' as $$
declare receipt text := old.data->>'fatsecretImportId';
declare nutrition_fields text[] := array['kcal','protein','fat','carbs','kcalManual','photoMeals','fatsecretImportId'];
begin
  if tg_op = 'DELETE' then
    if current_user in ('authenticated','anon') and receipt is not null and current_setting('activity_balance.fatsecret_delete', true) is distinct from
      old.user_id::text || ':' || old.date::text || ':' || receipt then
      return null;
    end if;
    return old;
  end if;
  if receipt is not null and new.data->>'fatsecretImportId' is distinct from receipt
     and current_setting('activity_balance.fatsecret_refresh', true) is distinct from
       old.user_id::text || ':' || old.date::text || ':' || receipt then
    new.data := (new.data - nutrition_fields) || (
      select coalesce(jsonb_object_agg(key,value), '{}'::jsonb)
      from jsonb_each(old.data) where key = any(nutrition_fields)
    );
  end if;
  return new;
end $$;
revoke all on function public.fatsecret_preserve_import() from public, anon, authenticated;
-- Replace an explicitly confirmed imported total if the diary row still matches the preview.
create or replace function public.fatsecret_refresh_day(p_date date, p_incoming jsonb, p_expected jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare uid uuid := auth.uid();
declare receipt text := p_expected->>'fatsecretImportId';
declare result jsonb;
begin
  if uid is null or coalesce(auth.jwt()->>'is_anonymous','false') <> 'false' or receipt is null then
    return null;
  end if;
  -- Allow local midnight at the edges of the server's UTC date.
  if p_date is null or p_date not between current_date - 1 and current_date + 1 then return null; end if;
  if exists (
    select 1 from unnest(array['kcal','protein','fat','carbs']) as field
    where case when jsonb_typeof(p_incoming->field) = 'number'
      then (p_incoming->>field)::numeric not between 0 and 100000
      else true end
  ) then raise exception 'invalid_nutrition'; end if;
  perform set_config('activity_balance.fatsecret_refresh', uid::text || ':' || p_date::text || ':' || receipt, true);
  update public.day_entries
  set data = data || jsonb_build_object(
        'kcal', p_incoming->'kcal', 'protein', p_incoming->'protein',
        'fat', p_incoming->'fat', 'carbs', p_incoming->'carbs', 'kcalManual', true,
        'fatsecretImportId', gen_random_uuid(),
        'updatedAt', floor(extract(epoch from clock_timestamp()) * 1000)),
      updated_at = clock_timestamp()
  where user_id = uid and date = p_date and data = p_expected
    and coalesce(data->'photoMeals', '[]'::jsonb) = '[]'::jsonb
  returning data into result;
  perform set_config('activity_balance.fatsecret_refresh', '', true);
  return result;
end $$;
revoke all on function public.fatsecret_refresh_day(date,jsonb,jsonb) from public, anon;
grant execute on function public.fatsecret_refresh_day(date,jsonb,jsonb) to authenticated;

-- ======== 0013_curator_report_inbox.sql ========

-- Share report arrival only for the current curator relationship. The diary date can be earlier.
create or replace function public.curator_clients_snapshot(since date)
returns table (client_id uuid, name text, profile jsonb, days jsonb)
language sql security definer set search_path = '' stable as $$
  select l.client_id,
         coalesce(nullif(trim(p.data->>'name'), ''), 'Клиент') as name,
         coalesce(p.data, '{}'::jsonb) as profile,
         coalesce((
           select jsonb_object_agg(d.date::text,
             (d.data
               - case when coalesce((l.share->>'food')::boolean, false) then '{}'::text[] else array['kcal','protein','fat','carbs','kcalManual'] end
               - case when coalesce((l.share->>'food')::boolean, false) and coalesce((l.share->>'photos')::boolean, false) then '{}'::text[] else array['photoMeals'] end
               - case when coalesce((l.share->>'workouts')::boolean, false) then '{}'::text[] else array['steps','workoutType','workoutKind','workoutMin','hrAvg','hrMax','workoutSteps','workouts','additionalWorkouts'] end
               - case when coalesce((l.share->>'measurements')::boolean, false) then '{}'::text[] else array['weight','neck','waist','hips','chest','biceps'] end
               - case when coalesce((l.share->>'comments')::boolean, false) then '{}'::text[] else array['comment','wellbeing'] end
               - case
                   when jsonb_typeof(d.data->'reportSentAt') = 'number' then
                     case when (d.data->>'reportSentAt')::numeric >= extract(epoch from l.created_at) * 1000
                       then '{}'::text[] else array['reportSentAt'] end
                   else array['reportSentAt']
                 end
               - array['botAt','fatsecretImportId']))
           from public.day_entries d
           where d.user_id = l.client_id
             and d.date >= greatest(since, coalesce(l.diary_from, (l.created_at at time zone 'UTC')::date))
         ), '{}'::jsonb) as days
  from public.curator_links l
  left join public.profiles p on p.id = l.client_id
  where l.curator_id = auth.uid() and l.status = 'active';
$$;

revoke all on function public.curator_clients_snapshot(date) from public, anon;
grant execute on function public.curator_clients_snapshot(date) to authenticated;

-- ======== 0014_curator_consent.sql ========

-- Existing connections keep their previously granted permissions.
alter table public.curator_links add column if not exists access_consented_at timestamptz;

create or replace function public.preview_curator_connection(code text)
returns table (curator_id uuid, curator_name text)
language sql security definer set search_path = '' stable as $$
  select c.id, c.name
  from public.curators c
  where auth.uid() is not null and c.id <> auth.uid()
    and c.invite_code = upper(regexp_replace(code, '[\s-]', '', 'g'));
$$;

create or replace function public.connect_curator_with_consent(
  code text, expected_curator uuid, start_date date, consent boolean, share_photos boolean
)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  client uuid := auth.uid();
  c public.curators;
  connected_at timestamptz := now();
begin
  if client is null or consent is distinct from true then
    raise exception 'curator_consent_required';
  end if;
  if start_date is null or start_date not between
    (now() at time zone 'UTC')::date - 1 and (now() at time zone 'UTC')::date + 1 then
    raise exception 'invalid_diary_date';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(client::text, 0));
  select * into c from public.curators
  where id = expected_curator and id <> client
    and invite_code = upper(regexp_replace(code, '[\s-]', '', 'g'))
  for update;
  if not found then raise exception 'not_found'; end if;

  if exists (select 1 from public.curator_links where client_id = client and status = 'active') then
    if exists (select 1 from public.curator_links where client_id = client
      and curator_id = c.id and status = 'active' and access_consented_at is not null) then
      return c.name;
    end if;
    raise exception 'curator_link_changed';
  end if;
  if (select count(*) from public.curator_links where curator_id = c.id and status = 'active')
    >= public.curator_seats(c.plan) then
    raise exception 'no_seats';
  end if;

  insert into public.curator_links (curator_id, client_id, via, created_at)
    values (c.id, client, 'code', connected_at)
    on conflict (curator_id, client_id) do update set
      status = 'active', via = 'code', ended_at = null, created_at = excluded.created_at;

  -- Set the new period after the existing reset trigger has run on reconnection.
  update public.curator_links
  set access_consented_at = connected_at, diary_from = start_date,
      share = jsonb_build_object('food', true, 'workouts', true, 'measurements', true,
        'comments', true, 'photos', coalesce(share_photos, false))
  where curator_id = c.id and client_id = client;
  return c.name;
end;
$$;

revoke all on function public.link_curator_by_code(text) from public, anon, authenticated;
revoke all on function public.preview_curator_connection(text) from public, anon;
revoke all on function public.connect_curator_with_consent(text, uuid, date, boolean, boolean) from public, anon;
grant execute on function public.preview_curator_connection(text) to authenticated;
grant execute on function public.connect_curator_with_consent(text, uuid, date, boolean, boolean) to authenticated;

-- ======== 0015_coach_web_push.sql ========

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

-- ======== 0016_report_nutrition_goals.sql ========

-- Expose report-specific nutrition goals only with nutrition permission and an eligible report.
create or replace function public.curator_clients_snapshot(since date)
returns table (client_id uuid, name text, profile jsonb, days jsonb)
language sql security definer set search_path = '' stable as $$
  select l.client_id,
         coalesce(nullif(trim(p.data->>'name'), ''), 'Клиент') as name,
         coalesce(p.data, '{}'::jsonb) as profile,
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

-- ======== 0017_client_comment_replies.sql ========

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
