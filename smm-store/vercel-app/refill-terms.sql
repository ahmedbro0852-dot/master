alter table public.smm_catalog add column if not exists refill_terms jsonb;
create or replace function public.smm_replace_catalog(services jsonb, credential text default null) returns integer language plpgsql security invoker set search_path='' as $body$
declare count_services integer;
begin
 if not exists(select 1 from public.smm_admins) then raise exception 'Owner access required' using errcode='42501'; end if;
 count_services:=jsonb_array_length(services);
 if count_services not between 1 and 10000 or exists (select 1 from jsonb_to_recordset(services) as t(id integer) where id is null or id not between 1 and 99999999) then raise exception 'Invalid catalog' using errcode='22023'; end if;
 update public.smm_catalog set active=false where active and id<100000000;
 insert into public.smm_catalog(id,platform,label,price_units,minimum,maximum,refill_terms,active)
 select id,platform,label,price_units,minimum,maximum,refill_terms,true from jsonb_to_recordset(services) as t(id integer,platform text,label text,price_units bigint,minimum integer,maximum integer,refill_terms jsonb)
 on conflict(id) do update set platform=excluded.platform,label=excluded.label,price_units=excluded.price_units,minimum=excluded.minimum,maximum=excluded.maximum,refill_terms=coalesce(excluded.refill_terms,smm_catalog.refill_terms),active=true;
 if credential is not null then
  insert into public.smm_provider(id,encrypted_key) values (1,credential) on conflict(id) do update set encrypted_key=excluded.encrypted_key;
 end if;
 return count_services;
end $body$;
create or replace function public.smm_sync_trendsphere_catalog(services jsonb) returns integer language plpgsql security invoker set search_path='' as $body$
declare count_services integer;
begin
 if not exists(select 1 from public.smm_admins) then raise exception 'Owner access required' using errcode='42501'; end if;
 count_services:=jsonb_array_length(services);
 if count_services not between 1 and 10000 or exists (select 1 from jsonb_to_recordset(services) as t(id integer) where id is null or id not between 100000001 and 199999999) then raise exception 'Invalid catalog' using errcode='22023'; end if;
 update public.smm_catalog set active=false where active and id between 100000001 and 199999999;
 insert into public.smm_catalog(id,platform,label,price_units,minimum,maximum,refill_terms,active)
 select id,platform,label,price_units,minimum,maximum,refill_terms,true from jsonb_to_recordset(services) as t(id integer,platform text,label text,price_units bigint,minimum integer,maximum integer,refill_terms jsonb)
 on conflict(id) do update set platform=excluded.platform,label=excluded.label,price_units=excluded.price_units,minimum=excluded.minimum,maximum=excluded.maximum,refill_terms=coalesce(excluded.refill_terms,smm_catalog.refill_terms),active=true;
 return count_services;
end $body$;
revoke execute on function public.smm_sync_trendsphere_catalog(jsonb) from public,anon,authenticated;
grant execute on function public.smm_sync_trendsphere_catalog(jsonb) to authenticated;
