alter table master_store_private.wa_settings add column style_profile jsonb not null default '{}';
alter table master_store_private.wa_outbound_queue add column followup_consent uuid unique;
create table master_store_private.wa_confirmations (
 subscription_id uuid primary key references public.master_crm_subscriptions(id),
 receipt text unique not null, verified_by uuid not null, confirmed_at timestamptz default now()
);
alter table master_store_private.wa_confirmations enable row level security;
revoke all on master_store_private.wa_confirmations from public,anon,authenticated;
create function public.ms_wa_quality(op text,args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); m master_store_private.wa_messages; s public.master_crm_subscriptions;
 p text:=args->>'phone'; profile jsonb; ref text:=upper(trim(args->>'reference')); d date:=(now() at time zone 'Africa/Cairo')::date;
begin
 if not exists(select 1 from public.master_store_admins where user_id=u) then raise exception 'ADMIN_REQUIRED';end if;
 if op='style' then
   perform 1 from master_store_private.wa_settings where id=1 for update;
   update master_store_private.wa_messages set metadata=metadata||jsonb_build_object('style_ok',args->>'enabled'='true')
    where id=(args->>'id')::uuid and phone=p and direction='outbound' and reply_mode='human' and delivery_status in ('sent','delivered','read');
   if not found then raise exception 'INVALID_SAMPLE';end if;
   select jsonb_build_object('samples',count(*),'short',avg(length(body))<125,'formal',avg((body like '%فندم%')::int)>=0.4,
    'emoji',avg((body ~ '[👋😊🙏✅❤️✨]')::int)>=0.35,'question',avg((body ~ '[؟?]')::int)>=0.5)
   into profile from (select body from master_store_private.wa_messages where metadata->>'style_ok'='true' and reply_mode='human'
    order by created_at desc limit 50) t;
   update master_store_private.wa_settings set style_profile=profile where id=1;
   return profile;
 elsif op='confirm' then
   select * into s from public.master_crm_subscriptions where id=(args->>'id')::uuid and source='manual'
     and reference like 'WA-%' and payment_status='unpaid' and lifecycle in ('pending','active') for update;
   if not found or s.amount_piasters<=0 or s.amount_piasters is distinct from (args->>'amount')::bigint
     or coalesce(length(ref),0) not between 5 and 100 then raise exception 'CHECK_PAYMENT';end if;
   insert into master_store_private.wa_confirmations(subscription_id,receipt,verified_by) values(s.id,ref,u);
   update public.master_crm_subscriptions set payment_status='paid',updated_at=now() where id=s.id;
   return '{"ok":true}';
 elsif op='consent' then
   update master_store_private.wa_messages set metadata=metadata||jsonb_build_object('followup_ok',args->>'enabled'='true')
   where id=(args->>'id')::uuid and direction='inbound' and phone=p and created_at>now()-interval '24 hours';
   if not found then raise exception 'INVALID_CONSENT';end if;
   return '{"ok":true}';
 elsif op='followup' then
   select * into m from master_store_private.wa_messages where phone=p and direction='inbound' order by created_at desc limit 1 for update;
   if not found or m.created_at<now()-interval '24 hours' or m.metadata->>'followup_ok' is distinct from 'true'
      or not exists(select 1 from master_store_private.wa_contacts where phone=p and not opt_out and not ai_paused)
      or exists(select 1 from master_store_private.wa_outbound_queue where phone=p and followup_consent is not null and created_at>now()-interval '24 hours')
      or exists(select 1 from public.master_store_orders where master_store_private.wa_normalize_phone(customer->>'phone')=p and created_at>=m.created_at and status in ('processing','completed'))
      or coalesce(length(trim(args->>'body')),0) not between 1 and 1000 then raise exception 'FOLLOWUP_NOT_ALLOWED';end if;
   insert into master_store_private.wa_outbound_queue(phone,channel,body,created_by,followup_consent)
     values(p,'baileys',trim(args->>'body'),u,m.id);
   return '{"ok":true}';
 elsif op='daily' then
   return (select jsonb_agg(jsonb_build_object('day',day,'replies',replies,'flags',flags,'failed',failed,'blocked',blocked,'paid',paid,'orders',orders) order by day desc)
   from (select d-i as day from generate_series(0,6) i) days
   cross join lateral (select count(*) replies,count(*) filter(where coalesce(metadata#>>'{coach,flag}','')<>'' and metadata#>>'{coach,reviewed}' is distinct from 'true') flags,
    count(*) filter(where delivery_status='failed') failed,count(*) filter(where metadata->>'ai_errors' like '%blocked_%') blocked
    from master_store_private.wa_messages where direction='outbound' and reply_mode in ('ai','catalog','system') and (created_at at time zone 'Africa/Cairo')::date=day) a
   cross join lateral (select coalesce(sum(amount_piasters),0) paid,count(*) orders from public.master_crm_subscriptions
     where ordered_on=day and payment_status='paid') b);
 end if;
 raise exception 'INVALID_OPERATION';
end $$;
revoke all on function public.ms_wa_quality(text,jsonb) from public,anon;
grant execute on function public.ms_wa_quality(text,jsonb) to authenticated;

create function master_store_private.wa_check_followup() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.followup_consent is null then return new;end if;
 if new.status='claimed' then
   if not exists(select 1 from master_store_private.wa_messages m join master_store_private.wa_contacts c on c.phone=m.phone
     where m.id=new.followup_consent and m.phone=new.phone and not c.opt_out and not c.ai_paused and m.metadata->>'followup_ok'='true'
     and m.created_at>now()-interval '24 hours' and not exists(select 1 from master_store_private.wa_messages later where later.phone=m.phone and later.direction='inbound' and later.created_at>m.created_at))
   then new.status:='failed';new.error_message:='consent_expired';end if;
 elsif new.status='sent' and old.status='claimed' then
   insert into master_store_private.wa_messages(thread_id,phone,direction,channel,reply_mode,provider,body,delivery_status)
   select id,new.phone,'outbound','baileys','human','followup',new.body,'sent' from master_store_private.wa_threads where phone=new.phone;
 end if;
 return new;
end $$;
revoke all on function master_store_private.wa_check_followup() from public,anon,authenticated;
create trigger wa_check_followup before update of status on master_store_private.wa_outbound_queue for each row execute function master_store_private.wa_check_followup();

alter function master_store_private.wa_worker(text,jsonb) rename to wa_worker_before_quality;
create function master_store_private.wa_worker(op text,args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb; h integer:=extract(hour from now() at time zone 'Africa/Cairo');
begin
 if op='followup_ready' then
  return jsonb_build_object('ready',exists(
   select 1 from master_store_private.wa_outbound_queue q
   join master_store_private.wa_messages m on m.id=q.followup_consent and m.phone=q.phone
   join master_store_private.wa_contacts c on c.phone=q.phone
   cross join master_store_private.wa_settings s
   where q.id=(args->>'id')::uuid and q.status='claimed' and not c.opt_out and not c.ai_paused
     and s.id=1 and s.bot_enabled and s.channel_mode in ('baileys','hybrid')
     and m.metadata->>'followup_ok'='true' and m.created_at>now()-interval '24 hours'
     and not exists(select 1 from master_store_private.wa_messages n where n.phone=m.phone and n.created_at>q.created_at)
     and not exists(select 1 from public.master_crm_subscriptions a join public.master_crm_contacts b on b.id=a.contact_id
       where master_store_private.wa_normalize_phone(b.phone)=q.phone and a.payment_status='paid' and a.updated_at>=m.created_at)
     and not (case when s.quiet_hours_start<s.quiet_hours_end then h>=s.quiet_hours_start and h<s.quiet_hours_end
       when s.quiet_hours_start>s.quiet_hours_end then h>=s.quiet_hours_start or h<s.quiet_hours_end else false end)
  ));
 end if;
 result:=master_store_private.wa_worker_before_quality(op,args);
 if op='claim_outbound_queue' and result#>>'{item,followup_consent}' is not null and not exists(
  select 1 from master_store_private.wa_outbound_queue where id=(result#>>'{item,id}')::uuid and status='claimed'
 ) then return jsonb_build_object('item',null); end if;
 return result;
end $$;
revoke all on function master_store_private.wa_worker(text,jsonb) from public,anon,authenticated;
grant execute on function master_store_private.wa_worker(text,jsonb) to service_role;
