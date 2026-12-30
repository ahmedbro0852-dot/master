create function master_store_private.my_subscription_dates()
returns table(order_id uuid, starts_on date, ends_on date, warranty_ends_on date, perpetual boolean, lifecycle text, stars integer)
language sql stable security definer set search_path = '' as $$
 select o.id,s.starts_on,s.ends_on,s.warranty_ends_on,s.perpetual,s.lifecycle::text,b.stars::integer
 from public.master_store_orders o
 left join lateral (
   select sub.starts_on,sub.ends_on,sub.warranty_ends_on,sub.perpetual,sub.lifecycle
   from public.master_crm_subscriptions sub
   where sub.source_order_id=o.id and sub.payment_status='paid'
   order by sub.updated_at desc, sub.id limit 1
 ) s on true
 left join master_store_private.buyer_stars b on b.order_id=o.id
 where o.user_id=(select auth.uid()) and o.status='completed'
 order by o.created_at desc limit 100
$$;
revoke all on function master_store_private.my_subscription_dates() from public,anon;
grant execute on function master_store_private.my_subscription_dates() to authenticated;
create function public.ms_my_subscription_dates()
returns table(order_id uuid, starts_on date, ends_on date, warranty_ends_on date, perpetual boolean, lifecycle text, stars integer)
language sql stable security invoker set search_path = '' as $$
 select * from master_store_private.my_subscription_dates()
$$;
revoke all on function public.ms_my_subscription_dates() from public,anon;
grant execute on function public.ms_my_subscription_dates() to authenticated;
