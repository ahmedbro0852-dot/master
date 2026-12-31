-- Only authenticated store admins can browse; no queue or message send operation here.
create function public.ms_wa_archive(op text,args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare p text:=master_store_private.wa_normalize_phone(args->>'phone');
 q text:=lower(left(trim(coalesce(args->>'q','')),100)); page_no integer:=greatest(0,coalesce((args->>'page')::integer,0));
 days integer:=least(3650,greatest(1,coalesce((args->>'days')::integer,30)));
begin
 if not exists(select from public.master_store_admins where user_id=auth.uid()) then raise exception 'ADMIN_REQUIRED'; end if;
 if op='messages' and p is not null then
   return (with filtered as (
    select m.id,m.created_at,m.direction,m.body,m.reply_mode,m.delivery_status from master_store_private.wa_messages m
    where m.phone=p and m.channel in ('baileys','meta_cloud') and (q='' or strpos(lower(m.body),q)>0)
   ), numbered as (
    select *,row_number() over(order by created_at,id) n from filtered
   ) select jsonb_build_object('total',(select count(*) from filtered),'rows',coalesce((select jsonb_agg(r order by n)
     from (select * from numbered order by n limit 60 offset page_no::bigint*60)r),'[]'::jsonb)));
 elsif op='directory' then
   return (with chat as (
     select phone,count(*) n,min(created_at) first_at,max(created_at) last_at,max(created_at) filter(where direction='inbound') last_in,
      bool_or(q<>'' and strpos(lower(body),q)>0) matched
     from master_store_private.wa_messages where channel in ('baileys','meta_cloud') group by phone
   ), sales as (
    select distinct on (master_store_private.wa_normalize_phone(c.phone))
     master_store_private.wa_normalize_phone(c.phone) phone,c.name,s.product,s.ordered_on
    from public.master_crm_contacts c join public.master_crm_subscriptions s on s.contact_id=c.id
    where s.payment_status='paid' and s.lifecycle not in ('cancelled','canceled') and master_store_private.wa_normalize_phone(c.phone) is not null
    order by master_store_private.wa_normalize_phone(c.phone),s.ordered_on desc,s.created_at desc
   ), combined as (
     select coalesce(chat.phone,sales.phone) phone,coalesce(nullif(sales.name,''),w.display_name,'') customer,
      sales.product,sales.ordered_on,coalesce(chat.n,0) n,chat.first_at,chat.last_at,chat.last_in,chat.matched,
      coalesce(w.opt_out,false) opted_out,coalesce(w.ai_paused,false) paused,h.status,h.asked_at,
      coalesce(chat.last_in is not null or sales.ordered_on is not null,false)
      and greatest(chat.last_at,sales.ordered_on::timestamp at time zone 'Africa/Cairo')<now()-make_interval(days=>days)
      and not coalesce(w.opt_out,false) and not coalesce(w.ai_paused,false)
      and not master_store_private.wa_is_blocked_proactive_phone(coalesce(chat.phone,sales.phone),
       (select master_store_private.wa_normalize_phone(owner_phone) from master_store_private.wa_settings where id=1))
      and not exists(select from master_store_private.wa_worker_heartbeat b where b.phone_number=coalesce(chat.phone,sales.phone)) as dormant
     from chat full join sales using(phone)
     left join master_store_private.wa_contacts w on w.phone=coalesce(chat.phone,sales.phone)
     left join master_store_private.wa_history_cursor h on h.phone=coalesce(chat.phone,sales.phone)
   ), filtered as (
     select * from combined where (q='' or matched or strpos(lower(customer||' '||phone||' '||coalesce(product,'')),q)>0)
     and case args->>'filter' when 'dormant' then dormant when 'paid' then ordered_on is not null
       when 'chat' then n>0 when 'missing' then n=0 else true end
   )
   select jsonb_build_object('total',(select count(*) from filtered),'chats',(select count(*) from chat),
    'messages',(select sum(n) from chat),'first',(select min(first_at) from chat),'dormant',(select count(*) from combined where dormant),
    'rows',coalesce((select jsonb_agg(r order by last_at desc nulls last,phone) from
     (select * from filtered order by last_at desc nulls last,phone limit 40 offset page_no::bigint*40) r),'[]'::jsonb)));
 end if;
 raise exception 'INVALID_ARCHIVE_REQUEST';
end $$;
revoke all on function public.ms_wa_archive(text,jsonb) from public,anon;
grant execute on function public.ms_wa_archive(text,jsonb) to authenticated;

-- Search older customer messages within the same chat only. Never give the model the whole transcript.
alter function master_store_private.wa_chat_history_summary(text) rename to wa_summary_before_archive;
create function master_store_private.wa_chat_history_summary(p_phone text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare p text:=master_store_private.wa_normalize_phone(p_phone); base jsonb; relevant jsonb; question text; since_ts timestamptz;
begin
 base:=master_store_private.wa_summary_before_archive(p);
 if coalesce((base->>'total_messages')::int,0)<=28 then return base;end if;
 select lower(body) into question from master_store_private.wa_messages where phone=p and direction='inbound' order by created_at desc,id desc limit 1;
 select max(created_at) into since_ts from master_store_private.wa_messages where phone=p and metadata#>>'{coach,stage}'='reset';
 with terms as (
 select distinct word from regexp_split_to_table(left(question,400),'[^[:alnum:]ء-ي]+') word
 where length(word) between 3 and 32 and word !~ '[0-9٠-٩]' and word not in ('اللي','عايز','كنت','انا','عندي','عندك','بكام','ايه','مش','على','السعر','اشتراك','قبل','ممكن','فاكر','كده','كنتوا','والله','هو','شهر') limit 10
 ), older as (
 select body,created_at,direction from master_store_private.wa_messages where phone=p
 and created_at>coalesce(since_ts,'-infinity') and channel in ('baileys','meta_cloud')
 order by created_at desc,id desc offset 28
 ), scored as (
 select left(body,180) body,created_at,(select count(*) from terms where strpos(lower(body),word)>0) score
 from older where direction='inbound' and body !~* 'https?:|@|[0-9٠-٩]{5}|password|otp|كلمة (السر|المرور)|باسورد|رمز التحقق|كود الدخول'
 )
 select jsonb_agg(jsonb_build_object('at',created_at,'body',body) order by created_at) into relevant
 from (select * from scored where score>0 or question ~ 'اول رسال|أول رسال|اول مره|أول مرة'
 order by case when question ~ 'اول رسال|أول رسال|اول مره|أول مرة' then created_at end,score desc,created_at desc limit 5) t;
 return base||jsonb_build_object('archive_matches',coalesce(relevant,'[]'::jsonb));
end $$;
revoke all on function master_store_private.wa_chat_history_summary(text) from public,anon,authenticated;

-- The existing campaign sender recorded its direct-to-phone message ID, but omitted its chat JID.
update master_store_private.wa_messages set metadata=metadata||jsonb_build_object('remote_jid',phone||'@s.whatsapp.net')
where channel='baileys' and direction='outbound' and provider='proactive_autopilot' and delivery_status='sent'
 and length(external_id)>0 and phone ~ '^[0-9]{10,15}$' and not (metadata?'remote_jid');
