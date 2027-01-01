-- Read only when a shopper refers to an earlier conversation. Do not duplicate transcripts.
create function master_store_private.wa_personal_history(p_phone text, before_at timestamptz)
returns jsonb language sql stable security invoker set search_path='' as $$
 with scope as (
   select master_store_private.wa_normalize_phone(p_phone) phone
 ), boundary as (
   select max(m.created_at) ts from master_store_private.wa_messages m join scope using(phone)
   where (direction='inbound' and trim(body) ~ '^(ابدأ من جديد|ابدا من جديد|انسى اللي فات|انسي اللي فات|موضوع جديد|ابدأ من الأول)[.!؟ ]*$')
     or (direction='outbound' and metadata#>>'{coach,stage}'='reset')
 ), previous as (
   select m.id, m.created_at ts, m.direction, m.reply_mode, m.body, m.metadata#>>'{coach,product}' product
   from master_store_private.wa_messages m join scope using(phone)
   where m.created_at>coalesce((select ts from boundary),'-infinity')
     and m.created_at<before_at and m.channel in ('baileys','meta_cloud')
     and (m.direction='inbound' or (m.direction='outbound' and m.delivery_status in ('sent','delivered','read')
       and m.reply_mode in ('human','ai','catalog')))
   order by m.created_at desc, m.id desc limit 240
 ), safe as (
   select id,ts,case when direction='inbound' then 'customer' when reply_mode='human' then 'owner_human' else 'bot' end speaker,
    case when (direction='inbound' or reply_mode='human') and length(body) between 1 and 240
     and body !~* 'https?:|@|www[.]|WAMS-|[0-9٠-٩۰-۹]{6}|([0-9٠-٩۰-۹][ .+-]*){8}|password|passcode|secret|token|otp|cvv|pin|باس[و]?رد|كلم[هة] (السر|المرور)|كود|رمز|تحويل|ايصال|إيصال'
     then body end content,
    case when direction='outbound' and reply_mode in ('ai','catalog') and product ~ '^[a-z0-9-]{2,80}$' then product end product
   from previous
 )
 select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'at',ts,'speaker',speaker,'content',content,'product',product
 )) order by ts,id),'[]'::jsonb) from safe
$$;
revoke all on function master_store_private.wa_personal_history(text,timestamptz) from public,anon,authenticated;

alter function master_store_private.wa_worker(text,jsonb) rename to wa_worker_before_personal_history;
create function master_store_private.wa_worker(op text,args jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if op='personal_history' then
   return master_store_private.wa_personal_history(args->>'phone',(args->>'before_at')::timestamptz);
 end if;
 return master_store_private.wa_worker_before_personal_history(op,args);
end $$;
revoke all on function master_store_private.wa_worker(text,jsonb) from public,anon,authenticated;
grant execute on function master_store_private.wa_worker(text,jsonb) to service_role;

do $$
begin
 if has_function_privilege('authenticated','master_store_private.wa_worker(text,jsonb)','execute')
   or has_function_privilege('anon','master_store_private.wa_personal_history(text,timestamptz)','execute')
   or public.ms_wa_worker('personal_history','{}') is distinct from '[]'::jsonb
   then raise exception 'UNSAFE_PERSONAL_HISTORY'; end if;
end $$;
