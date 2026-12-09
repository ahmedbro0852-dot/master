alter table public.smm_orders alter column customer drop not null;
alter table public.smm_orders add column guest_hash text;
alter table public.smm_orders add constraint smm_order_identity check ((customer is not null) <> (guest_hash is not null));
create index smm_guest_order_history on public.smm_orders(guest_hash,created_at desc) where guest_hash is not null;
create schema if not exists smm_private;
create table smm_private.guest_gateway (secret_hash text primary key);
revoke all on schema smm_private from public,anon,authenticated;
revoke all on smm_private.guest_gateway from public,anon,authenticated;
create function smm_private.guest_orders(p_secret text,p_guest text,p_id uuid default null,p_service integer default null,p_quantity integer default null,p_target text default null)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare g text;
begin
 if p_secret is null or p_guest is null or p_secret !~ '^[a-f0-9]{64}$' or p_guest !~ '^[a-f0-9]{64}$'
 or not exists(select 1 from smm_private.guest_gateway where secret_hash=encode(sha256(convert_to(p_secret,'UTF8')),'hex'))
 then raise exception 'Invalid gateway' using errcode='42501'; end if;
 g:=encode(sha256(convert_to(p_guest,'UTF8')),'hex');
 if p_id is not null then
  insert into public.smm_orders(id,customer,guest_hash,service_id,quantity,target)
  values(p_id,null,g,p_service,p_quantity,p_target) on conflict(id) do nothing;
 end if;
 return coalesce((
   select jsonb_agg(rows) from (
    select o.id,o.service_id,o.quantity,o.price_units,o.state,o.created_at,o.due_at,
    jsonb_build_object('platform',s.platform,'label',s.label) as smm_catalog
    from public.smm_orders o join public.smm_catalog s on s.id=o.service_id
    where o.guest_hash=g and (p_id is null or o.id=p_id)
    order by o.created_at desc limit 50
   ) rows
 ), '[]'::jsonb);
end $f$;
revoke all on function smm_private.guest_orders(text,text,uuid,integer,integer,text) from public,anon,authenticated;
grant usage on schema smm_private to anon;
grant execute on function smm_private.guest_orders(text,text,uuid,integer,integer,text) to anon;
create function public.smm_guest_orders(p_secret text,p_guest text,p_id uuid default null,p_service integer default null,p_quantity integer default null,p_target text default null)
returns jsonb language sql security invoker set search_path='' as $f$
select smm_private.guest_orders(p_secret,p_guest,p_id,p_service,p_quantity,p_target)
$f$;
revoke all on function public.smm_guest_orders(text,text,uuid,integer,integer,text) from public,anon,authenticated;
grant execute on function public.smm_guest_orders(text,text,uuid,integer,integer,text) to anon;
