create table master_store_private.reward_config(
 id int primary key check(id=1), active boolean not null default false,
 cashback int not null default 0 check(cashback between 0 and 100),
 commission int not null default 0 check(commission between 0 and 100),
 points int not null default 0 check(points between 0 and 10000),
 value_pt int not null default 0 check(value_pt between 0 and 10000),
 check(points*value_pt+(cashback+commission)*100<=10000),
 check((points=0)=(value_pt=0))
);
insert into master_store_private.reward_config(id) values(1);
create table master_store_private.reward_codes(
 code text primary key check(code ~ '^[A-Z0-9_-]{4,32}$'),
 owner_id uuid unique references auth.users(id),
 percent int not null check(percent between 0 and 99),
 active boolean not null default true,
 check((owner_id is null and percent>0) or (owner_id is not null and percent=0))
);
create table master_store_private.reward_uses(
 cart uuid primary key references public.master_store_carts(id), buyer uuid not null, code text not null references master_store_private.reward_codes(code), unique(buyer,code)
);
create table master_store_private.reward_rows(
 id uuid primary key default gen_random_uuid(), buyer uuid not null, oid uuid not null references public.master_store_orders(id),
 points bigint not null, point_money bigint not null, cashback bigint not null, commission bigint not null,
 paid_at timestamptz, unique(buyer,oid)
);
revoke all on master_store_private.reward_config,master_store_private.reward_codes,master_store_private.reward_uses,master_store_private.reward_rows from public,anon,authenticated;
create function master_store_private.reward_quote(items jsonb, promo text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q jsonb; c master_store_private.reward_codes; r jsonb; lines jsonb:='[]'; off_amt bigint; total bigint:=0; uid uuid:=auth.uid(); cfg master_store_private.reward_config;
begin
 if uid is null then raise exception 'AUTH_REQUIRED'; end if;
 q:=master_store_private.quote_cart(items);
 select * into cfg from master_store_private.reward_config where id=1 for share;
 if not cfg.active then raise exception 'REWARDS_OFF'; end if;
 if coalesce(promo,'')='' then return q; end if;
 select * into c from master_store_private.reward_codes where code=promo and active for share;
 if not found or c.owner_id=uid or (c.owner_id is not null and cfg.commission=0) or exists(select 1 from master_store_private.reward_uses where buyer=uid and code=promo) then raise exception 'INVALID_CODE'; end if;
 if c.owner_id is not null then return q||jsonb_build_object('referral',true,'promo',promo); end if;
 if c.percent<=(q->>'discount_percent')::int then raise exception 'BETTER_QUANTITY'; end if;
 for r in select value from jsonb_array_elements(q->'items') loop
  off_amt:=least((r->>'subtotal_piasters')::bigint-1,round((r->>'subtotal_piasters')::numeric*c.percent/100));
  total:=total+off_amt;
  lines:=lines||jsonb_build_array(r||jsonb_build_object('discount_piasters',off_amt,'amount_piasters',(r->>'subtotal_piasters')::bigint-off_amt));
 end loop;
 return q||jsonb_build_object('items',lines,'promo',promo,'discount_percent',c.percent,'discount_piasters',total,'amount_piasters',(q->>'subtotal_piasters')::bigint-total);
end $$;
CREATE FUNCTION master_store_private.reward_checkout(request_id uuid, items jsonb, contact jsonb, method text, quoted_amount bigint, promo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); q jsonb; old public.master_store_carts; r record; o public.master_store_orders; results jsonb:='[]'; cost bigint; cfg master_store_private.reward_config; affiliate uuid; pts bigint; cb bigint; fee bigint;
begin
 if u is null then raise exception 'AUTH_REQUIRED'; end if;
 if request_id is null or contact is null or coalesce(length(contact->>'name'),0) not between 1 and 80 or coalesce(length(contact->>'phone'),0) not between 5 and 30 or coalesce(length(contact->>'email'),0) not between 3 and 120 then raise exception 'INVALID_ORDER'; end if;
 if method is null or method not in ('wallet','InstaPay','Vodafone Cash','Taptap Send','CliQ','Sham Cash','PayPal','Barq','Binance / USDT','Zain Cash','Bank Transfer (Visa)') then raise exception 'INVALID_PAYMENT'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,0));
 select * into old from public.master_store_carts where id=request_id;
 if found then
  if old.user_id is distinct from u or coalesce(old.quote->>'promo','') is distinct from promo or old.items<>items or old.payment<>method or old.customer<>contact then raise exception 'REQUEST_CONFLICT'; end if;
  select coalesce(jsonb_agg(to_jsonb(z)),'[]') into results from public.master_store_orders z where cart_id=request_id;
  return jsonb_build_object('cart_id',request_id,'quote',old.quote,'orders',results);
 end if;
 q:=master_store_private.reward_quote(items,promo);
 select * into cfg from master_store_private.reward_config where id=1;
 select owner_id into affiliate from master_store_private.reward_codes where code=promo; cost:=(q->>'amount_piasters')::bigint;
 if quoted_amount is null or quoted_amount<>cost then raise exception 'PRICE_CHANGED'; end if;
 if (select count(*) from public.master_store_orders where user_id=u and created_at>now()-interval '1 hour')+jsonb_array_length(q->'items')>20 then raise exception 'ORDER_LIMIT'; end if;
 if method='wallet' then
  insert into public.master_store_wallets(user_id) values(u) on conflict do nothing;
  update public.master_store_wallets set balance_piasters=balance_piasters-cost where user_id=u and balance_piasters>=cost;
  if not found then raise exception 'INSUFFICIENT_BALANCE'; end if;
 end if;
 insert into public.master_store_carts(id,user_id,items,customer,payment,quote,created_at) values(request_id,u,items,contact,method,q,now());
 if promo<>'' then insert into master_store_private.reward_uses values(request_id,u,promo); end if;
 for r in select value x from jsonb_array_elements(q->'items') loop
  insert into public.master_store_orders(id,user_id,product_id,plan_index,product,plan,duration,quantity,amount_piasters,customer,payment,status,cart_id,subtotal_piasters,discount_piasters)
  values(gen_random_uuid(),u,r.x->>'product_id',(r.x->>'plan_index')::int,r.x->>'product',r.x->>'plan',r.x->>'duration',(r.x->>'quantity')::int,(r.x->>'amount_piasters')::bigint,contact,method,case when method='wallet' then 'processing' else 'pending_payment' end,request_id,(r.x->>'subtotal_piasters')::bigint,(r.x->>'discount_piasters')::bigint) returning * into o;
  if method='wallet' then insert into public.master_store_ledger(user_id,amount_piasters,kind,order_id) values(u,-o.amount_piasters,'purchase',o.id); end if;
  pts:=floor(o.amount_piasters::numeric/10000)*cfg.points;
  cb:=floor(o.amount_piasters::numeric*cfg.cashback/100);
  fee:=floor(o.amount_piasters::numeric*cfg.commission/100);
  if pts+cb>0 then insert into master_store_private.reward_rows(buyer,oid,points,point_money,cashback,commission) values(u,o.id,pts,pts*cfg.value_pt,cb,0); end if;
  if affiliate is not null and fee>0 then insert into master_store_private.reward_rows(buyer,oid,points,point_money,cashback,commission) values(affiliate,o.id,0,0,0,fee); end if;
  results:=results||jsonb_build_array(to_jsonb(o));
 end loop;
 return jsonb_build_object('cart_id',request_id,'quote',q,'orders',results);
end;$function$
;

revoke all on function master_store_private.reward_quote(jsonb,text),master_store_private.reward_checkout(uuid,jsonb,jsonb,text,bigint,text) from public,anon,authenticated;
create function master_store_private.rewards(action text, payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); cfg master_store_private.reward_config; p text:=upper(trim(coalesce(payload->>'code',''))); row_info master_store_private.reward_rows; span int; cutoff timestamptz; summary jsonb; mine text;
begin
 if u is null then raise exception 'AUTH_REQUIRED'; end if;
 select * into cfg from master_store_private.reward_config where id=1;
 if action='quote' and not cfg.active and p='' then return jsonb_build_object('disabled',true); end if;
 if action='quote' then return master_store_private.reward_quote(payload->'items',p); end if;
 if action='checkout' then return master_store_private.reward_checkout((payload->>'request_id')::uuid,payload->'items',payload->'contact',payload->>'method',(payload->>'quoted_amount')::bigint,p); end if;
 if action='member' then
  if cfg.active and cfg.commission>0 then
   insert into master_store_private.reward_codes(code,owner_id,percent) values('REF-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,16)),u,0) on conflict(owner_id) do nothing;
   select code into mine from master_store_private.reward_codes where owner_id=u and active;
  end if;
  return to_jsonb(cfg)||jsonb_build_object('code',mine,'totals',(select jsonb_build_object('points',coalesce(sum(points) filter(where paid_at is null),0),'pending',coalesce(sum(point_money+cashback+commission) filter(where paid_at is null),0),'paid',coalesce(sum(point_money+cashback+commission) filter(where paid_at is not null),0),'commission',coalesce(sum(commission),0),'cash',coalesce(sum(cashback),0)) from master_store_private.reward_rows r join public.master_store_orders o on o.id=r.oid where r.buyer=u and (o.status='completed' or r.paid_at is not null)));
 end if;
 if not exists(select 1 from public.master_store_admins where user_id=u) then raise exception 'ADMIN_REQUIRED'; end if;
 if action='configure' then
  update master_store_private.reward_config set active=(payload->>'active')::boolean,cashback=(payload->>'cashback')::int,commission=(payload->>'commission')::int,points=(payload->>'points')::int,value_pt=(payload->>'value_pt')::int where id=1;
  return 'true';
 elsif action='create' then
  if p like 'REF-%' then raise exception 'INVALID_CODE'; end if;
  insert into master_store_private.reward_codes(code,percent) values(p,(payload->>'percent')::int);return 'true';
 elsif action='toggle' then
  update master_store_private.reward_codes set active=(payload->>'active')::boolean where code=p and owner_id is null;
  if not found then raise exception 'INVALID_CODE'; end if;return 'true';
 elsif action='pay' then
  select r.* into row_info from master_store_private.reward_rows r join public.master_store_orders o on r.oid=o.id where r.id=(payload->>'id')::uuid and o.status='completed' and r.paid_at is null for update of r,o;
  if not found then raise exception 'NOT_ELIGIBLE'; end if;
  perform master_store_private.admin_adjust_wallet(row_info.id,row_info.buyer,row_info.point_money+row_info.cashback+row_info.commission,'MASTER STORE rewards '||row_info.id::text);
  update master_store_private.reward_rows set paid_at=now() where id=row_info.id;return 'true';
 elsif action='report' then
  span:=coalesce((payload->>'days')::int,30);
  if span not in (1,7,30,90,365) then raise exception 'INVALID_RANGE'; end if;
  cutoff:=((now() at time zone 'Africa/Cairo')::date-(span-1))::timestamp at time zone 'Africa/Cairo';
  with carts as (
   select coalesce(cart_id,id) cart, bool_and(status='completed') done, bool_or(status in ('pending_payment','processing')) waiting,
   sum(quantity) filter(where status='completed') qty,sum(amount_piasters) filter(where status='completed') amount,sum(discount_piasters) filter(where status='completed') savings
   from public.master_store_orders where created_at>=cutoff group by 1
  ) select jsonb_build_object('orders',count(*),'completed',count(*) filter(where done),'waiting',count(*) filter(where waiting),'qty',coalesce(sum(qty),0),'sales',coalesce(sum(amount),0),'discount',coalesce(sum(savings),0)) into summary from carts;
  return jsonb_build_object('stats',summary,'config',to_jsonb(cfg),
   'top',coalesce((select jsonb_agg(t) from (select product,sum(quantity) qty,sum(amount_piasters) amount from public.master_store_orders where created_at>=cutoff and status='completed' group by product order by amount desc limit 8)t),'[]'),
   'codes',coalesce((select jsonb_agg(t) from (select c.code,c.percent,c.active,count(x.cart) uses from master_store_private.reward_codes c left join master_store_private.reward_uses x using(code) where c.owner_id is null group by c.code order by c.active desc,c.code)t),'[]'),
   'queue',coalesce((select jsonb_agg(t) from (select r.id,r.oid,r.buyer,r.points,r.cashback,r.commission,r.point_money,o.product,o.amount_piasters from master_store_private.reward_rows r join public.master_store_orders o on r.oid=o.id where o.status='completed' and r.paid_at is null order by o.created_at limit 100)t),'[]'));
 end if;
 raise exception 'INVALID_ACTION';
end $$;
create function public.ms_rewards(action text,payload jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path='' as $$select master_store_private.rewards(action,payload)$$;
revoke all on function master_store_private.rewards(text,jsonb),public.ms_rewards(text,jsonb) from public,anon;
grant execute on function master_store_private.rewards(text,jsonb),public.ms_rewards(text,jsonb) to authenticated;

