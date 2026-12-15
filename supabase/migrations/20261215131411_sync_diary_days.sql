-- The exact previous JSONB is the comparison token. Keep existing RLS and triggers.
create or replace function public.sync_diary_days(p_owner uuid, p_rows jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  r record;
  saved jsonb;
  result jsonb := '{}'::jsonb;
begin
  if auth.uid() is null or auth.uid() is distinct from p_owner then
    raise exception 'wrong_diary_owner';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 100 then
    raise exception 'invalid_diary_batch';
  end if;
  for r in select * from jsonb_to_recordset(p_rows) as x(date date, prior jsonb, next jsonb) order by date loop
    if r.date is null or result ? to_char(r.date,'YYYY-MM-DD') or
        (r.next is not null and jsonb_typeof(r.next) <> 'object') then
      raise exception 'invalid_diary_change';
    end if;
    select d.data into saved from public.day_entries d
      where d.user_id = p_owner and d.date = r.date for update;
    if saved is distinct from r.prior then raise exception 'diary_changed'; end if;
    if saved is distinct from r.next then
      if r.next is null then
        delete from public.day_entries where user_id = p_owner and date = r.date;
        if not found then raise exception 'diary_delete_refused'; end if;
        saved := null;
      elsif saved is null then
        insert into public.day_entries(user_id,date,data) values(p_owner,r.date,r.next)
          returning data into saved;
      else
        update public.day_entries set data = r.next, updated_at = now()
          where user_id = p_owner and date = r.date returning data into saved;
      end if;
      if saved is distinct from r.next then raise exception 'diary_write_refused'; end if;
    end if;
    result := result || jsonb_build_object(to_char(r.date,'YYYY-MM-DD'),saved);
  end loop;
  return result;
end $$;
revoke all on function public.sync_diary_days(uuid,jsonb) from public, anon;
grant execute on function public.sync_diary_days(uuid,jsonb) to authenticated;
