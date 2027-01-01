-- Keep only reviewed tactics, never example transcripts or customer identifiers.
create table master_store_private.wa_playbook (
 tactic text primary key check(tactic in ('budget','purpose','compare','reassure','pause')),
 decision text not null check(decision in ('approved','dismissed','pending')),
 reviewed_by uuid not null,
 reviewed_at timestamptz not null default now()
);
alter table master_store_private.wa_playbook enable row level security;
revoke all on master_store_private.wa_playbook from public,anon,authenticated;

create function public.ms_wa_playbook(action text, tactic_id text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from public.master_store_admins where user_id=auth.uid()) then
   raise exception 'ADMIN_REQUIRED';
 end if;
 if action in ('approved','dismissed','pending') then
   insert into master_store_private.wa_playbook(tactic,decision,reviewed_by)
   values(tactic_id,action,auth.uid())
   on conflict(tactic) do update set decision=excluded.decision,reviewed_by=excluded.reviewed_by,reviewed_at=now();
 elsif action is distinct from 'list' then raise exception 'INVALID_ACTION';
 end if;
 -- Count conversations, not messages. A later paid subscription is a signal, not proof of causality.
 return (with examples as (
   select m.phone,m.created_at,m.reply_mode,
     case when m.body ~ 'ميزانيت|حدود كام|حدود كم' then 'budget'
       when m.body ~ 'استخدامك|هتستخدم|هتشتغل (بيه|عليه)|محتاجه في ايه' then 'purpose'
       when m.body ~ 'الفرق بين|الفرق إن|الفرق ان|أوفر ب|اوفر ب' then 'compare'
       when m.body ~ 'حقك (تتأكد|تتاكد|تطمن)|اطمن|متقلقش' then 'reassure'
       when m.body ~ 'خد وقتك|خد راحتك|براحتك خالص' then 'pause' end as k
   from master_store_private.wa_messages m
   where m.created_at>=now()-interval '180 days' and m.direction='outbound'
     and m.delivery_status in ('sent','delivered','read') and m.reply_mode in ('human','catalog','ai')
     and coalesce(m.metadata#>>'{coach,flag}','')='' and length(m.body) between 4 and 600
 ), evidence as (
   select e.*,exists(select from public.master_crm_subscriptions s join public.master_crm_contacts c on c.id=s.contact_id
    where master_store_private.wa_normalize_phone(c.phone)=e.phone and s.payment_status='paid'
      and s.lifecycle='active' and s.created_at between e.created_at and e.created_at+interval '48 hours') paid
   from examples e where e.k is not null
 ), counts as (
   select k,count(distinct phone) filter(where reply_mode='human') manual_count,
     count(distinct phone) filter(where paid) paid_count
   from evidence group by k
 )
 select coalesce(jsonb_agg(jsonb_build_object('tactic',coalesce(k,tactic),'manual',coalesce(manual_count,0),
    'paid',coalesce(paid_count,0),'decision',coalesce(decision,'pending')) order by coalesce(k,tactic)), '[]'::jsonb)
 from counts full join master_store_private.wa_playbook on k=tactic
 where manual_count>0 or paid_count>0 or tactic is not null);
end $$;
revoke all on function public.ms_wa_playbook(text,text) from public,anon;
grant execute on function public.ms_wa_playbook(text,text) to authenticated;

-- Rebuild from the same customer's indexed history. No extra copy of conversations or coupons.
alter function master_store_private.wa_customer_dossier(text) rename to wa_dossier_before_journey;
create function master_store_private.wa_customer_dossier(p_phone text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 p text:=master_store_private.wa_normalize_phone(p_phone);
 base jsonb:=coalesce(master_store_private.wa_dossier_before_journey(p_phone),'{}'::jsonb);
 boundary timestamptz;
 choices jsonb;
begin
 if p is null then return base; end if;
 select max(created_at) into boundary from master_store_private.wa_messages
 where phone=p and ((direction='inbound' and trim(body) ~ '^(ابدأ من جديد|ابدا من جديد|انسى اللي فات|انسي اللي فات|موضوع جديد|ابدأ من الأول)[.!؟ ]*$')
 or (direction='outbound' and metadata#>>'{coach,stage}'='reset'));
 with sent as (
   select created_at ts,reply_mode,metadata->'coach' as c,
     case when reply_mode='human' then
       substring(body from 'https://master-pi-six[.]vercel[.]app(/products/[a-z0-9-]+[.]html[?]plan=[0-9]{1,4})')
     else metadata#>>'{coach,urls,0}' end as link
   from master_store_private.wa_messages
   where phone=p and direction='outbound' and delivery_status in ('sent','read','delivered')
     and created_at>coalesce(boundary,'-infinity')
     and ((reply_mode='human' and body like '%/products/%' and body not like '%/products/%/products/%')
       or (reply_mode in ('ai','catalog') and metadata#>>'{coach,product}' is not null
         and metadata#>>'{coach,urls,1}' is null))
 ), tagged as (
   select *,coalesce(split_part(split_part(link,'/',3),'.',1),c->>'product') product from sent
 ), latest as (
   select distinct on (product) product,link,ts,reply_mode,c
   from tagged where link ~ '^/products/[a-z0-9-]+[.]html[?]plan=[0-9]{1,4}$'
   order by product,ts desc
 ), cards as (
   select l.*, (select f.c->'budget' from tagged f where f.product=l.product and f.c ? 'budget' order by ts desc limit 1) budget,
    (select f.c->>'concern' from tagged f where f.product=l.product and f.c ? 'concern' order by ts desc limit 1) concern
   from (select * from latest order by ts desc limit 12) l
 )
 select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('product',product,'url',link,'at',ts,
    'source',reply_mode,'budget',budget,'concern',concern,'stage',c->>'stage')) order by ts desc),'[]'::jsonb)
 into choices from cards;
 if boundary is not null then
   base:=base-'chat_history_summary';
   if coalesce((base#>>'{memory,focus,asOf}')::timestamptz,'-infinity')<=boundary then
     base:=base-'memory';
   end if;
 end if;
 return base || jsonb_build_object('journey',choices,'reset_at',boundary,'playbook',
   (select coalesce(jsonb_agg(tactic),'[]'::jsonb) from master_store_private.wa_playbook where decision='approved'));
end $$;
revoke all on function master_store_private.wa_customer_dossier(text) from public,anon,authenticated;

-- Fail the migration atomically if the live context or restricted review query cannot compile.
do $$
declare snapshot jsonb;
begin
  snapshot:=master_store_private.wa_customer_dossier((select phone from master_store_private.wa_contacts order by last_inbound_at desc nulls last limit 1));
  if exists (select from master_store_private.wa_contacts) and not (snapshot ? 'journey') then raise exception 'MISSING_JOURNEY'; end if;
  if has_function_privilege('anon','public.ms_wa_playbook(text,text)','EXECUTE') or
      has_table_privilege('authenticated','master_store_private.wa_playbook','SELECT') then raise exception 'UNSAFE_ACCESS'; end if;
  begin
    perform public.ms_wa_playbook('list');
    raise exception 'UNEXPECTED_ACCESS';
  exception when raise_exception then
    if sqlerrm<>'ADMIN_REQUIRED' then raise; end if;
  end;
end $$;
