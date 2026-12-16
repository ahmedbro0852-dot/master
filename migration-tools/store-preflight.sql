-- MASTER STORE: read-only inventory and financial reconciliation.
-- Run on each project before and after migration; do not export personal records here.
begin transaction read only;
select current_database() as database_name, current_setting('server_version') as server_version;
select schemaname,tablename,rowsecurity
from pg_tables
where (schemaname='public' and (tablename like 'master_store_%' or tablename like 'master_crm_%'))
or schemaname in ('master_store_private','master_delivery_private','master_order_guard','wallet_private')
order by schemaname,tablename;
select n.nspname as schema_name,p.proname as function_name,pg_get_function_identity_arguments(p.oid) as arguments
from pg_proc p join pg_namespace n on p.pronamespace=n.oid
where n.nspname in ('master_store_private','master_delivery_private')
or (n.nspname='public' and (p.proname like 'master_store_%' or p.proname like 'master_crm_%' or p.proname='master_delivery'))
order by 1,2,3;
select count(*) as auth_users from auth.users;
-- Exact counts and sums, no personal data or secrets.
do $$
declare r record; total bigint; sum_value numeric;
begin
 for r in select schemaname,tablename from pg_tables
 where (schemaname='public' and (tablename like 'master_store_%' or tablename like 'master_crm_%'))
 or schemaname in ('master_store_private','master_delivery_private','master_order_guard','wallet_private')
 order by schemaname,tablename loop
 execute format('select count(*) from %I.%I',r.schemaname,r.tablename) into total;
 raise notice 'ROW_COUNT %.% = %',r.schemaname,r.tablename,total;
 end loop;
 if to_regclass('public.master_store_wallets') is not null then
 execute 'select coalesce(sum(balance_piasters),0) from public.master_store_wallets' into sum_value;
 raise notice 'WEBSITE_WALLET_TOTAL_PIASTERS = %',sum_value;
 end if;
 if to_regclass('public.master_store_orders') is not null then
 execute 'select coalesce(sum(amount_piasters),0) from public.master_store_orders' into sum_value;
 raise notice 'WEBSITE_ORDERS_TOTAL_PIASTERS = %',sum_value;
 end if;
end $$;
select schemaname,tablename,policyname,roles,cmd
from pg_policies
where (schemaname='public' and (tablename like 'master_store_%' or tablename like 'master_crm_%'))
or schemaname in ('master_store_private','master_delivery_private')
order by 1,2,3;
rollback;
