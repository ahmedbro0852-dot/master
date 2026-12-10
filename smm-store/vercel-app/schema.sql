create table public.smm_admins (user_id uuid primary key references auth.users(id) on delete cascade);
create table public.smm_catalog (
 id integer primary key check(id>0), platform text not null, label text not null, price_units bigint not null check(price_units>0),
 minimum integer not null check(minimum>0), maximum integer not null check(maximum>=minimum), active boolean not null default true, refill_terms jsonb
);
create table public.smm_orders (
 id uuid primary key, customer uuid not null default auth.uid() references auth.users(id), service_id integer not null references public.smm_catalog(id),
 quantity integer not null check(quantity>0), target text not null check(target like 'https://%' and length(target)<=1000),
 price_units bigint not null check(price_units>0), state text not null default 'pending' check(state in ('pending','confirmed','sent','completed','canceled')),
 created_at timestamptz not null default now(), due_at timestamptz
);
create index smm_orders_customer_created on public.smm_orders(customer,created_at desc);
create table public.smm_provider (id integer primary key check(id in (1,2)), encrypted_key text not null);
alter table public.smm_admins enable row level security;
alter table public.smm_catalog enable row level security;
alter table public.smm_orders enable row level security;
alter table public.smm_provider enable row level security;
revoke all on public.smm_admins,public.smm_catalog,public.smm_orders,public.smm_provider from anon,authenticated;
grant select on public.smm_admins to authenticated;
grant select on public.smm_catalog to anon,authenticated;
grant insert,update on public.smm_catalog to authenticated;
grant select on public.smm_orders to authenticated;
grant insert(id,service_id,quantity,target),update(state,due_at) on public.smm_orders to authenticated;
grant select,insert,update on public.smm_provider to authenticated;
create policy smm_admin_self on public.smm_admins for select to authenticated using(user_id=(select auth.uid()));
create policy smm_catalog_read on public.smm_catalog for select to anon,authenticated using(true);
create policy smm_catalog_insert on public.smm_catalog for insert to authenticated with check(exists(select 1 from public.smm_admins));
create policy smm_catalog_update on public.smm_catalog for update to authenticated using(exists(select 1 from public.smm_admins)) with check(exists(select 1 from public.smm_admins));
create policy smm_order_read on public.smm_orders for select to authenticated using(customer=(select auth.uid()) or exists(select 1 from public.smm_admins));
create policy smm_order_insert on public.smm_orders for insert to authenticated with check(customer=(select auth.uid()));
create policy smm_order_admin_update on public.smm_orders for update to authenticated using(exists(select 1 from public.smm_admins)) with check(exists(select 1 from public.smm_admins));
create policy smm_provider_read on public.smm_provider for select to authenticated using(exists(select 1 from public.smm_admins));
create policy smm_provider_insert on public.smm_provider for insert to authenticated with check(exists(select 1 from public.smm_admins));
create policy smm_provider_update on public.smm_provider for update to authenticated using(exists(select 1 from public.smm_admins)) with check(exists(select 1 from public.smm_admins));
create function public.smm_quote_order() returns trigger language plpgsql security invoker set search_path='' as $body$
declare service public.smm_catalog%rowtype;
begin
 select * into service from public.smm_catalog where id=new.service_id and active;
 if not found or new.quantity not between service.minimum and service.maximum then raise exception 'Invalid service or quantity' using errcode='22023'; end if;
 new.price_units:=ceil(service.price_units::numeric*new.quantity/1000);
 return new;
end $body$;
create trigger smm_quote_order before insert on public.smm_orders for each row execute function public.smm_quote_order();
create function public.smm_replace_catalog(services jsonb, credential text default null) returns integer language plpgsql security invoker set search_path='' as $body$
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
revoke execute on function public.smm_quote_order(),public.smm_replace_catalog(jsonb,text) from public,anon,authenticated;
grant execute on function public.smm_quote_order(),public.smm_replace_catalog(jsonb,text) to authenticated;
create function public.smm_sync_trendsphere_catalog(services jsonb) returns integer language plpgsql security invoker set search_path='' as $body$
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
