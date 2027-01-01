-- Only the cart sets the final discount. No customer-supplied identity or dates.
update public.master_store_discount_rules set two=0,three=0,four=10,five=10,updated_at=clock_timestamp() where id=1;
update master_store_private.wa_settings set discount_enabled=false,discount_max_pct=0;

create or replace function master_store_private.ms_wa_offer(worker_token text, phone text, product_id text, plan_index integer, final_price boolean)
returns jsonb language plpgsql set search_path='' as $$
begin raise exception 'INDIVIDUAL_OFFERS_DISABLED'; end $$;

-- Keep non-discount referral attribution and already recorded transactions.
create or replace function master_store_private.reward_quote(items jsonb,promo text)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if coalesce(promo,'')<>'' and not exists (
   select 1 from master_store_private.reward_codes c where c.code=promo and c.owner_id is not null and c.active
 ) then raise exception 'INVALID_CODE'; end if;
 return master_store_private.reward_quote_standard(items,promo);
end $$;

create or replace function master_store_private.fourth_month_units(pid text,tier int)
returns int language sql stable set search_path='' as $$
 with bounds as (select date_trunc('month',now() at time zone 'Africa/Cairo')::date as m),
 history as (
   select o.id,o.quantity,o.status,o.discount_piasters,
     date_trunc('month',coalesce(s.starts_on,(o.created_at at time zone 'Africa/Cairo')::date))::date as service_month,
     date_trunc('month',o.created_at at time zone 'Africa/Cairo')::date as order_month,
     s.payment_status
   from public.master_store_orders o
   left join lateral (select sub.starts_on,sub.payment_status from public.master_crm_subscriptions sub
     where sub.source_order_id=o.id order by sub.updated_at desc,sub.id limit 1) s on true
   where o.user_id=auth.uid() and o.product_id=pid and o.plan_index=tier and o.status<>'cancelled'
 ), months as (
   select service_month,sum(quantity) units,row_number() over(order by service_month desc) seq
   from history,bounds where status='completed' and payment_status='paid' and service_month<m group by service_month
 ), streak as (
   select * from months,bounds where service_month=m-seq*interval '1 month'
 )
 select case when count(*)%4=3 and not exists(
   select 1 from history,bounds where (service_month=m or order_month=m)
     and (status='completed' or discount_piasters>0)
 ) then (min(units) filter(where seq<=3))::int else 0 end from streak
$$;
revoke all on function master_store_private.fourth_month_units(text,int) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION master_store_private.quote_cart(items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare accounts int:=0; eligible int; reason text:='none'; r record; p public.master_store_plans; n int:=0; rate int; subtotal bigint:=0; savings bigint:=0; line bigint; off bigint; rows jsonb:='[]'; rules public.master_store_discount_rules;
begin
 if items is null or jsonb_typeof(items)<>'array' or jsonb_array_length(items) not between 1 and 20 then raise exception 'INVALID_CART'; end if;
 if exists(select 1 from jsonb_array_elements(items) x where coalesce((x->>'quantity')::int,0) not between 1 and 5) then raise exception 'INVALID_CART'; end if;
 for r in select x->>'product_id' product_id,(x->>'plan_index')::int plan_index,sum((x->>'quantity')::int)::int quantity from jsonb_array_elements(items) x group by 1,2 order by 1,2 loop
  if r.quantity not between 1 and 5 then raise exception 'INVALID_CART'; end if;
  select * into p from public.master_store_plans where product_id=r.product_id and plan_index=r.plan_index and available;
  if not found or r.quantity>p.max_quantity then raise exception 'PLAN_UNAVAILABLE'; end if;
  n:=n+r.quantity;
  -- One quantity unit is one account. Exclude standalone licenses and one-off services.
  if p.product_id not like 'windows-%' and p.product_id not in ('visio-professional','instagram-followers','turnitin','we-gold-discount')
    and p.duration not in ('حسب الرصيد','رصيد استخدام','ملف واحد') then accounts:=accounts+r.quantity; end if;
  rows:=rows||jsonb_build_array(jsonb_build_object('product_id',p.product_id,'plan_index',p.plan_index,'quantity',r.quantity,'product',p.product_name,'plan',p.plan_name,'duration',p.duration,'unit_piasters',p.price_piasters,'max_quantity',p.max_quantity));
 end loop;
 if n not between 1 and 50 then raise exception 'INVALID_CART'; end if;
 select * into rules from public.master_store_discount_rules where id=1;
 rate:=0;
 if accounts>=4 then reason:='quantity';rate:=10;end if;
 items:='[]';
 for r in select value x from jsonb_array_elements(rows) loop
  line:=(r.x->>'unit_piasters')::bigint*(r.x->>'quantity')::int; off:=0;
  if accounts>=4 then off:=round(line*0.10);
  elsif auth.uid() is not null and r.x->>'duration' in ('شهر','1 شهر','شهر واحد','30 يوم') then
    eligible:=least((r.x->>'quantity')::int,master_store_private.fourth_month_units(r.x->>'product_id',(r.x->>'plan_index')::int));
    if eligible>0 then
      off:=round((r.x->>'unit_piasters')::bigint*eligible*0.10);
      reason:='renewal';rate:=10;
    end if;
  end if;
  subtotal:=subtotal+line; savings:=savings+off;
  items:=items||jsonb_build_array(r.x||jsonb_build_object('subtotal_piasters',line,'discount_piasters',off,'amount_piasters',line-off));
 end loop;
 return jsonb_build_object('items',items,'quantity',n,'discount_reason',reason,'discount_percent',rate,'rules',to_jsonb(rules),'subtotal_piasters',subtotal,'discount_piasters',savings,'amount_piasters',subtotal-savings);
end; $function$
;
