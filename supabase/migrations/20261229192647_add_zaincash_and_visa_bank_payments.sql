-- Allow Zain Cash (Iraq) and Bank Transfer (Visa) in checkout and wallet top-up functions.
create or replace function master_store_private.guest_checkout(request_id uuid, receipt_token uuid, items jsonb, contact jsonb, method text, quoted_amount bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare old public.master_store_carts; q jsonb; r record; o public.master_store_orders; results jsonb:='[]'; clean jsonb; token_hash text; phone_key text;
begin
 if auth.uid() is not null then raise exception 'USE_ACCOUNT_CHECKOUT';end if;
 if request_id is null or receipt_token is null or contact is null or jsonb_typeof(contact)<>'object' then raise exception 'INVALID_ORDER';end if;
 clean:=jsonb_build_object('name',trim(contact->>'name'),'phone',trim(contact->>'phone'),'email',lower(trim(contact->>'email')));
 if coalesce(length(clean->>'name'),0) not between 1 and 80 or coalesce(length(clean->>'phone'),0) not between 5 and 30 or coalesce(length(clean->>'email'),0) not between 3 and 120 or (clean->>'email') !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'INVALID_ORDER';end if;
 if method is null or method not in ('InstaPay','Vodafone Cash','Taptap Send','CliQ','Sham Cash','PayPal','Barq','Binance / USDT','Zain Cash','Bank Transfer (Visa)') then raise exception 'INVALID_PAYMENT';end if;
 token_hash:=encode(sha256(convert_to(receipt_token::text,'UTF8')),'hex');
 perform pg_advisory_xact_lock(hashtextextended('guest-request:'||request_id::text,0));
 select * into old from public.master_store_carts where id=request_id;
 if found then
  if old.user_id is not null or old.guest_token_hash is distinct from token_hash or old.items is distinct from items or old.customer is distinct from clean or old.payment is distinct from method then raise exception 'REQUEST_CONFLICT';end if;
  select coalesce(jsonb_agg(to_jsonb(z) order by z.id),'[]') into results from public.master_store_orders z where cart_id=request_id;
  return jsonb_build_object('cart_id',request_id,'quote',old.quote,'orders',results);
 end if;
 phone_key:=regexp_replace(clean->>'phone','[^0-9]','','g');
 if length(phone_key) not between 5 and 20 then raise exception 'INVALID_ORDER';end if;
 perform pg_advisory_xact_lock(hashtextextended('guest-phone:'||phone_key,0));
 perform pg_advisory_xact_lock(hashtextextended('guest-email:'||(clean->>'email'),0));
 q:=master_store_private.quote_cart(items);
 if quoted_amount is null or quoted_amount<>(q->>'amount_piasters')::bigint then raise exception 'PRICE_CHANGED';end if;
 if (select count(*) from public.master_store_orders where user_id is null and created_at>now()-interval '1 hour' and (lower(customer->>'email')=clean->>'email' or regexp_replace(customer->>'phone','[^0-9]','','g')=phone_key))+jsonb_array_length(q->'items')>20 then raise exception 'ORDER_LIMIT';end if;
 insert into public.master_store_carts(id,user_id,items,customer,payment,quote,guest_token_hash) values(request_id,null,items,clean,method,q,token_hash);
 for r in select value x from jsonb_array_elements(q->'items') loop
  insert into public.master_store_orders(id,user_id,product_id,plan_index,product,plan,duration,quantity,amount_piasters,customer,payment,status,cart_id,subtotal_piasters,discount_piasters)
  values(gen_random_uuid(),null,r.x->>'product_id',(r.x->>'plan_index')::int,r.x->>'product',r.x->>'plan',r.x->>'duration',(r.x->>'quantity')::int,(r.x->>'amount_piasters')::bigint,clean,method,'pending_payment',request_id,(r.x->>'subtotal_piasters')::bigint,(r.x->>'discount_piasters')::bigint) returning * into o;
  results:=results||jsonb_build_array(to_jsonb(o));
 end loop;
 return jsonb_build_object('cart_id',request_id,'quote',q,'orders',results);
end;$$;

create or replace function master_store_private.checkout_cart(request_id uuid, items jsonb, contact jsonb, method text, quoted_amount bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); q jsonb; old public.master_store_carts; r record; o public.master_store_orders; results jsonb:='[]'; cost bigint;
begin
 if u is null then raise exception 'AUTH_REQUIRED'; end if;
 if request_id is null or contact is null or coalesce(length(contact->>'name'),0) not between 1 and 80 or coalesce(length(contact->>'phone'),0) not between 5 and 30 or coalesce(length(contact->>'email'),0) not between 3 and 120 then raise exception 'INVALID_ORDER'; end if;
 if method is null or method not in ('wallet','InstaPay','Vodafone Cash','Taptap Send','CliQ','Sham Cash','PayPal','Barq','Binance / USDT','Zain Cash','Bank Transfer (Visa)') then raise exception 'INVALID_PAYMENT'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,0));
 select * into old from public.master_store_carts where id=request_id;
 if found then
  if old.user_id is distinct from u or old.items<>items or old.payment<>method or old.customer<>contact then raise exception 'REQUEST_CONFLICT'; end if;
  select coalesce(jsonb_agg(to_jsonb(z)),'[]') into results from public.master_store_orders z where cart_id=request_id;
  return jsonb_build_object('cart_id',request_id,'quote',old.quote,'orders',results);
 end if;
 q:=master_store_private.quote_cart(items); cost:=(q->>'amount_piasters')::bigint;
 if quoted_amount is null or quoted_amount<>cost then raise exception 'PRICE_CHANGED'; end if;
 if (select count(*) from public.master_store_orders where user_id=u and created_at>now()-interval '1 hour')+jsonb_array_length(q->'items')>20 then raise exception 'ORDER_LIMIT'; end if;
 if method='wallet' then
  insert into public.master_store_wallets(user_id) values(u) on conflict do nothing;
  update public.master_store_wallets set balance_piasters=balance_piasters-cost where user_id=u and balance_piasters>=cost;
  if not found then raise exception 'INSUFFICIENT_BALANCE'; end if;
 end if;
 insert into public.master_store_carts(id,user_id,items,customer,payment,quote,created_at) values(request_id,u,items,contact,method,q,now());
 for r in select value x from jsonb_array_elements(q->'items') loop
  insert into public.master_store_orders(id,user_id,product_id,plan_index,product,plan,duration,quantity,amount_piasters,customer,payment,status,cart_id,subtotal_piasters,discount_piasters)
  values(gen_random_uuid(),u,r.x->>'product_id',(r.x->>'plan_index')::int,r.x->>'product',r.x->>'plan',r.x->>'duration',(r.x->>'quantity')::int,(r.x->>'amount_piasters')::bigint,contact,method,case when method='wallet' then 'processing' else 'pending_payment' end,request_id,(r.x->>'subtotal_piasters')::bigint,(r.x->>'discount_piasters')::bigint) returning * into o;
  if method='wallet' then insert into public.master_store_ledger(user_id,amount_piasters,kind,order_id) values(u,-o.amount_piasters,'purchase',o.id); end if;
  results:=results||jsonb_build_array(to_jsonb(o));
 end loop;
 return jsonb_build_object('cart_id',request_id,'quote',q,'orders',results);
end;$$;

create or replace function master_store_private.place_order(request_id uuid, product_key text, plan_number integer, qty integer, contact jsonb, method text, quoted_amount bigint)
returns public.master_store_orders language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); p public.master_store_plans; result public.master_store_orders; cost bigint;
begin
  if u is null then raise exception 'AUTH_REQUIRED'; end if;
  if qty is null or qty not between 1 and 5 or contact is null or coalesce(length(contact->>'name'),0) not between 1 and 80 or coalesce(length(contact->>'phone'),0) not between 5 and 30 or coalesce(length(contact->>'email'),0) not between 3 and 120 then raise exception 'INVALID_ORDER'; end if;
  if method is null or method not in ('wallet','InstaPay','Vodafone Cash','Taptap Send','CliQ','Sham Cash','PayPal','Barq','Binance / USDT','Zain Cash','Bank Transfer (Visa)') then raise exception 'INVALID_PAYMENT'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,0));
  select * into result from public.master_store_orders where id=request_id;
  if found then
    if result.user_id is distinct from u or result.product_id<>product_key or result.plan_index<>plan_number or result.quantity<>qty or result.payment<>method then raise exception 'REQUEST_CONFLICT'; end if;
    return result;
  end if;
  select * into p from public.master_store_plans where product_id=product_key and plan_index=plan_number and available;
  if not found or qty>p.max_quantity then raise exception 'PLAN_UNAVAILABLE'; end if;
  cost:=p.price_piasters*qty;
  if quoted_amount is null or quoted_amount<>cost then raise exception 'PRICE_CHANGED'; end if;
  if (select count(*) from public.master_store_orders where user_id=u and created_at>now()-interval '1 hour')>=20 then raise exception 'ORDER_LIMIT'; end if;
  if method='wallet' then
    insert into public.master_store_wallets(user_id) values(u) on conflict do nothing;
    update public.master_store_wallets set balance_piasters=balance_piasters-cost where user_id=u and balance_piasters>=cost;
    if not found then raise exception 'INSUFFICIENT_BALANCE'; end if;
  end if;
  insert into public.master_store_orders(id,user_id,product_id,plan_index,product,plan,duration,quantity,amount_piasters,customer,payment,status)
    values(request_id,u,product_key,plan_number,p.product_name,p.plan_name,p.duration,qty,cost,
      pg_catalog.jsonb_build_object('name',contact->>'name','phone',contact->>'phone','email',contact->>'email'),method,case when method='wallet' then 'processing' else 'pending_payment' end) returning * into result;
  if method='wallet' then insert into public.master_store_ledger(user_id,amount_piasters,kind,order_id) values(u,-cost,'purchase',request_id); end if;
  return result;
end;$$;

create or replace function master_store_private.request_topup(request_id uuid, amount bigint, method text, transfer_reference text)
returns public.master_store_topups language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); result public.master_store_topups;
begin
  if u is null then raise exception 'AUTH_REQUIRED'; end if;
  if amount is null or amount not between 5000 and 5000000 or transfer_reference is null or length(trim(transfer_reference)) not between 6 and 100 or method is null or method not in ('InstaPay','Vodafone Cash','Taptap Send','CliQ','Sham Cash','PayPal','Barq','Binance / USDT','Zain Cash','Bank Transfer (Visa)') then raise exception 'INVALID_TOPUP'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,0));
  select * into result from public.master_store_topups where (id=request_id or (user_id=u and payment=method and reference=trim(transfer_reference)));
  if found then
    if result.user_id<>u or result.amount_piasters<>amount or result.payment<>method or result.reference<>trim(transfer_reference) then raise exception 'REQUEST_CONFLICT'; end if;
    return result;
  end if;
  if (select count(*) from public.master_store_topups where user_id=u and status='pending')>=3 then raise exception 'PENDING_LIMIT'; end if;
  insert into public.master_store_topups(id,user_id,amount_piasters,payment,reference) values(request_id,u,amount,method,trim(transfer_reference)) returning * into result;
  return result;
end;$$;
