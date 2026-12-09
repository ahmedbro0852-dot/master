create table public.smm_service_requests (
 id uuid primary key default gen_random_uuid(),
 guest_hash text not null,
 kind text not null check(kind in ('support','refill','topup')),
 related_order uuid references public.smm_orders(id),
 amount_cents integer check(amount_cents>0),
 note text not null default '' check(length(note)<=1200),
 response text not null default '' check(length(response)<=1200),
 state text not null default 'pending' check(state in ('pending','reviewed','closed')),
 created_at timestamptz not null default now(),
 check ((kind='topup')=(amount_cents is not null)),
 check (kind<>'refill' or related_order is not null)
);
create index smm_service_requests_guest_history on public.smm_service_requests(guest_hash,created_at desc);
create unique index smm_one_open_refill on public.smm_service_requests(guest_hash,related_order) where kind='refill' and state<>'closed';
alter table public.smm_service_requests enable row level security;
revoke all on public.smm_service_requests from anon,authenticated;
grant select on public.smm_service_requests to authenticated;
grant update(state,response) on public.smm_service_requests to authenticated;
create policy smm_service_requests_admin_read on public.smm_service_requests for select to authenticated using(exists(select 1 from public.smm_admins));
create policy smm_service_requests_admin_update on public.smm_service_requests for update to authenticated using(exists(select 1 from public.smm_admins)) with check(exists(select 1 from public.smm_admins));
create function smm_private.service_requests(p_secret text,p_guest text,p_kind text default null,p_order uuid default null,p_amount integer default null,p_note text default '',p_customer uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $f$
declare g text; new_id uuid;
begin
 if p_secret is null or p_guest is null or p_secret !~ '^[a-f0-9]{64}$' or p_guest !~ '^[a-f0-9]{64}$'
 or not exists(select 1 from smm_private.guest_gateway where secret_hash=encode(sha256(convert_to(p_secret,'UTF8')),'hex'))
 then raise exception 'Invalid gateway' using errcode='42501'; end if;
 g:=encode(sha256(convert_to(p_guest,'UTF8')),'hex');
 if p_kind is not null then
  if p_order is not null and not exists(select 1 from public.smm_orders where id=p_order and (guest_hash=g or customer=p_customer))
  then raise exception 'Order is not visible' using errcode='42501'; end if;
  if p_kind='refill' and exists(select 1 from public.smm_service_requests where guest_hash=g and related_order=p_order and kind='refill' and state<>'closed')
  then raise exception 'Refill already requested' using errcode='23505'; end if;
  insert into public.smm_service_requests(guest_hash,kind,related_order,amount_cents,note)
  values(g,p_kind,p_order,p_amount,coalesce(p_note,'')) returning id into new_id;
 end if;
 return coalesce((
  select jsonb_agg(q) from (
   select id,kind,related_order,amount_cents,note,response,state,created_at
   from public.smm_service_requests
   where guest_hash=g and (new_id is null or id=new_id)
   order by created_at desc limit 50
  ) q
 ),'[]'::jsonb);
end $f$;
revoke all on function smm_private.service_requests(text,text,text,uuid,integer,text,uuid) from public,anon,authenticated;
grant execute on function smm_private.service_requests(text,text,text,uuid,integer,text,uuid) to anon;
create function public.smm_service_requests_gateway(p_secret text,p_guest text,p_kind text default null,p_order uuid default null,p_amount integer default null,p_note text default '',p_customer uuid default null)
returns jsonb language sql security invoker set search_path='' as $f$
select smm_private.service_requests(p_secret,p_guest,p_kind,p_order,p_amount,p_note,p_customer)
$f$;
revoke all on function public.smm_service_requests_gateway(text,text,text,uuid,integer,text,uuid) from public,anon,authenticated;
grant execute on function public.smm_service_requests_gateway(text,text,text,uuid,integer,text,uuid) to anon;
