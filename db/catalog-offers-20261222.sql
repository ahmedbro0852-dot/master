begin;

-- Existing Adobe CC 3-month plan is already EGP 550; leave it unchanged.
update public.master_store_plans
set plan_name = 'Claude Pro — شهر — جاهز أو على إيميلك', price_piasters = 130000, admin_overridden = true, updated_at = now()
where product_id = 'claude-pro' and plan_index = 0;

-- New distinct offers; keep existing indices and other tiers intact.
insert into public.master_store_plans
  (product_id, plan_index, product_name, plan_name, duration, price_piasters, available, max_quantity, admin_overridden)
values
  ('google-ai-plus', 2, 'Google AI Plus', 'Gemini Plus — حساب جاهز — 12 شهر', '12 شهر', 29000, true, 5, true),
  ('claude-pro', 1, 'Claude Pro', 'Claude Pro — حساب جاهز — 7 أيام', '7 أيام', 45600, true, 5, true),
  ('kling', 3, 'Kling AI', 'Standard — شهر — 725–850 كريديت', '1 شهر', 45600, false, 5, true),
  ('veo-ultra-x20', 0, 'Veo 4 Ultra X20', 'Ultra X20 — 25,000 Shared Credits — شهر', '1 شهر', 154000, true, 5, true)
on conflict (product_id, plan_index) do nothing;

commit;
