-- =====================================================================
-- مَوْرِد — المرحلة 2: الدردشة قبل الطلب، والمرفقات
-- transaction واحدة، آمن للتشغيل أكثر من مرة.
-- التوثيق: docs/PHASE2-CHAT.md
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1) محادثات الاستفسار (بدون طلب)
-- ---------------------------------------------------------------------
alter table public.chat_conversations
  add column if not exists kind text not null default 'order';
alter table public.chat_conversations
  alter column order_id drop not null,
  alter column order_supplier_id drop not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'chat_conversations_kind_shape') then
    alter table public.chat_conversations add constraint chat_conversations_kind_shape check (
      (kind = 'order'   and order_id is not null and order_supplier_id is not null) or
      (kind = 'inquiry' and order_id is null     and order_supplier_id is null));
  end if;
end $$;

create unique index if not exists chat_conversations_inquiry_pair_key
  on public.chat_conversations (buyer_id, supplier_id) where kind = 'inquiry';

-- المحادثة مفتوحة: نفس شرط محادثة الطلب كما هو، وأضيف شرط الاستفسار.
create or replace function private.chat_conversation_is_open(p_conversation_id uuid)
 returns boolean language sql stable security definer set search_path to ''
as $function$
 select exists(
  select 1 from public.chat_conversations c
  join public.order_suppliers os on os.id=c.order_supplier_id and os.order_id=c.order_id and os.supplier_id=c.supplier_id
  join public.orders o on o.id=c.order_id
  where c.id=p_conversation_id and c.status='open'
   and os.workflow_version=2 and o.workflow_version=2
   and o.workflow_status is distinct from 'cancelled'
   and os.workflow_status in ('awaiting_response','awaiting_invoice','invoice_issued','preparing','delayed','delivery_reported','delivered_pending_objection','disputed')
 ) or exists(
  select 1 from public.chat_conversations c
  join public.profiles b on b.id=c.buyer_id
  join public.profiles s on s.id=c.supplier_id
  where c.id=p_conversation_id and c.kind='inquiry' and c.status='open'
   and b.status='active' and s.status='active' and s.account_type='supplier'
 );
$function$;

-- يبدأ المشتري محادثة مع مورد (أو يرجع المحادثة الموجودة).
create or replace function public.chat_start_inquiry(p_supplier_id uuid)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare v_uid uuid := private.chat_actor_id(); v_id uuid;
begin
  if (select p.account_type from public.profiles p where p.id = v_uid) <> 'buyer' then
    raise exception 'buyer_required' using errcode = '42501';
  end if;
  if p_supplier_id is null or p_supplier_id = v_uid then
    raise exception 'invalid_supplier' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles p
                  where p.id = p_supplier_id and p.account_type = 'supplier' and p.status = 'active')
     or not exists (select 1 from public.businesses b where b.owner_id = p_supplier_id) then
    raise exception 'supplier_not_available' using errcode = 'P0002';
  end if;

  select c.id into v_id from public.chat_conversations c
   where c.kind = 'inquiry' and c.buyer_id = v_uid and c.supplier_id = p_supplier_id;

  if v_id is null then
    if (select count(*) from public.chat_conversations c
         where c.kind = 'inquiry' and c.buyer_id = v_uid
           and c.created_at > clock_timestamp() - interval '1 day') >= 20 then
      raise exception 'inquiry_rate_limit' using errcode = '54000';
    end if;
    insert into public.chat_conversations (kind, buyer_id, supplier_id)
    values ('inquiry', v_uid, p_supplier_id)
    on conflict (buyer_id, supplier_id) where kind = 'inquiry' do nothing
    returning id into v_id;
    if v_id is null then
      select c.id into v_id from public.chat_conversations c
       where c.kind = 'inquiry' and c.buyer_id = v_uid and c.supplier_id = p_supplier_id;
    end if;
  end if;

  return public.chat_get_conversation(v_id);
end $function$;

-- ---------------------------------------------------------------------
-- 2) المرفقات
-- ---------------------------------------------------------------------
alter table public.chat_attachments add column if not exists file_name text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'chat_attachments_file_name_len') then
    alter table public.chat_attachments add constraint chat_attachments_file_name_len
      check (file_name is null or length(file_name) between 1 and 120);
  end if;
end $$;

-- رسالة المرفق يمكن أن تحمل تعليقًا نصيًا.
alter table public.chat_messages drop constraint if exists chat_messages_body_shape;
alter table public.chat_messages add constraint chat_messages_body_shape check (
  (message_type = 'text' and body is not null and length(btrim(body)) between 1 and 5000) or
  (message_type = 'attachment' and (body is null or length(btrim(body)) between 1 and 5000)));

create index if not exists chat_attachments_message_idx on public.chat_attachments (message_id);

-- شكل الرسالة الموحّد، مع مرفقاتها.
-- url يحمل مسار الملف في المخزن، والتطبيق يحوّله لرابط مؤقت موقّع.
create or replace function private.chat_message_json(p_message_id uuid)
 returns jsonb language sql stable security definer set search_path to ''
as $function$
 select jsonb_build_object('id',m.id,'conversation_id',m.conversation_id,'seq',m.seq,'sender_id',m.sender_id,
   'client_id',m.client_id,'message_type',m.message_type,'body',m.body,'created_at',m.created_at,
   'attachments',coalesce((select jsonb_agg(jsonb_build_object(
       'id',a.id,'name',coalesce(a.file_name,'ملف'),'mime_type',a.mime_type,'size_bytes',a.size_bytes,
       'url','mw-storage:chat-attachments/'||a.object_path) order by a.created_at, a.id)
     from public.chat_attachments a where a.message_id=m.id and a.upload_status='attached'),'[]'::jsonb))
 from public.chat_messages m where m.id=p_message_id;
$function$;

create or replace function public.chat_get_messages(p_conversation_id uuid, p_before_seq bigint DEFAULT NULL::bigint, p_limit integer DEFAULT 50)
 returns jsonb language plpgsql stable security definer set search_path to ''
as $function$
declare v_uid uuid:=private.chat_assert_participant(p_conversation_id); v_limit integer:=greatest(1,least(coalesce(p_limit,50),100)); v_result jsonb;
begin
 select coalesce(jsonb_agg(private.chat_message_json(q.id) order by q.seq asc),'[]'::jsonb) into v_result from(
  select m.id, m.seq from public.chat_messages m
  where m.conversation_id=p_conversation_id and (p_before_seq is null or m.seq<p_before_seq)
  order by m.seq desc limit v_limit
 ) q;
 return v_result;
end $function$;

create or replace function public.chat_get_messages_after(p_conversation_id uuid, p_after_seq bigint DEFAULT 0, p_limit integer DEFAULT 100)
 returns jsonb language plpgsql stable security definer set search_path to ''
as $function$
declare v_uid uuid:=private.chat_assert_participant(p_conversation_id); v_limit integer:=greatest(1,least(coalesce(p_limit,100),200)); v_result jsonb;
begin
 select coalesce(jsonb_agg(private.chat_message_json(q.id) order by q.seq asc),'[]'::jsonb) into v_result from(
  select m.id, m.seq from public.chat_messages m
  where m.conversation_id=p_conversation_id and m.seq>greatest(coalesce(p_after_seq,0),0)
  order by m.seq asc limit v_limit
 ) q;
 return v_result;
end $function$;

-- يحجز مكان الملف قبل رفعه. يرجع المسار الذي يُرفع إليه.
create or replace function public.chat_attachment_begin(p_conversation_id uuid, p_mime text, p_size bigint, p_name text DEFAULT NULL)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare v_uid uuid:=private.chat_assert_participant(p_conversation_id); v_ext text; v_path text; v_id uuid; v_name text;
begin
 if not private.chat_conversation_is_open(p_conversation_id) then raise exception 'conversation_read_only' using errcode='42501'; end if;
 v_ext := case p_mime when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/webp' then 'webp' when 'application/pdf' then 'pdf' end;
 if v_ext is null then raise exception 'invalid_mime' using errcode='22023'; end if;
 if p_size is null or p_size<1 or p_size>5242880 then raise exception 'invalid_size' using errcode='22023'; end if;
 if (select count(*) from public.chat_attachments a where a.uploader_id=v_uid and a.created_at>clock_timestamp()-interval '1 hour')>=60 then
  raise exception 'attachment_rate_limit' using errcode='54000';
 end if;
 v_name := nullif(left(btrim(regexp_replace(coalesce(p_name,''),'[[:cntrl:]/\\]','','g')),120),'');
 v_path := p_conversation_id::text||'/'||v_uid::text||'/'||gen_random_uuid()::text||'.'||v_ext;
 insert into public.chat_attachments(conversation_id,uploader_id,object_path,mime_type,size_bytes,file_name)
 values(p_conversation_id,v_uid,v_path,p_mime,p_size,v_name) returning id into v_id;
 return jsonb_build_object('id',v_id,'bucket','chat-attachments','object_path',v_path);
end $function$;

-- يرسل رسالة بالملفات المرفوعة (حتى 5)، مع تعليق اختياري.
create or replace function public.chat_send_attachment_message(p_conversation_id uuid, p_client_id text, p_attachment_ids uuid[], p_body text, p_payload_hash text)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare v_uid uuid:=private.chat_actor_id(); v_c public.chat_conversations%rowtype; v_existing public.chat_messages%rowtype;
 v_seq bigint; v_body text:=nullif(btrim(coalesce(p_body,'')),''); v_n int; v_ok int;
begin
 if p_client_id is null or length(p_client_id)<1 or length(p_client_id)>128 then raise exception 'invalid_client_id' using errcode='22023'; end if;
 if p_payload_hash is null or length(p_payload_hash)<1 or length(p_payload_hash)>128 then raise exception 'invalid_payload_hash' using errcode='22023'; end if;
 if v_body is not null and length(v_body)>5000 then raise exception 'invalid_message_body' using errcode='22023'; end if;
 v_n := coalesce(cardinality(p_attachment_ids),0);
 if v_n<1 or v_n>5 or (select count(distinct x) from unnest(p_attachment_ids) x)<>v_n then
  raise exception 'invalid_attachments' using errcode='22023';
 end if;
 select * into v_c from public.chat_conversations c where c.id=p_conversation_id and v_uid in(c.buyer_id,c.supplier_id) for update;
 if not found then raise exception 'conversation_not_found' using errcode='42501'; end if;
 select * into v_existing from public.chat_messages m where m.conversation_id=p_conversation_id and m.sender_id=v_uid and m.client_id=p_client_id;
 if found then
  if v_existing.payload_hash<>p_payload_hash then raise exception 'idempotency_payload_conflict' using errcode='22000'; end if;
  return jsonb_build_object('ok',true,'duplicate',true,'message',private.chat_message_json(v_existing.id));
 end if;
 if not private.chat_conversation_is_open(p_conversation_id) then raise exception 'conversation_read_only' using errcode='42501'; end if;
 if (select count(*) from public.chat_messages m where m.conversation_id=p_conversation_id and m.sender_id=v_uid and m.created_at>clock_timestamp()-interval '1 minute')>=30 then
  raise exception 'message_rate_limit' using errcode='54000';
 end if;
 select count(*) into v_ok from public.chat_attachments a
  where a.id = any(p_attachment_ids) and a.conversation_id=p_conversation_id and a.uploader_id=v_uid
    and a.message_id is null and a.upload_status in ('pending','uploaded')
    and exists(select 1 from storage.objects o where o.bucket_id='chat-attachments' and o.name=a.object_path);
 if v_ok<>v_n then raise exception 'attachment_not_ready' using errcode='22023'; end if;
 v_seq:=v_c.next_seq;
 insert into public.chat_messages(conversation_id,seq,sender_id,client_id,message_type,body,payload_hash)
 values(p_conversation_id,v_seq,v_uid,p_client_id,'attachment',v_body,p_payload_hash) returning * into v_existing;
 update public.chat_attachments set message_id=v_existing.id, upload_status='attached', attached_at=clock_timestamp()
  where id = any(p_attachment_ids);
 update public.chat_conversations set next_seq=v_seq+1,last_activity_at=clock_timestamp(),updated_at=clock_timestamp() where id=p_conversation_id;
 return jsonb_build_object('ok',true,'duplicate',false,'message',private.chat_message_json(v_existing.id));
end $function$;

-- ---------------------------------------------------------------------
-- 3) مخزن الملفات chat-attachments (خاص، 5MB، صور وPDF)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-attachments', 'chat-attachments', false, 5242880,
        array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- الرفع مسموح فقط لمكان محجوز بدالة chat_attachment_begin لنفس المستخدم.
create or replace function public.chat_storage_can_upload(p_name text)
 returns boolean language sql stable security definer set search_path to ''
as $function$
 select exists(select 1 from public.chat_attachments a
  where a.bucket_id='chat-attachments' and a.object_path=p_name and a.uploader_id=auth.uid()
    and a.upload_status='pending' and a.message_id is null);
$function$;

-- القراءة لطرفي المحادثة فقط، بعد الإرسال (أو لصاحب الملف قبل الإرسال).
create or replace function public.chat_storage_can_read(p_name text)
 returns boolean language sql stable security definer set search_path to ''
as $function$
 select exists(select 1 from public.chat_attachments a
  join public.chat_conversations c on c.id=a.conversation_id
  where a.bucket_id='chat-attachments' and a.object_path=p_name
    and auth.uid() in (c.buyer_id, c.supplier_id)
    and (a.upload_status='attached' or a.uploader_id=auth.uid()));
$function$;

drop policy if exists mawrid_chat_att_insert on storage.objects;
create policy mawrid_chat_att_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-attachments' and public.chat_storage_can_upload(name));
drop policy if exists mawrid_chat_att_select on storage.objects;
create policy mawrid_chat_att_select on storage.objects for select to authenticated
  using (bucket_id = 'chat-attachments' and public.chat_storage_can_read(name));

-- ---------------------------------------------------------------------
-- 4) قائمة المحادثات والمحادثة: نوع المحادثة، وإخفاء عنوان وهاتف المشتري في الاستفسار
-- ---------------------------------------------------------------------
create or replace function public.chat_get_conversation(p_conversation_id uuid)
 returns jsonb language plpgsql stable security definer set search_path to ''
as $function$
declare v_uid uuid:=private.chat_assert_participant(p_conversation_id); v_result jsonb;
begin
 select jsonb_build_object('conversation_id',c.id,'kind',c.kind,'order_id',c.order_id,'order_supplier_id',c.order_supplier_id,
  'buyer_id',c.buyer_id,'supplier_id',c.supplier_id,'status',c.status,
  'is_open',private.chat_conversation_is_open(c.id),'last_activity_at',c.last_activity_at,'next_seq',c.next_seq,
  'last_read_seq',coalesce((select s.last_read_seq from public.chat_participant_state s where s.conversation_id=c.id and s.user_id=v_uid),0))
 into v_result from public.chat_conversations c where c.id=p_conversation_id;
 return v_result;
end $function$;

create or replace function public.chat_list_conversations()
 returns jsonb language plpgsql stable security definer set search_path to ''
as $function$
DECLARE
  v_uid uuid := private.chat_actor_id();
  v_result jsonb;
BEGIN
  SELECT coalesce(jsonb_agg(x.item ORDER BY x.activity DESC), '[]'::jsonb)
    INTO v_result
  FROM (
    SELECT
      c.last_activity_at AS activity,
      jsonb_build_object(
        'conversation_id', c.id,
        'kind', c.kind,
        'order_id', c.order_id,
        'order_supplier_id', c.order_supplier_id,
        'buyer_id', c.buyer_id,
        'supplier_id', c.supplier_id,
        'status', c.status,
        'is_open', private.chat_conversation_is_open(c.id),
        'last_activity_at', c.last_activity_at,
        'next_seq', c.next_seq,
        'counterpart_name', coalesce(
          nullif(btrim(cp.full_name), ''),
          nullif(btrim(cu.raw_user_meta_data ->> 'full_name'), ''),
          nullif(btrim(cu.raw_user_meta_data ->> 'name'), ''),
          CASE WHEN c.kind = 'order' THEN nullif(btrim(buyer_addr.label), '') END,
          'مستخدم'
        ),
        'counterpart_business_name', CASE
          WHEN v_uid = c.buyer_id THEN supplier_biz.business_name
          WHEN c.kind = 'order' THEN buyer_addr.label
          ELSE NULL
        END,
        'counterpart_avatar_url', CASE
          WHEN v_uid = c.buyer_id THEN supplier_biz.logo_url
          ELSE NULL
        END,
        'counterpart_phone', CASE
          WHEN v_uid = c.buyer_id THEN supplier_biz.phone
          WHEN c.kind = 'order' THEN buyer_addr.phone
          ELSE NULL
        END,
        'counterpart_state', CASE WHEN v_uid = c.supplier_id AND c.kind = 'order' THEN buyer_addr.state ELSE NULL END,
        'counterpart_city', CASE WHEN v_uid = c.supplier_id AND c.kind = 'order' THEN buyer_addr.city ELSE NULL END,
        'counterpart_address_details', CASE WHEN v_uid = c.supplier_id AND c.kind = 'order' THEN buyer_addr.details ELSE NULL END,
        'last_message', (
          SELECT jsonb_build_object(
            'id', m.id,
            'seq', m.seq,
            'sender_id', m.sender_id,
            'message_type', m.message_type,
            'body', m.body,
            'created_at', m.created_at
          )
          FROM public.chat_messages m
          WHERE m.conversation_id = c.id
          ORDER BY m.seq DESC
          LIMIT 1
        ),
        'last_read_seq', coalesce((
          SELECT s.last_read_seq
          FROM public.chat_participant_state s
          WHERE s.conversation_id = c.id
            AND s.user_id = v_uid
        ), 0)
      ) AS item
    FROM public.chat_conversations c
    LEFT JOIN public.profiles cp
      ON cp.id = CASE
        WHEN v_uid = c.buyer_id THEN c.supplier_id
        ELSE c.buyer_id
      END
    LEFT JOIN auth.users cu
      ON cu.id = c.buyer_id
    LEFT JOIN LATERAL (
      SELECT b.business_name, b.logo_url, b.phone
      FROM public.businesses b
      WHERE b.owner_id = c.supplier_id
      ORDER BY b.created_at DESC, b.id
      LIMIT 1
    ) supplier_biz ON v_uid = c.buyer_id
    LEFT JOIN LATERAL (
      SELECT ua.label, ua.phone, ua.state, ua.city, ua.details
      FROM public.user_addresses ua
      WHERE ua.user_id = c.buyer_id
      ORDER BY ua.is_default DESC, ua.updated_at DESC, ua.created_at DESC, ua.id
      LIMIT 1
    ) buyer_addr ON v_uid = c.supplier_id
    WHERE v_uid IN (c.buyer_id, c.supplier_id)
  ) x;

  RETURN v_result;
END
$function$;

-- ---------------------------------------------------------------------
-- 5) الصلاحيات
-- ---------------------------------------------------------------------
revoke execute on function private.chat_conversation_is_open(uuid) from public, anon, authenticated;
revoke execute on function private.chat_message_json(uuid) from public, anon, authenticated;

revoke execute on function public.chat_start_inquiry(uuid) from public, anon;
revoke execute on function public.chat_attachment_begin(uuid, text, bigint, text) from public, anon;
revoke execute on function public.chat_send_attachment_message(uuid, text, uuid[], text, text) from public, anon;
revoke execute on function public.chat_storage_can_upload(text) from public, anon;
revoke execute on function public.chat_storage_can_read(text) from public, anon;
revoke execute on function public.chat_get_messages(uuid, bigint, integer) from public, anon;
revoke execute on function public.chat_get_messages_after(uuid, bigint, integer) from public, anon;
revoke execute on function public.chat_get_conversation(uuid) from public, anon;
revoke execute on function public.chat_list_conversations() from public, anon;

grant execute on function public.chat_start_inquiry(uuid) to authenticated;
grant execute on function public.chat_attachment_begin(uuid, text, bigint, text) to authenticated;
grant execute on function public.chat_send_attachment_message(uuid, text, uuid[], text, text) to authenticated;
grant execute on function public.chat_storage_can_upload(text) to authenticated;
grant execute on function public.chat_storage_can_read(text) to authenticated;
grant execute on function public.chat_get_messages(uuid, bigint, integer) to authenticated;
grant execute on function public.chat_get_messages_after(uuid, bigint, integer) to authenticated;
grant execute on function public.chat_get_conversation(uuid) to authenticated;
grant execute on function public.chat_list_conversations() to authenticated;

commit;
