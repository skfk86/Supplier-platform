-- =====================================================================
-- مَوْرِد — إصلاحات المرحلة 0 (مقترحة)
-- لا تشغّل هذا الملف قبل:
--   1) تشغيل docs/sql/phase0-verify.sql ومراجعة النتيجة.
--   2) أخذ نسخة احتياطية (Database ← Backups) أو التأكد من وجودها.
-- كل جزء مستقل، ويمكن تشغيله وحده. كله داخل transaction واحدة:
-- لو فشل أي سطر، لا يتغيّر شيء.
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- (أ) قفل الدوال الداخلية
-- هذه دوال SECURITY DEFINER (تتجاوز RLS) ولا تتحقق من هوية من يستدعيها.
-- التطبيق لا يستدعيها مباشرة؛ تستدعيها دوال أخرى أو مهام مجدولة (cron)
-- أو Edge Functions بمفتاح service_role. سحب الصلاحية من anon و authenticated
-- لا يغيّر سلوك التطبيق، ويمنع استدعاءها من خارج النظام.
-- أخطرها: account_deletion_execute (حذف أي حساب غير إداري).
-- ---------------------------------------------------------------------
revoke execute on function public._account_deletion_blockers(uuid) from public, anon, authenticated;
grant  execute on function public._account_deletion_blockers(uuid) to service_role;
revoke execute on function public._affiliate_release_due() from public, anon, authenticated;
grant  execute on function public._affiliate_release_due() to service_role;
revoke execute on function public._factory_enter() from public, anon, authenticated;
grant  execute on function public._factory_enter() to service_role;
revoke execute on function public._gps_validate_input(numeric, numeric, numeric) from public, anon, authenticated;
grant  execute on function public._gps_validate_input(numeric, numeric, numeric) to service_role;
revoke execute on function public._madad_sync_supplier_response_stage(uuid) from public, anon, authenticated;
grant  execute on function public._madad_sync_supplier_response_stage(uuid) to service_role;
revoke execute on function public._order_has_open_dispute(uuid) from public, anon, authenticated;
grant  execute on function public._order_has_open_dispute(uuid) to service_role;
revoke execute on function public._order_notif_emit(text, text, uuid, text, uuid, uuid, uuid, uuid, text, text[], text, text, text, text) from public, anon, authenticated;
grant  execute on function public._order_notif_emit(text, text, uuid, text, uuid, uuid, uuid, uuid, text, text[], text, text, text, text) to service_role;
revoke execute on function public._payout_separation_required() from public, anon, authenticated;
grant  execute on function public._payout_separation_required() to service_role;
revoke execute on function public._rfq_match_suppliers(uuid) from public, anon, authenticated;
grant  execute on function public._rfq_match_suppliers(uuid) to service_role;
revoke execute on function public._rfq_notify(uuid, uuid, text, text, text) from public, anon, authenticated;
grant  execute on function public._rfq_notify(uuid, uuid, text, text, text) to service_role;
revoke execute on function public._section_delivered_at(uuid) from public, anon, authenticated;
grant  execute on function public._section_delivered_at(uuid) to service_role;
revoke execute on function public._supplier_section_dues(uuid) from public, anon, authenticated;
grant  execute on function public._supplier_section_dues(uuid) to service_role;
revoke execute on function public._v2_auto_approve_settlement(uuid) from public, anon, authenticated;
grant  execute on function public._v2_auto_approve_settlement(uuid) to service_role;
revoke execute on function public._v2_calc_settlement(uuid) from public, anon, authenticated;
grant  execute on function public._v2_calc_settlement(uuid) to service_role;
revoke execute on function public._v2_close_section(uuid, text) from public, anon, authenticated;
grant  execute on function public._v2_close_section(uuid, text) to service_role;
revoke execute on function public.account_deletion_execute(uuid, uuid, text, text) from public, anon, authenticated;
grant  execute on function public.account_deletion_execute(uuid, uuid, text, text) to service_role;
revoke execute on function public.madad_chat_sync_conversations() from public, anon, authenticated;
grant  execute on function public.madad_chat_sync_conversations() to service_role;
revoke execute on function public.madad_expire_supplier_invoices() from public, anon, authenticated;
grant  execute on function public.madad_expire_supplier_invoices() to service_role;
revoke execute on function public.madad_expire_supplier_responses() from public, anon, authenticated;
grant  execute on function public.madad_expire_supplier_responses() to service_role;
revoke execute on function public.madad_v2_advance_sections() from public, anon, authenticated;
grant  execute on function public.madad_v2_advance_sections() to service_role;
revoke execute on function public.madad_v2_expire_prep_extension_requests() from public, anon, authenticated;
grant  execute on function public.madad_v2_expire_prep_extension_requests() to service_role;
revoke execute on function public.madad_v2_expire_rfq_offers() from public, anon, authenticated;
grant  execute on function public.madad_v2_expire_rfq_offers() to service_role;
revoke execute on function public.madad_v2_expire_unpaid_sections() from public, anon, authenticated;
grant  execute on function public.madad_v2_expire_unpaid_sections() to service_role;
revoke execute on function public.madad_v2_notify_payout_overdue() from public, anon, authenticated;
grant  execute on function public.madad_v2_notify_payout_overdue() to service_role;
revoke execute on function public.madad_v2_process_workflow_deadlines() from public, anon, authenticated;
grant  execute on function public.madad_v2_process_workflow_deadlines() to service_role;
revoke execute on function public._admin_audit(text, text, text, text, jsonb) from public, anon, authenticated;
grant  execute on function public._admin_audit(text, text, text, text, jsonb) to service_role;

-- ---------------------------------------------------------------------
-- (ب) سياسات madad_active_only: تحويلها إلى RESTRICTIVE
-- الهدف من اسمها: "الحساب الموقوف لا يعدّل". لو كانت PERMISSIVE فهي تُضاف
-- بـ OR لباقي السياسات، فيستطيع أي حساب نشط تعديل صفوف غيره.
-- هذا الجزء لا يفعل شيئًا لو كانت أصلًا RESTRICTIVE.
-- ---------------------------------------------------------------------
do $$
declare r record;
begin
  for r in
    select schemaname, tablename, policyname, cmd, roles, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and policyname like 'madad\_active\_only\_%'
      and permissive = 'PERMISSIVE'
  loop
    execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
    execute format('create policy %I on %I.%I as restrictive for %s to %s %s %s',
      r.policyname, r.schemaname, r.tablename, r.cmd,
      (select string_agg(quote_ident(x), ', ') from unnest(r.roles) x),
      case when r.qual is not null then 'using (' || r.qual || ')' else '' end,
      case when r.with_check is not null then 'with check (' || r.with_check || ')' else '' end);
    raise notice 'restrictive now: %.%', r.tablename, r.policyname;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- (ج) list_rfq_suppliers: استبعاد الحسابات غير النشطة (المحذوفة والموقوفة)
-- التغيير الوحيد: السطر "and p.status = 'active'".
-- بعده يمكن حذف الفلتر المؤقت من mawrid-clar.v1.js (حسابات التجربة تبقى
-- تحتاج علامة واضحة في الخادم، انظر docs/DB-AUDIT.md).
-- ---------------------------------------------------------------------
create or replace function public.list_rfq_suppliers(p_query text default null::text)
 returns table(supplier_id uuid, display_name text, business_type text, city text, matches boolean)
 language sql
 stable security definer
 set search_path to ''
as $function$
  select p.id,
         coalesce(b.business_name, nullif(trim(p.full_name),''), 'مورد'),
         b.business_type, b.city,
         (nullif(trim(coalesce(p_query,'')),'') is not null and exists (
            select 1 from public.products pr where pr.supplier_id = p.id and pr.is_active
              and (position(lower(trim(p_query)) in lower(pr.name)) > 0 or position(lower(pr.name) in lower(trim(p_query))) > 0)))
  from public.profiles p
  left join lateral (select * from public.businesses b2 where b2.owner_id = p.id order by b2.created_at limit 1) b on true
  where auth.uid() is not null and p.account_type = 'supplier' and p.id <> auth.uid()
    and p.status = 'active'
    and (b.id is null or private.madad_business_publicly_visible(b.id))
  order by 5 desc, 2
  limit 200;
$function$;

commit;
