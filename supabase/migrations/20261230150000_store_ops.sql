create table master_store_private.ms_stock(
 sku bigint primary key, title text not null, cost bigint not null, units int not null, seen timestamptz not null default now()
);
create table master_store_private.ms_links(
 product text, tier int, sku bigint unique not null, title text not null, plan_name text not null, term text, ceiling bigint not null, floor_price bigint not null,
 since timestamptz not null default now(), primary key(product,tier)
);
create table master_store_private.ms_jobs(
 oid uuid primary key references public.master_store_orders(id), sku bigint, phase text not null check(phase in ('buying','review','sent')), reason text,
 ref text unique, sealed text, changed timestamptz not null default now()
);
revoke all on master_store_private.ms_stock,master_store_private.ms_links,master_store_private.ms_jobs from public,anon,authenticated;
create function master_store_private.store_ops(op text, args jsonb, worker text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); o public.master_store_orders; l master_store_private.ms_links; s master_store_private.ms_stock; p public.master_store_plans; j master_store_private.ms_jobs; k text; target uuid; batch jsonb;
begin
 if op='stock' then
  return coalesce((select jsonb_agg(jsonb_build_object('product_id',m.product,'plan_index',m.tier,'units',case when a.seen>now()-interval '6 minutes' and a.title=m.title and a.cost<=m.ceiling and a.cost>0 then a.units else 0 end))
   from master_store_private.ms_links m left join master_store_private.ms_stock a on a.sku=m.sku),'[]');
 end if;
 if op in ('panel','link','unlink') then
  if u is null or not exists(select 1 from public.master_store_admins where user_id=u) then raise exception 'ADMIN_REQUIRED';end if;
  if op='panel' then return jsonb_build_object(
   'products',coalesce((select jsonb_agg(a order by a.title) from master_store_private.ms_stock a),'[]'),
   'links',coalesce((select jsonb_agg(m) from master_store_private.ms_links m),'[]'),
   'jobs',coalesce((select jsonb_agg(t) from (select x.id,x.product,x.plan,x.created_at,coalesce(y.phase,'manual') phase,y.reason
    from public.master_store_orders x left join master_store_private.ms_jobs y on y.oid=x.id where x.status='processing' order by x.created_at desc limit 100)t),'[]'));end if;
  if op='unlink' then delete from master_store_private.ms_links where product=args->>'product' and tier=(args->>'tier')::int;return 'true';end if;
  select * into p from public.master_store_plans where product_id=args->>'product' and plan_index=(args->>'tier')::int and available;
  if not found or p.product_id in ('capcut-pro','gamma-plus') then raise exception 'PLAN_INVALID';end if;
  select * into s from master_store_private.ms_stock where sku=(args->>'sku')::bigint and sku<>46 and seen>now()-interval '6 minutes' and units>0 and cost>0;
  if not found or s.title is distinct from args->>'title' or s.cost is distinct from (args->>'cost')::bigint then raise exception 'STALE';end if;
  insert into master_store_private.ms_links(product,tier,sku,title,plan_name,term,ceiling,floor_price)
  values(p.product_id,p.plan_index,s.sku,s.title,p.plan_name,p.duration,s.cost,(args->>'floor')::bigint);
  if (args->>'floor')::bigint not between 1 and p.price_piasters then raise exception 'INVALID_FLOOR';end if;
  return 'true';
 end if;
 if op='read' then
  if u is null then raise exception 'AUTH_REQUIRED';end if;
  select z.* into j from master_store_private.ms_jobs z join public.master_store_orders x on z.oid=x.id where z.oid=(args->>'id')::uuid and x.user_id=u and x.status='completed' and z.phase='sent';
  if found then return jsonb_build_object('status','delivered','blob',j.sealed);end if;
  return '{"status":"review"}';
 end if;
 if worker is null or length(worker)<>64 then raise exception 'DENIED';end if;
 select decrypted_secret into k from vault.decrypted_secrets where name='ms_store_worker_1230';
 if k is null or worker<>k then raise exception 'DENIED';end if;
 if op='sync' then
  if jsonb_array_length(args->'rows')<1 then raise exception 'INVALID_FEED';end if;
  update master_store_private.ms_stock set units=0;
  insert into master_store_private.ms_stock(sku,title,cost,units)
   select a.sku,a.title,a.cost,a.units from jsonb_to_recordset(args->'rows') a(sku bigint,title text,cost bigint,units int) where a.sku>0 and a.sku<>46 and a.cost>0 and a.units>=0
   on conflict(sku) do update set title=excluded.title,cost=excluded.cost,units=excluded.units,seen=now();
  return 'true';
 end if;
 if op='next' then
  update master_store_private.ms_jobs set phase='review',reason='timeout' where phase='buying' and changed<now()-interval '3 minutes';
  select x.id into target from public.master_store_orders x join master_store_private.ms_links m on x.product_id=m.product and x.plan_index=m.tier and x.created_at>=m.since
   where x.status='processing' and x.user_id is not null and x.payment in ('wallet','Binance / USDT') and not exists(select 1 from master_store_private.ms_jobs z where z.oid=x.id)
   order by x.created_at limit 1;
  return jsonb_build_object('id',target);
 end if;
 target:=(args->>'id')::uuid;
 select * into o from public.master_store_orders where id=target for update;
 if not found or o.user_id is null or (u is not null and o.user_id<>u) then return '{"status":"review"}';end if;
 select * into j from master_store_private.ms_jobs where oid=target for update;
 if op='fail' then
  update master_store_private.ms_jobs set phase='review',reason=left(args->>'reason',80),changed=now() where oid=target and phase='buying';return '{"status":"review"}';
 elsif op='finish' then
  if j.phase is distinct from 'buying' or o.status<>'processing' or coalesce(length(args->>'blob'),0)<32 or coalesce(length(args->>'ref'),0)<1 then return '{"status":"review"}';end if;
  update master_store_private.ms_jobs set phase='sent',sealed=args->>'blob',ref=args->>'ref',changed=now() where oid=target;
  update public.master_store_orders set status='completed' where id=target;
  return '{"status":"delivered"}';
 end if;
 if op is distinct from 'claim' or j.oid is not null or o.status<>'processing' then return '{"status":"review"}';end if;
 select * into l from master_store_private.ms_links where product=o.product_id and tier=o.plan_index and since<=o.created_at for share;
 if not found then return '{"status":"manual"}';end if;
 if o.payment is null or not ((o.payment='wallet' and exists(select 1 from public.master_store_ledger where order_id=o.id and user_id=o.user_id and kind='purchase' and amount_piasters=-o.amount_piasters) and not exists(select 1 from public.master_store_ledger where order_id=o.id and kind='refund')) or
 (o.payment='Binance / USDT' and exists(select 1 from master_store_private.cart_pay_receipts r join public.master_store_carts c on r.cart=c.id where r.cart=o.cart_id and c.user_id=o.user_id and r.amount=(c.quote->>'amount_piasters')::bigint))) then
  insert into master_store_private.ms_jobs(oid,phase,reason) values(o.id,'review','payment');return '{"status":"review"}';
 end if;
 select * into s from master_store_private.ms_stock where sku=l.sku for update;
 if not found or s.units<o.quantity or s.cost>l.ceiling or s.title<>l.title or s.seen<now()-interval '6 minutes' or o.plan<>l.plan_name or o.duration is distinct from l.term or o.amount_piasters<l.floor_price*o.quantity or o.quantity<>1 or not exists(select 1 from public.master_store_plans where product_id=l.product and plan_index=l.tier and available and plan_name=l.plan_name and duration is not distinct from l.term) then
  insert into master_store_private.ms_jobs(oid,sku,phase,reason) values(o.id,l.sku,'review','terms_or_stock');return '{"status":"review"}';
 end if;
 insert into master_store_private.ms_jobs(oid,sku,phase) values(o.id,l.sku,'buying');
 update master_store_private.ms_stock set units=units-o.quantity where sku=l.sku;
 return jsonb_build_object('status','purchase','sku',l.sku,'title',l.title,'ceiling',l.ceiling,'quantity',o.quantity);
end $$;
create function public.ms_store_ops(op text,args jsonb default '{}',worker text default null)
returns jsonb language sql security invoker set search_path='' as $$select master_store_private.store_ops(op,args,worker)$$;
revoke all on function public.ms_store_ops(text,jsonb,text),master_store_private.store_ops(text,jsonb,text) from public;
grant execute on function public.ms_store_ops(text,jsonb,text),master_store_private.store_ops(text,jsonb,text) to authenticated,anon;
create function master_store_private.guard_linked_stock() returns trigger language plpgsql security definer set search_path='' as $$
declare l master_store_private.ms_links;
begin
 select * into l from master_store_private.ms_links where product=new.product_id and tier=new.plan_index;
 if found and not exists(select 1 from master_store_private.ms_stock s where s.sku=l.sku and s.title=l.title and s.units>=new.quantity and s.cost<=l.ceiling and s.seen>now()-interval '6 minutes') then raise exception 'PLAN_UNAVAILABLE';end if;
 return new;
end $$;
revoke all on function master_store_private.guard_linked_stock() from public,anon,authenticated;
create trigger guard_linked_stock before insert on public.master_store_orders for each row execute function master_store_private.guard_linked_stock();
create function master_store_private.run_supplier_queue() returns void language plpgsql security definer set search_path='' as $$
declare stamp text:=floor(extract(epoch from now()))::bigint::text; sig text;
begin
 if not exists(select 1 from master_store_private.ms_links) then return;end if;
 select encode(extensions.hmac('store-ops:'||stamp,decrypted_secret,'sha256'),'hex') into sig from vault.decrypted_secrets where name='ms_store_worker_1230';
 perform net.http_post(url:='https://master-pi-six.vercel.app/api/toolorax-fulfill',body:=jsonb_build_object('mode','worker','stamp',stamp),headers:=jsonb_build_object('Content-Type','application/json','x-store-job',sig),timeout_milliseconds:=55000);
end $$;
revoke all on function master_store_private.run_supplier_queue() from public,anon,authenticated;
select cron.schedule('master-store-paid-queue-v1','* * * * *','select master_store_private.run_supplier_queue()');
