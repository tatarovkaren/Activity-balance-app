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
