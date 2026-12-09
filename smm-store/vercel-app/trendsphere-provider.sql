alter table public.smm_provider
  drop constraint smm_provider_id_check,
  add constraint smm_provider_id_check check (id in (1, 2));
