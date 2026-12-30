-- One bearer coupon per conversation and tier, valid for 24 hours.
create table master_store_private.wa_offers (
 code text primary key references master_store_private.reward_codes(code),
 customer_key text not null, product text not null, tier int not null,
 base bigint not null check(base>0), expires timestamptz not null
);
alter table master_store_private.wa_offers enable row level security;
revoke all on master_store_private.wa_offers from public,anon,authenticated;
create index wa_offer_lookup on master_store_private.wa_offers(customer_key,product,tier,expires);
create unique index wa_single_use on master_store_private.reward_uses(code) where code like 'WAMS-%';

create function public.ms_wa_offer(worker_token text, phone text, product_id text, plan_index int, final_price boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 k text; offer master_store_private.wa_offers; q jsonb; price bigint;
 pct int:=case when final_price then 10 else 5 end;
begin
 if auth.role() is distinct from 'service_role' and not exists (
   select 1 from master_store_private.wa_worker_secrets s where s.key_id='default'
   and length(worker_token)>=32 and s.token_sha256=encode(sha256(convert_to(worker_token,'utf8')),'hex')
 ) then raise exception 'WORKER_AUTH_INVALID'; end if;
 if coalesce(phone,'') !~ '^[0-9]{8,15}$' then raise exception 'INVALID_PHONE'; end if;
 k:=encode(sha256(convert_to(phone,'utf8')),'hex');
 perform pg_advisory_xact_lock(hashtextextended(k,1));
 q:=master_store_private.quote_cart(jsonb_build_array(jsonb_build_object('product_id',product_id,'plan_index',plan_index,'quantity',1)));
 price:=(q->>'subtotal_piasters')::bigint;
 if (q->>'discount_percent')::int>=pct or price<20 then raise exception 'INVALID_OFFER'; end if;
 select w.* into offer from master_store_private.wa_offers w
 where w.customer_key=k and w.product=product_id and w.tier=plan_index and w.expires>now()
 order by w.expires desc limit 1 for update;
 if found then
   if offer.base<>price or exists(select 1 from master_store_private.reward_uses u where u.code=offer.code)
    then raise exception 'OFFER_UNAVAILABLE'; end if;
   update master_store_private.reward_codes c set percent=greatest(c.percent,pct)
    where c.code=offer.code and active and percent in (5,10) returning c.percent into pct;
   if not found then raise exception 'OFFER_DISABLED'; end if;
 else
   offer.code:='WAMS-'||upper(replace(substr(gen_random_uuid()::text,1,24),'-',''));
   offer.expires:=now()+interval '24 hours';
   insert into master_store_private.reward_codes(code,percent) values(offer.code,pct);
   insert into master_store_private.wa_offers values(offer.code,k,product_id,plan_index,price,offer.expires);
 end if;
 return jsonb_build_object('code',offer.code,'percent',pct,'base',price,'expires',offer.expires);
end $$;
revoke all on function public.ms_wa_offer(text,text,text,int,boolean) from public;
grant execute on function public.ms_wa_offer(text,text,text,int,boolean) to anon,service_role;

-- Delegate every non-WhatsApp quote unchanged. Checkout calls this same function.
alter function master_store_private.reward_quote(jsonb,text) rename to reward_quote_standard;
create function master_store_private.reward_quote(items jsonb,promo text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare w master_store_private.wa_offers; pct int; q jsonb; off_amt bigint; line jsonb;
begin
 select * into w from master_store_private.wa_offers where code=promo for share;
 if not found then return master_store_private.reward_quote_standard(items,promo); end if;
 if auth.uid() is null or w.expires<=now() or exists(select 1 from master_store_private.reward_uses where code=promo)
 then raise exception 'INVALID_CODE'; end if;
 select percent into pct from master_store_private.reward_codes where code=promo and active for share;
 if pct is null or pct not in (5,10) then raise exception 'INVALID_CODE'; end if;
 q:=master_store_private.quote_cart(items);
 line:=q->'items'->0;
 if jsonb_array_length(q->'items')<>1 or line->>'product_id' is distinct from w.product
 or (line->>'plan_index')::int is distinct from w.tier or (line->>'quantity')::int is distinct from 1
 or (q->>'subtotal_piasters')::bigint is distinct from w.base then raise exception 'OFFER_MISMATCH'; end if;
 if (q->>'discount_percent')::int>=pct then raise exception 'BETTER_QUANTITY'; end if;
 off_amt:=floor(w.base::numeric*pct/100);
 return q||jsonb_build_object('promo',promo,'discount_percent',pct,'discount_piasters',off_amt,'amount_piasters',w.base-off_amt,
 'items',jsonb_build_array(line||jsonb_build_object('discount_piasters',off_amt,'amount_piasters',w.base-off_amt)));
end $$;
revoke all on function master_store_private.reward_quote(jsonb,text) from public,anon,authenticated;
