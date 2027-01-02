-- Restore anon USAGE on master_store_private so public SECURITY INVOKER storefront
-- wrappers (quote_cart, guest_checkout, guest_receipt, record_funnel, ms_store_ops,
-- ms_shop_signals, bot tracking) work for unauthenticated visitors while keeping all
-- private tables and admin/worker functions inaccessible to anon.
revoke all on all tables in schema master_store_private from public, anon;
revoke all on all sequences in schema master_store_private from public, anon;
revoke all on function master_store_private.mark_restock() from public, anon, authenticated;
grant usage on schema master_store_private to anon;

-- Extend storefront funnel to record WhatsApp direct order/contact clicks cleanly.
alter table public.master_store_funnel_daily
  drop constraint if exists master_store_funnel_daily_stage_check;

alter table public.master_store_funnel_daily
  add constraint master_store_funnel_daily_stage_check
  check (stage in ('product_view','plan_choice','cart_ready','order_submit','order_recorded','whatsapp_click'));

create or replace function master_store_private.record_funnel(event_stage text)
returns void language sql security definer set search_path = '' as $$
  insert into public.master_store_funnel_daily(day, stage, visits)
  select (pg_catalog.now() at time zone 'Africa/Cairo')::date, event_stage, 1
  where event_stage in ('product_view','plan_choice','cart_ready','order_submit','order_recorded','whatsapp_click')
  on conflict (day, stage) do update
    set visits = public.master_store_funnel_daily.visits + 1;
$$;
revoke all on function master_store_private.record_funnel(text) from public, anon, authenticated;
grant execute on function master_store_private.record_funnel(text) to anon, authenticated;

-- Defense-in-depth verification inside migration.
do $$
begin
  if not has_schema_privilege('anon', 'master_store_private', 'USAGE') then
    raise exception 'ANON_SCHEMA_USAGE_MISSING';
  end if;
  if exists (
    select 1 from information_schema.role_table_grants
    where grantee in ('anon', 'PUBLIC') and table_schema = 'master_store_private'
  ) then
    raise exception 'UNSAFE_ANON_PRIVATE_TABLE_GRANT';
  end if;
  if has_function_privilege('anon', 'master_store_private.wa_worker(text,jsonb)', 'EXECUTE') then
    raise exception 'UNSAFE_ANON_WA_WORKER_GRANT';
  end if;
end $$;
