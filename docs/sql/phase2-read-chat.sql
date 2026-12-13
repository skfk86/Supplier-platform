-- مَوْرِد — المرحلة 2 (الدردشة): قراءة فقط، لا يغيّر أي شيء.
-- يقرأ دوال private.chat_* وإعداد مخزن chat-attachments وسياساته،
-- لأنها غير موجودة في ملف الهيكل، والمرحلة 2 تعتمد عليها.
-- شغّله في SQL Editor، ثم نزّل النتيجة CSV وأرسلها.
select 'function' as kind,
       n.nspname || '.' || p.proname as name,
       pg_get_functiondef(p.oid) as detail
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'private'
   and (p.proname like 'chat%' or p.proname = 'is_user_active')
union all
select 'bucket', b.id,
       concat_ws(' | ', 'public=' || b.public::text,
                 'size=' || coalesce(b.file_size_limit::text, 'none'),
                 'mime=' || coalesce(array_to_string(b.allowed_mime_types, ','), 'any'))
  from storage.buckets b
 where b.id = 'chat-attachments'
union all
select 'storage_policy', pol.policyname,
       concat_ws(' | ', pol.cmd, array_to_string(pol.roles, ','),
                 'using: ' || coalesce(pol.qual, '-'),
                 'check: ' || coalesce(pol.with_check, '-'))
  from pg_policies pol
 where pol.schemaname = 'storage'
   and pol.tablename = 'objects'
   and (coalesce(pol.qual, '') || coalesce(pol.with_check, '')) like '%chat%'
union all
select 'table_policy', pol.tablename || '.' || pol.policyname,
       concat_ws(' | ', pol.cmd, array_to_string(pol.roles, ','),
                 'using: ' || coalesce(pol.qual, '-'),
                 'check: ' || coalesce(pol.with_check, '-'))
  from pg_policies pol
 where pol.schemaname = 'public'
   and pol.tablename like 'chat%'
union all
select 'grant', r.routine_schema || '.' || r.routine_name,
       string_agg(distinct g.grantee, ',')
  from information_schema.routines r
  join information_schema.routine_privileges g
    on g.specific_name = r.specific_name
 where r.routine_schema in ('public', 'private')
   and r.routine_name like 'chat%'
   and g.privilege_type = 'EXECUTE'
 group by r.routine_schema, r.routine_name
order by 1, 2;
