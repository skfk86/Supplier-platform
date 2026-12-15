-- MAWRID — حد الاستخدام اليومي للمساعد الذكي (ai-gateway)
-- شغّلو مرة واحدة في Supabase ← SQL Editor لمشروع Mawrid-trade.
-- آمن لو اتشغّل مرتين.

create table if not exists public.ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day     date not null,
  kind    text not null check (kind in ('chat', 'describe')),
  count   integer not null default 0,
  primary key (user_id, day, kind)
);

alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

create or replace function public.ai_take_quota(p_kind text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_day date := (now() at time zone 'Africa/Khartoum')::date;
  v_n   integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('chat', 'describe') then
    raise exception 'bad_kind' using errcode = '22023';
  end if;

  insert into public.ai_usage (user_id, day, kind, count)
  values (v_uid, v_day, p_kind, 1)
  on conflict (user_id, day, kind)
  do update set count = public.ai_usage.count + 1
  returning count into v_n;

  -- تنظيف خفيف: نشيل سجلات أقدم من 30 يوم لنفس المستخدم
  delete from public.ai_usage where user_id = v_uid and day < v_day - 30;

  return v_n;
end;
$$;

revoke all on function public.ai_take_quota(text) from public, anon;
grant execute on function public.ai_take_quota(text) to authenticated;

-- الفحص: لازم الثلاثة يطلعوا true
select
  to_regclass('public.ai_usage') is not null                                    as table_ok,
  has_function_privilege('authenticated', 'public.ai_take_quota(text)', 'execute') as fn_ok,
  not has_function_privilege('anon', 'public.ai_take_quota(text)', 'execute')      as anon_blocked;
