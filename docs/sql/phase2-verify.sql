-- =====================================================================
-- مَوْرِد — فحص المرحلة 2 (الدردشة). قراءة فقط، لا يغيّر شيئًا.
-- النتيجة سطر واحد. المطلوب: كل القيم true، و open_inquiries رقم (صفر عادي).
-- =====================================================================
select concat_ws(' | ',
  'kind_col='      || exists(select 1 from information_schema.columns where table_schema='public' and table_name='chat_conversations' and column_name='kind'),
  'shape='         || exists(select 1 from pg_constraint where conname='chat_conversations_kind_shape'),
  'pair_index='    || exists(select 1 from pg_indexes where schemaname='public' and indexname='chat_conversations_inquiry_pair_key'),
  'caption='       || exists(select 1 from pg_constraint where conname='chat_messages_body_shape' and pg_get_constraintdef(oid) like '%attachment%IS NULL%OR%'),
  'start_fn='      || has_function_privilege('authenticated','public.chat_start_inquiry(uuid)','execute'),
  'begin_fn='      || has_function_privilege('authenticated','public.chat_attachment_begin(uuid,text,bigint,text)','execute'),
  'send_att_fn='   || has_function_privilege('authenticated','public.chat_send_attachment_message(uuid,text,uuid[],text,text)','execute'),
  'bucket='        || exists(select 1 from storage.buckets where id='chat-attachments' and public=false and file_size_limit=5242880),
  'policies='      || ((select count(*) from pg_policies where schemaname='storage' and tablename='objects' and policyname in ('mawrid_chat_att_insert','mawrid_chat_att_select'))=2),
  'anon_blocked='  || not has_function_privilege('anon','public.chat_start_inquiry(uuid)','execute'),
  'open_inquiries='|| (select count(*) from public.chat_conversations where kind='inquiry')
) as phase2_result;
