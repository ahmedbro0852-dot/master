create table master_store_private.paid_bot_tracking (
  cart_id uuid primary key references public.master_store_carts(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null
);
alter table master_store_private.paid_bot_tracking enable row level security;
revoke all on master_store_private.paid_bot_tracking from public,anon,authenticated;
create function master_store_private.issue_paid_bot_tracking(p_cart uuid,p_token uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_token text;
begin
  if p_cart is null or not exists (
    select 1 from public.master_store_carts c
    join master_store_private.cart_pay_receipts r on r.cart=c.id
    where c.id=p_cart and r.paid_at is not null and r.amount=(c.quote->>'amount_piasters')::bigint
    and ((c.user_id is not null and c.user_id=auth.uid()) or (c.user_id is null and p_token is not null and c.guest_token_hash=encode(sha256(convert_to(p_token::text,'UTF8')),'hex')))
  ) then return jsonb_build_object('result','unavailable'); end if;
  v_token:=replace(gen_random_uuid()::text,'-','');
  insert into master_store_private.paid_bot_tracking(cart_id,token_hash,expires_at)
  values (p_cart,encode(sha256(convert_to(v_token,'UTF8')),'hex'),now()+interval '7 days')
  on conflict(cart_id) do update set token_hash=excluded.token_hash,expires_at=excluded.expires_at;
  return jsonb_build_object('result','ok','token',v_token);
end $$;
create function master_store_private.read_paid_bot_tracking(p_code text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_cart uuid; v_items jsonb; v_amount bigint;
begin
  if p_code is null or p_code !~ '^[a-f0-9]{32}$' then return jsonb_build_object('result','unavailable');end if;
  select t.cart_id,r.amount into v_cart,v_amount from master_store_private.paid_bot_tracking t
  join master_store_private.cart_pay_receipts r on r.cart=t.cart_id
  where t.token_hash=encode(sha256(convert_to(p_code,'UTF8')),'hex') and t.expires_at>now()
    and r.paid_at is not null;
  if v_cart is null then return jsonb_build_object('result','unavailable');end if;
  select jsonb_agg(jsonb_build_object('product',left(o.product,100),'plan',left(o.plan,100),'quantity',o.quantity,'status',o.status) order by o.id)
  into v_items from public.master_store_orders o where o.cart_id=v_cart;
  if v_items is null then return jsonb_build_object('result','unavailable');end if;
  return jsonb_build_object('result','ok','cart',v_cart,'amount_piasters',v_amount,'items',v_items);
end $$;
create function public.ms_issue_paid_bot_tracking(p_cart uuid,p_token uuid default null)
returns jsonb language sql security invoker set search_path='' as $$select master_store_private.issue_paid_bot_tracking(p_cart,p_token)$$;
create function public.ms_read_paid_bot_tracking(p_code text)
returns jsonb language sql stable security invoker set search_path='' as $$select master_store_private.read_paid_bot_tracking(p_code)$$;
revoke all on function master_store_private.issue_paid_bot_tracking(uuid,uuid),master_store_private.read_paid_bot_tracking(text),public.ms_issue_paid_bot_tracking(uuid,uuid),public.ms_read_paid_bot_tracking(text) from public,anon,authenticated;
grant execute on function master_store_private.issue_paid_bot_tracking(uuid,uuid),master_store_private.read_paid_bot_tracking(text),public.ms_issue_paid_bot_tracking(uuid,uuid),public.ms_read_paid_bot_tracking(text) to anon,authenticated;
