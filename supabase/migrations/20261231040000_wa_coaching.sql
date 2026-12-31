create table master_store_private.wa_price_floors (
 product text not null, tier integer not null, minimum bigint not null check(minimum>0),
 primary key(product,tier)
);
alter table master_store_private.wa_price_floors enable row level security;
revoke all on master_store_private.wa_price_floors from public,anon,authenticated;

create function master_store_private.wa_check_price(p text,t int,net bigint)
returns void language plpgsql security definer set search_path='' as $$
begin
 if net < greatest(
   (select minimum from master_store_private.wa_price_floors where product=p and tier=t),
   (select floor_price from master_store_private.ms_links where product=p and tier=t), 1)
 then raise exception 'OFFER_BELOW_FLOOR'; end if;
end $$;
revoke all on function master_store_private.wa_check_price(text,int,bigint) from public,anon,authenticated;

-- Retain all original authentication, expiry, plan and one-use checks.
alter function public.ms_wa_offer(text,text,text,int,boolean) set schema master_store_private;
revoke all on function master_store_private.ms_wa_offer(text,text,text,int,boolean) from public,anon,authenticated,service_role;
create function public.ms_wa_offer(worker_token text,phone text,product_id text,plan_index int,final_price boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;
begin
 a:=master_store_private.ms_wa_offer(worker_token,phone,product_id,plan_index,final_price);
 perform master_store_private.wa_check_price(product_id,plan_index,ceil((a->>'base')::numeric*(100-(a->>'percent')::int)/100)::bigint);
 return a;
end $$;
revoke all on function public.ms_wa_offer(text,text,text,int,boolean) from public;
grant execute on function public.ms_wa_offer(text,text,text,int,boolean) to anon,service_role;
alter function master_store_private.reward_quote(jsonb,text) rename to wa_quote_before_floor;
create function master_store_private.reward_quote(items jsonb,promo text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q jsonb;
begin
 q:=master_store_private.wa_quote_before_floor(items,promo);
 if promo like 'WAMS-%' then
   perform master_store_private.wa_check_price(q#>>'{items,0,product_id}',(q#>>'{items,0,plan_index}')::int,(q->>'amount_piasters')::bigint);
 end if;
 return q;
end $$;
revoke all on function master_store_private.reward_quote(jsonb,text) from public,anon,authenticated;

alter function master_store_private.wa_customer_dossier(text) rename to wa_dossier_base;
create function master_store_private.wa_customer_dossier(p_phone text)
returns jsonb language sql stable security definer set search_path='' as $$
 with recent as (
   select metadata->'coach' c, created_at ts from master_store_private.wa_messages
   where phone=master_store_private.wa_normalize_phone(p_phone) and direction='outbound'
   and delivery_status in ('sent','delivered','read') and metadata ? 'coach'
   and created_at>now()-interval '90 days' order by created_at desc limit 250
 )
 select coalesce(master_store_private.wa_dossier_base(p_phone),'{}'::jsonb) ||
 jsonb_build_object('memory',jsonb_build_object(
 'last',(select c from recent order by ts desc limit 1),
 'focus',(select c||jsonb_build_object('asOf',ts) from recent where c->>'product' is not null or c->>'stage'='reset' order by ts desc limit 1),
 'correction',(select c->>'correction' from recent where c ? 'correction' and ts>coalesce((select max(ts) from recent where c->>'stage'='reset'),'-infinity') order by ts desc limit 1)
 ))
$$;
revoke all on function master_store_private.wa_customer_dossier(text) from public,anon,authenticated;

create function public.ms_wa_coach(action text,args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p text:=args->>'product'; t int:=(args->>'tier')::int; n bigint:=(args->>'minimum')::bigint;
begin
 if not exists(select 1 from public.master_store_admins where user_id=auth.uid()) then raise exception 'ADMIN_REQUIRED'; end if;
 if action='review' then
   update master_store_private.wa_messages set metadata=jsonb_set(metadata,'{coach}',coalesce(metadata->'coach','{}'::jsonb) ||
     jsonb_build_object('reviewed',true,'correction',left(trim(args->>'correction'),400)))
   where id=(args->>'id')::uuid and phone=args->>'phone' and direction='outbound' and length(trim(args->>'correction'))>0;
   if not found then raise exception 'INVALID_REVIEW'; end if;
 elsif action='floor' then
   if not exists(select 1 from public.master_store_plans where product_id=p and plan_index=t) then raise exception 'UNKNOWN_PLAN'; end if;
   if n is not null then
     insert into master_store_private.wa_price_floors values(p,t,n) on conflict(product,tier) do update set minimum=excluded.minimum;
   end if;
   return jsonb_build_object('minimum',(select minimum from master_store_private.wa_price_floors where product=p and tier=t));
 else raise exception 'INVALID_ACTION'; end if;
 return '{"ok":true}'::jsonb;
end $$;
revoke all on function public.ms_wa_coach(text,jsonb) from public,anon;
grant execute on function public.ms_wa_coach(text,jsonb) to authenticated;
