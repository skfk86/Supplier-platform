-- MAWRID — المساعد الذكي يقرأ بيانات المستخدم نفسه (ai-gateway، مهمة assist)
-- شغّلو مرة واحدة في Supabase ← SQL Editor لمشروع Mawrid-trade، بعد ai-quota.sql.
-- آمن لو اتشغّل مرتين.
--
-- الأمان:
--   * الدوال الثلاث للقراءة فقط و SECURITY INVOKER: تشتغل بصلاحيات المستخدم نفسه، فسياسات RLS تنطبق.
--   * وفوق RLS، كل استعلام يفلتر صراحة بـ auth.uid()، عشان حتى الأدمن (اللي RLS بتوريه كل شي) يشوف بياناته هو بس.
--   * ما في أرقام هواتف ولا أسماء مشترين ولا عناوين في أي نتيجة.
--   * التشغيل للمستخدمين المسجّلين فقط.

-- 1) الحد اليومي: نوع جديد "data" لأسئلة البيانات
alter table public.ai_usage drop constraint if exists ai_usage_kind_check;
alter table public.ai_usage add constraint ai_usage_kind_check check (kind in ('chat', 'describe', 'data'));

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
  if p_kind is null or p_kind not in ('chat', 'describe', 'data') then
    raise exception 'bad_kind' using errcode = '22023';
  end if;

  insert into public.ai_usage (user_id, day, kind, count)
  values (v_uid, v_day, p_kind, 1)
  on conflict (user_id, day, kind)
  do update set count = public.ai_usage.count + 1
  returning count into v_n;

  delete from public.ai_usage where user_id = v_uid and day < v_day - 30;
  return v_n;
end;
$$;

revoke all on function public.ai_take_quota(text) from public, anon;
grant execute on function public.ai_take_quota(text) to authenticated;

-- 2) ملخص مبيعات المورد: الأرقام، أكثر المنتجات بيعًا، ومعلومات للتسعير
create or replace function public.ai_ctx_supplier_sales(p_days integer default 30)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_uid  uuid := auth.uid();
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 365);
  v_from timestamptz := now() - make_interval(days => v_days);
  v_prev timestamptz := now() - make_interval(days => v_days * 2);
  v_out  jsonb;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  with sec as (
    select os.status, os.subtotal, os.created_at
    from public.order_suppliers os
    where os.supplier_id = v_uid and os.created_at >= v_prev
  ),
  cur as (select * from sec where created_at >= v_from),
  prev as (select * from sec where created_at < v_from),
  items as (
    select oi.product_id, oi.product_name, oi.quantity, oi.unit_price, oi.subtotal, oi.created_at
    from public.order_items oi
    join public.order_suppliers os on os.id = oi.order_supplier_id
    where oi.supplier_id = v_uid
      and os.supplier_id = v_uid
      and oi.created_at >= v_from
      and os.status not in ('cancelled', 'rejected')
  ),
  top as (
    select i.product_id,
           max(i.product_name) as name,
           sum(i.quantity)::numeric as units,
           sum(coalesce(nullif(i.subtotal, 0), i.unit_price * i.quantity)) as revenue,
           round(avg(i.unit_price), 2) as avg_price,
           (array_agg(i.unit_price order by i.created_at desc))[1] as last_price,
           count(*) as lines
    from items i
    group by i.product_id
    order by revenue desc nulls last
    limit 5
  ),
  top_full as (
    select t.*,
           p.price as my_price, p.unit, p.quantity as stock, p.min_order_qty, p.is_active, p.category_id,
           (select jsonb_agg(jsonb_build_object('from_qty', pt.min_quantity, 'price', pt.unit_price) order by pt.min_quantity)
              from public.product_price_tiers pt where pt.product_id = p.id) as my_tiers,
           (select jsonb_build_object(
                     'count', count(*),
                     'min', min(o.price),
                     'median', percentile_cont(0.5) within group (order by o.price),
                     'max', max(o.price))
              from public.products o
              where p.category_id is not null
                and o.category_id = p.category_id
                and coalesce(o.unit, '') = coalesce(p.unit, '')
                and o.supplier_id <> v_uid
                and o.is_active is true
                and coalesce(o.hidden_by_suspension, false) is false) as market_same_category_unit
    from top t
    left join public.products p on p.id = t.product_id and p.supplier_id = v_uid
  ),
  idle as (
    select p.name, p.price, p.unit, p.quantity as stock
    from public.products p
    where p.supplier_id = v_uid and p.is_active is true
      and not exists (select 1 from items i where i.product_id = p.id)
    order by p.created_at desc
    limit 5
  ),
  low as (
    select p.name, p.quantity as stock, p.min_order_qty, p.unit
    from public.products p
    where p.supplier_id = v_uid and p.is_active is true and p.quantity <= greatest(p.min_order_qty, 1)
    limit 5
  )
  select jsonb_build_object(
    'period_days', v_days,
    'currency', 'SDG',
    'orders', (select jsonb_build_object(
                 'total', count(*),
                 'completed', count(*) filter (where status = 'completed'),
                 'in_progress', count(*) filter (where status in ('new', 'confirmed', 'preparing')),
                 'cancelled_or_rejected', count(*) filter (where status in ('cancelled', 'rejected')),
                 'completed_value', coalesce(sum(subtotal) filter (where status = 'completed'), 0),
                 'in_progress_value', coalesce(sum(subtotal) filter (where status in ('new', 'confirmed', 'preparing')), 0))
               from cur),
    'previous_period', (select jsonb_build_object(
                 'total', count(*),
                 'completed_value', coalesce(sum(subtotal) filter (where status = 'completed'), 0))
               from prev),
    'top_products', coalesce((select jsonb_agg(to_jsonb(tf) - 'product_id' - 'category_id' order by tf.revenue desc nulls last) from top_full tf), '[]'::jsonb),
    'products_without_sales', coalesce((select jsonb_agg(to_jsonb(x)) from idle x), '[]'::jsonb),
    'low_stock', coalesce((select jsonb_agg(to_jsonb(x)) from low x), '[]'::jsonb),
    'active_products', (select count(*) from public.products p where p.supplier_id = v_uid and p.is_active is true)
  ) into v_out;

  return v_out;
end;
$$;

-- 3) طلباتي وشنو الفاضل عليّ (كمشتري وكمورد)
create or replace function public.ai_ctx_my_orders(p_limit integer default 8)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_lim integer := least(greatest(coalesce(p_limit, 8), 1), 20);
  v_out jsonb;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  with bo as (
    select o.id, o.status, o.workflow_status, o.total, o.delivery_cost, o.created_at
    from public.orders o
    where o.buyer_id = v_uid
    order by o.created_at desc
    limit v_lim
  ),
  bo_full as (
    select upper(left(bo.id::text, 8)) as ref, bo.status, bo.workflow_status, bo.total, bo.delivery_cost,
           to_char(bo.created_at at time zone 'Africa/Khartoum', 'YYYY-MM-DD') as date,
           (select jsonb_agg(jsonb_build_object(
                     'supplier', coalesce((select b.business_name from public.businesses b where b.owner_id = os.supplier_id order by b.created_at limit 1), 'مورد'),
                     'status', os.status,
                     'workflow_status', os.workflow_status,
                     'subtotal', os.subtotal,
                     'items', (select jsonb_agg(oi.product_name || ' × ' || oi.quantity) from public.order_items oi where oi.order_supplier_id = os.id))
                   order by os.created_at)
              from public.order_suppliers os where os.order_id = bo.id) as sections
    from bo
  ),
  so as (
    select os.id, os.order_id, os.status, os.workflow_status, os.subtotal, os.created_at
    from public.order_suppliers os
    where os.supplier_id = v_uid
    order by os.created_at desc
    limit v_lim
  ),
  so_full as (
    select upper(left(so.order_id::text, 8)) as ref, so.status, so.workflow_status, so.subtotal,
           to_char(so.created_at at time zone 'Africa/Khartoum', 'YYYY-MM-DD') as date,
           (select jsonb_agg(oi.product_name || ' × ' || oi.quantity)
              from public.order_items oi where oi.order_supplier_id = so.id and oi.supplier_id = v_uid) as items
    from so
  ),
  my_rfq as (
    select r.rfq_no, r.product_name, r.quantity, r.status,
           (select count(*) from public.rfq_offers f where f.rfq_id = r.id and f.status = 'submitted') as offers_waiting
    from public.rfq_requests r
    where r.requester_id = v_uid
      and r.status in ('draft', 'open', 'published', 'receiving_quotes')
    order by r.created_at desc
    limit 5
  ),
  rfq_inv as (
    select r.rfq_no, r.product_name, r.quantity
    from public.rfq_recipients rr
    join public.rfq_requests r on r.id = rr.rfq_id
    where rr.supplier_id = v_uid
      and r.status in ('open', 'published', 'receiving_quotes')
      and not exists (select 1 from public.rfq_offers f where f.rfq_id = r.id and f.supplier_id = v_uid)
    order by r.created_at desc
    limit 5
  )
  select jsonb_build_object(
    'as_buyer', jsonb_build_object(
      'recent_orders', coalesce((select jsonb_agg(to_jsonb(x) order by x.date desc) from bo_full x), '[]'::jsonb),
      'pending', jsonb_build_object(
        'awaiting_payment', (select count(*) from public.orders o where o.buyer_id = v_uid and o.workflow_status = 'awaiting_payment'),
        'confirm_delivery', (select count(*) from public.order_suppliers os join public.orders o on o.id = os.order_id
                              where o.buyer_id = v_uid and os.workflow_status in ('delivery_reported', 'delivered_pending_objection')),
        'disputed', (select count(*) from public.order_suppliers os join public.orders o on o.id = os.order_id
                      where o.buyer_id = v_uid and os.workflow_status = 'disputed'),
        'quote_requests_with_offers', coalesce((select jsonb_agg(to_jsonb(x)) from my_rfq x where x.offers_waiting > 0), '[]'::jsonb),
        'open_quote_requests', (select count(*) from my_rfq))),
    'as_supplier', jsonb_build_object(
      'recent_sections', coalesce((select jsonb_agg(to_jsonb(x) order by x.date desc) from so_full x), '[]'::jsonb),
      'pending', jsonb_build_object(
        'respond', (select count(*) from public.order_suppliers os where os.supplier_id = v_uid
                     and (os.workflow_status = 'awaiting_response' or (os.workflow_status is null and os.status = 'new'))),
        'issue_invoice', (select count(*) from public.order_suppliers os where os.supplier_id = v_uid and os.workflow_status = 'awaiting_invoice'),
        'prepare', (select count(*) from public.order_suppliers os where os.supplier_id = v_uid
                     and (os.workflow_status in ('invoice_issued', 'preparing', 'delayed') or (os.workflow_status is null and os.status in ('confirmed', 'preparing')))),
        'disputed', (select count(*) from public.order_suppliers os where os.supplier_id = v_uid and os.workflow_status = 'disputed'),
        'quote_requests_to_answer', coalesce((select jsonb_agg(to_jsonb(x)) from rfq_inv x), '[]'::jsonb)))
  ) into v_out;

  return v_out;
end;
$$;

-- 4) مقارنة عروض منتج من الكتالوج العام، والعروض اللي وصلت المستخدم في طلبات التسعير
create or replace function public.ai_ctx_offers(p_query text, p_qty integer default null)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_q   text := left(trim(coalesce(p_query, '')), 60);
  v_pat text;
  v_out jsonb;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if length(v_q) < 2 then
    return jsonb_build_object('query', v_q, 'catalog', '[]'::jsonb, 'my_quote_offers', '[]'::jsonb);
  end if;
  v_pat := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  with cat as (
    select p.id, p.name, p.unit, p.price, p.min_order_qty, p.quantity as stock, p.supplier_id,
           (select pt.unit_price from public.product_price_tiers pt
             where pt.product_id = p.id and p_qty is not null and pt.min_quantity <= p_qty
             order by pt.min_quantity desc limit 1) as tier_price
    from public.products p
    where p.is_active is true
      and coalesce(p.hidden_by_suspension, false) is false
      and p.supplier_id <> v_uid
      and (p.name ilike v_pat or coalesce(p.brand, '') ilike v_pat)
    limit 40
  ),
  cat_full as (
    select c.name, c.unit, c.price as list_price,
           coalesce(c.tier_price, c.price) as price_for_qty,
           case when p_qty is null then null else coalesce(c.tier_price, c.price) * p_qty end as total_for_qty,
           c.min_order_qty, c.stock,
           (p_qty is null or p_qty >= c.min_order_qty) as meets_min_order,
           (p_qty is null or c.stock >= p_qty) as enough_stock,
           b.business_name as supplier, b.city, coalesce(b.is_verified, false) as verified,
           (select jsonb_agg(jsonb_build_object('from_qty', pt.min_quantity, 'price', pt.unit_price) order by pt.min_quantity)
              from public.product_price_tiers pt where pt.product_id = c.id) as tiers
    from cat c
    left join lateral (
      select bb.business_name, bb.city, bb.is_verified from public.businesses bb
      where bb.owner_id = c.supplier_id order by bb.created_at limit 1
    ) b on true
    order by coalesce(c.tier_price, c.price) asc
    limit 8
  ),
  qo as (
    select r.rfq_no, r.product_name, r.quantity as requested_qty, f.unit_price, f.total_price, f.currency,
           f.delivery_cost, f.delivery_days, f.moq, f.status, f.valid_until,
           coalesce((select bb.business_name from public.businesses bb where bb.owner_id = f.supplier_id order by bb.created_at limit 1), 'مورد') as supplier
    from public.rfq_offers f
    join public.rfq_requests r on r.id = f.rfq_id
    where r.requester_id = v_uid
      and r.product_name ilike v_pat
    order by f.created_at desc
    limit 6
  )
  select jsonb_build_object(
    'query', v_q,
    'quantity', p_qty,
    'currency', 'SDG',
    'catalog', coalesce((select jsonb_agg(to_jsonb(x)) from cat_full x), '[]'::jsonb),
    'my_quote_offers', coalesce((select jsonb_agg(to_jsonb(x)) from qo x), '[]'::jsonb)
  ) into v_out;

  return v_out;
end;
$$;

revoke all on function public.ai_ctx_supplier_sales(integer) from public, anon;
revoke all on function public.ai_ctx_my_orders(integer) from public, anon;
revoke all on function public.ai_ctx_offers(text, integer) from public, anon;
grant execute on function public.ai_ctx_supplier_sales(integer) to authenticated;
grant execute on function public.ai_ctx_my_orders(integer) to authenticated;
grant execute on function public.ai_ctx_offers(text, integer) to authenticated;

-- الفحص: لازم الكل يطلع true
select
  (select pg_get_constraintdef(oid) like '%data%' from pg_constraint where conname = 'ai_usage_kind_check') as quota_data_ok,
  not (select prosecdef from pg_proc where oid = 'public.ai_ctx_supplier_sales(integer)'::regprocedure) as sales_invoker,
  not (select prosecdef from pg_proc where oid = 'public.ai_ctx_my_orders(integer)'::regprocedure)      as orders_invoker,
  not (select prosecdef from pg_proc where oid = 'public.ai_ctx_offers(text,integer)'::regprocedure)    as offers_invoker,
  has_function_privilege('authenticated', 'public.ai_ctx_my_orders(integer)', 'execute')                as signed_in_ok,
  not has_function_privilege('anon', 'public.ai_ctx_my_orders(integer)', 'execute')                     as anon_blocked;
