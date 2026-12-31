create or replace function master_store_private.wa_customer_dossier(p_phone text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with recent as (
    select metadata->'coach' c, created_at ts
    from master_store_private.wa_messages
    where phone = master_store_private.wa_normalize_phone(p_phone)
      and direction = 'outbound'
      and delivery_status in ('sent', 'delivered', 'read')
      and metadata ? 'coach'
      and created_at > now() - interval '90 days'
    order by created_at desc
    limit 250
  )
  select
    coalesce(master_store_private.wa_dossier_base(p_phone), '{}'::jsonb)
    || jsonb_build_object(
      'memory', jsonb_build_object(
        'last', (select c from recent order by ts desc limit 1),
        'focus', (select c || jsonb_build_object('asOf', ts) from recent where c->>'product' is not null or c->>'stage' = 'reset' order by ts desc limit 1),
        'correction', (
          select string_agg(note,chr(10) order by ts) from (select c->>'correction' note,ts
          from recent
          where c ? 'correction'
            and ts > coalesce((select max(ts) from recent where c->>'stage' = 'reset'), '-infinity')
          order by ts desc
          limit 3) notes
        )
      ),
      'chat_history_summary', master_store_private.wa_chat_history_summary(p_phone)
    );
$$;

revoke all on function master_store_private.wa_customer_dossier(text) from public, anon, authenticated;
alter table master_store_private.wa_confirmations alter column verified_by drop not null,
 add column merchant boolean not null default false,add check(merchant=(verified_by is null));
alter table master_store_private.wa_settings add column daily_enabled boolean not null default true;
-- Only the consent-scoped renewal path can send subscription reminders.
update master_store_private.wa_settings set proactive_modes=proactive_modes||'{"renewal":false}'::jsonb where id=1;
create table master_store_private.wa_ops(
 sub uuid primary key references public.master_crm_subscriptions(id) on delete cascade,
 cost bigint check(cost between 0 and 99999999999), consent_by uuid, consent_at timestamptz,
 until_date date, phone text, product text, claimed date, claimed_at timestamptz, delivery text);
create table master_store_private.wa_reports(day date primary key, status text default 'claimed');
alter table master_store_private.wa_ops enable row level security;
alter table master_store_private.wa_reports enable row level security;
revoke all on master_store_private.wa_ops,master_store_private.wa_reports from public,anon,authenticated;

create function master_store_private.wa_stats(d date) returns jsonb language sql stable security definer set search_path='' as $$
with leads as (
 select distinct on(phone) phone,body,created_at from master_store_private.wa_messages
 where direction='inbound' and (created_at at time zone 'Africa/Cairo')::date=d order by phone,created_at desc
), lost as (
 select case when body ~ 'اشتريت من|لقيت عند' then 'منافس'
 when body ~ 'غالي|غالى|السعر|ميزاني' then 'السعر'
 when body ~ 'مضمون|ثقة|واثق|نصب' then 'الثقة'
 when body ~ 'محتاج|يناسب' then 'الاحتياج' else 'غير محدد' end reason
 from leads l where body ~ 'مش (هشتري|هاشتري|هشترك|هاشترك|عايز اشترك|عايز أشتري)|صرفت نظر|اشتريت من|بلاش خلاص'
 and not exists(select from public.master_crm_subscriptions s join public.master_crm_contacts c on c.id=s.contact_id
 where master_store_private.wa_normalize_phone(c.phone)=l.phone and s.payment_status='paid' and s.ordered_on>=d)
)
select jsonb_build_object('day',d,'leads',(select count(*) from leads),
 'losses',coalesce((select jsonb_object_agg(reason,n) from (select reason,count(*) n from lost group by reason)t),'{}'),
 'orders',count(*),'paid',coalesce(sum(amount_piasters),0),'net',sum(amount_piasters-cost),
 'cost',sum(cost),'missing',count(*)-count(cost),
 'due',(select count(*) from public.master_crm_subscriptions where payment_status='paid' and lifecycle='active' and ends_on between d+1 and d+3),
 'failed',(select count(*) from master_store_private.wa_messages where direction='outbound' and delivery_status='failed' and (created_at at time zone 'Africa/Cairo')::date=d),
 'review',(select count(*) from master_store_private.wa_messages where coalesce(metadata#>>'{coach,flag}','')<>'' and metadata#>>'{coach,reviewed}' is distinct from 'true' and (created_at at time zone 'Africa/Cairo')::date=d))
from public.master_crm_subscriptions left join master_store_private.wa_ops on sub=id where payment_status='paid' and ordered_on=d
$$;
revoke all on function master_store_private.wa_stats(date) from public,anon,authenticated;
create function public.ms_wa_operations(op text,args jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); d date:=(now() at time zone 'Africa/Cairo')::date; sid uuid:=(args->>'id')::uuid;
begin
 if not exists(select from public.master_store_admins where user_id=u) then raise exception 'ADMIN_REQUIRED';end if;
 if op='cost' then
 insert into master_store_private.wa_ops(sub,cost) values(sid,(args->>'cost')::bigint) on conflict(sub) do update set cost=excluded.cost;
 elsif op='daily' then update master_store_private.wa_settings set daily_enabled=(args->>'enabled')::boolean where id=1;
 elsif op='renew' then
 if args->>'enabled'='true' then
 insert into master_store_private.wa_ops(sub,consent_by,consent_at,until_date,phone,product)
 select s.id,u,now(),s.ends_on,w.phone,s.product from public.master_crm_subscriptions s join public.master_crm_contacts c on s.contact_id=c.id
 join master_store_private.wa_contacts w on w.phone=master_store_private.wa_normalize_phone(c.phone)
 where s.id=sid and s.lifecycle='active' and s.payment_status='paid' and s.ends_on>d and not s.perpetual and not w.opt_out
 on conflict(sub) do update set consent_by=u,consent_at=now(),until_date=excluded.until_date,phone=excluded.phone,product=excluded.product,delivery=null
 where master_store_private.wa_ops.claimed is distinct from excluded.until_date;
 if not found then raise exception 'NOT_ELIGIBLE';end if;
 else update master_store_private.wa_ops set consent_by=null,consent_at=null where sub=sid;end if;
 elsif op='view' then
 return jsonb_build_object('daily',(select daily_enabled from master_store_private.wa_settings where id=1),
 'last',(select day||' '||status from master_store_private.wa_reports order by day desc limit 1),
 'days',(select jsonb_agg(master_store_private.wa_stats(d-i) order by i) from generate_series(0,6)i),
 'rows',(select jsonb_object_agg(sub,jsonb_build_object('cost',cost,'enabled',consent_by is not null and until_date=ends_on,'delivery',case when claimed=ends_on then delivery end)) from master_store_private.wa_ops join public.master_crm_subscriptions on id=sub));
 else raise exception 'BAD_OP';end if;
 return '{"ok":true}';
end $$;
revoke all on function public.ms_wa_operations(text,jsonb) from public,anon;
grant execute on function public.ms_wa_operations(text,jsonb) to authenticated;

create view master_store_private.wa_due as
select o.sub,o.phone,o.product,o.until_date from master_store_private.wa_ops o
join public.master_crm_subscriptions s on s.id=o.sub and s.ends_on=o.until_date and s.product=o.product
join public.master_crm_contacts c on c.id=s.contact_id and master_store_private.wa_normalize_phone(c.phone)=o.phone
join master_store_private.wa_contacts w on w.phone=o.phone
where o.consent_by is not null and not w.opt_out and not w.ai_paused and s.payment_status='paid'
 and s.lifecycle='active' and not s.perpetual and o.until_date-(now() at time zone 'Africa/Cairo')::date between 1 and 3
 and not exists(select from master_store_private.wa_messages recent where recent.phone=w.phone and recent.created_at>now()-interval '30 minutes')
 and not exists(select from public.master_crm_subscriptions n where n.contact_id=s.contact_id and n.payment_status='paid'
 and (n.parent_id=s.id or (n.product=s.product and (n.ends_on>s.ends_on or n.perpetual))))
 and not exists(select from master_store_private.wa_messages m where m.phone=w.phone and m.direction='inbound'
 and m.created_at>o.consent_at and m.body ~* 'وقف|بلاش|متبعت|ما تبعت|مش عايز|الغاء|إلغاء|stop|cancel');
revoke all on master_store_private.wa_due from public,anon,authenticated;
alter function master_store_private.wa_worker(text,jsonb) rename to wa_worker_before_ops;
create function master_store_private.wa_worker(op text,args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare t timestamp:=now() at time zone 'Africa/Cairo'; d date:=t::date-1; h int:=extract(hour from t);
 cfg master_store_private.wa_settings; s public.master_crm_subscriptions; r record; st text;
begin
 if op='settlement' then
 select * into strict s from public.master_crm_subscriptions where source='manual' and reference=args->>'reference' and reference like 'WA-%' for update;
 if s.amount_piasters is distinct from (args->>'amount')::bigint or coalesce(s.amount_piasters,0)<=0 or coalesce(length(args->>'receipt'),0) not between 5 and 100 or s.lifecycle not in ('pending','active') then raise exception 'CHECK_PAYMENT';end if;
 if s.payment_status='paid' and exists(select from master_store_private.wa_confirmations where subscription_id=s.id and receipt=upper(args->>'receipt') and merchant) then return '{"ok":true}';end if;
 if s.payment_status is distinct from 'unpaid' then raise exception 'NOT_UNPAID';end if;
 insert into master_store_private.wa_confirmations(subscription_id,receipt,merchant) values(s.id,upper(args->>'receipt'),true);
 update public.master_crm_subscriptions set payment_status='paid',updated_at=now() where id=s.id;
 return '{"ok":true}';
 elsif op='ops_finish' then
 st:=case when args->>'ok'='true' then 'sent' else 'failed' end;
 if args->>'type'='daily' then update master_store_private.wa_reports set status=st where day=(args->>'day')::date and status='claimed';
 else
 update master_store_private.wa_ops set delivery=st where sub=(args->>'sub')::uuid and delivery='claimed' and claimed=(args->>'until_date')::date returning phone into r;
 if found and st='sent' then
 insert into master_store_private.wa_messages(thread_id,phone,direction,channel,reply_mode,provider,body,delivery_status,external_id)
 select id,phone,'outbound','baileys','system','renewal',left(args->>'body',500),'sent',args->>'ext' from master_store_private.wa_threads where phone=r.phone
 on conflict do nothing;
 end if;
 end if;
 return '{}';
 elsif op in ('ops_claim','ops_ready') then
 select * into strict cfg from master_store_private.wa_settings where id=1;
 if not cfg.bot_enabled or cfg.channel_mode not in ('hybrid','baileys') or
 (case when cfg.quiet_hours_start<cfg.quiet_hours_end then h>=cfg.quiet_hours_start and h<cfg.quiet_hours_end
 when cfg.quiet_hours_start>cfg.quiet_hours_end then h>=cfg.quiet_hours_start or h<cfg.quiet_hours_end else false end) then return '{}';end if;
 if op='ops_ready' then
 return jsonb_build_object('ready',exists(select from master_store_private.wa_due v join master_store_private.wa_ops o using(sub)
 where v.sub=(args->>'sub')::uuid and v.phone=args->>'phone' and v.until_date=(args->>'until_date')::date and o.delivery='claimed'));
 end if;
 if cfg.daily_enabled and cfg.owner_alerts_enabled and length(cfg.owner_phone)>7 and t::time between '10:05' and '11:00' then
 insert into master_store_private.wa_reports(day) values(d) on conflict do nothing;
 if found then return master_store_private.wa_stats(d)||jsonb_build_object('type','daily','phone',cfg.owner_phone);end if;
 end if;
 if h between 11 and 18 then
 perform 1 from master_store_private.wa_settings where id=1 for update;
 if exists(select from master_store_private.wa_ops where claimed_at>now()-make_interval(mins=>cfg.proactive_min_gap_min))
 or (select count(*) from master_store_private.wa_ops where claimed_at>now()-interval '24 hours')>=cfg.proactive_daily_cap then return '{}';end if;
 update master_store_private.wa_ops o set claimed=until_date,claimed_at=now(),delivery='claimed'
 where o.sub=(select v.sub from master_store_private.wa_due v join master_store_private.wa_ops a using(sub)
 where a.claimed is distinct from v.until_date
 and not master_store_private.wa_is_blocked_proactive_phone(v.phone,master_store_private.wa_normalize_phone(cfg.owner_phone))
 and not exists(select from master_store_private.wa_ops b where b.phone=v.phone and b.claimed_at>now()-interval '24 hours')
 order by v.until_date limit 1 for update of a skip locked)
 returning sub,phone,product,until_date into r;
 if found then return to_jsonb(r)||'{"type":"renew"}'::jsonb;end if;
 end if;
 return '{}';
 end if;
 return master_store_private.wa_worker_before_ops(op,args);
end $$;
revoke all on function master_store_private.wa_worker(text,jsonb) from public,anon,authenticated;
grant execute on function master_store_private.wa_worker(text,jsonb) to service_role;
