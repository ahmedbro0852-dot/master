-- Apply with the storefront release. Preserve any later admin price edits.
update public.master_store_plans
set price_piasters = case plan_index when 1 then 120000 when 2 then 50000 end,
    admin_overridden = true
where product_id = 'elevenlabs'
  and ((plan_index = 1 and price_piasters = 110000)
    or (plan_index = 2 and price_piasters = 45000));
