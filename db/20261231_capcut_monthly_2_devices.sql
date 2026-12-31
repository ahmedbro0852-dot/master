-- Reopen only the existing monthly ready-account tier. Preserve other IDs and historical prices.
update public.master_store_plans
set plan_name='شهر — حوالي 500 كريدت (جهازين)', duration='1 شهر',
    price_piasters=18000, previous_price_piasters=null, available=true,
    admin_overridden=true, updated_at=now()
where product_id='capcut-pro' and plan_index=1 and plan_name='شهر'
  and price_piasters=20000 and not available
returning product_id,plan_index,plan_name,price_piasters,available;
