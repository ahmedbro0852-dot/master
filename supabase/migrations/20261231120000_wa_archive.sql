-- A cursor means "asked the paired phone", never "the whole conversation was received".
create table master_store_private.wa_history_cursor(
 phone text primary key references master_store_private.wa_contacts(phone) on delete cascade,
 anchor uuid not null, asked_at timestamptz not null default now(), attempts int not null default 1,
 status text not null default 'requested'
);
alter table master_store_private.wa_history_cursor enable row level security;
revoke all on master_store_private.wa_history_cursor from public,anon,authenticated;
create index if not exists wa_archive_seek on master_store_private.wa_messages(phone,created_at,id) where channel='baileys';
alter function master_store_private.wa_worker(text,jsonb) rename to wa_worker_before_archive;
create function master_store_private.wa_worker(op text,args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare a record; result jsonb;
begin
 if op='archive_next' then
   if not exists(select from master_store_private.wa_worker_heartbeat where worker_id=args->>'worker_id'
    and connection_state='connected' and phone_number=args->>'self' and updated_at>now()-interval '2 minutes')
    then return '{}'; end if;
   if not pg_try_advisory_xact_lock(90765123) then return '{}'; end if;
   select w.phone,m.id,m.external_id,m.direction,m.created_at,m.metadata->>'remote_jid' jid into a
   from master_store_private.wa_contacts w
   cross join lateral (
     select id,external_id,direction,created_at,metadata from master_store_private.wa_messages
     where phone=w.phone and channel='baileys' and length(external_id)>0
       and coalesce(metadata->>'remote_jid','') ~ '^[0-9]+(:[0-9]+)?@(lid|s\.whatsapp\.net)$'
     order by created_at,id limit 1
   ) m
   left join master_store_private.wa_history_cursor h on h.phone=w.phone
   where w.phone<>args->>'self' and (h.phone is null or h.anchor<>m.id or
    (h.attempts<2 and h.asked_at<now()-interval '20 minutes'))
   and (h.phone is null or h.asked_at<now()-interval '15 seconds')
   order by h.asked_at nulls first,w.phone limit 1;
   if not found then return '{}';end if;
   insert into master_store_private.wa_history_cursor as c(phone,anchor) values(a.phone,a.id)
    on conflict(phone) do update set anchor=excluded.anchor,asked_at=now(),status='requested',
    attempts=case when c.anchor=excluded.anchor then c.attempts+1 else 1 end;
   return jsonb_build_object('phone',a.phone,'anchor',a.id,'remoteJid',a.jid,'id',a.external_id,
     'fromMe',a.direction='outbound','ts',floor(extract(epoch from a.created_at))*1000);
 elsif op='archive_result' then
   update master_store_private.wa_history_cursor set status=case when args->>'ok'='true' then 'submitted' else 'failed' end
   where phone=args->>'phone' and anchor=(args->>'anchor')::uuid;
   return '{}';
 end if;
 result:=master_store_private.wa_worker_before_archive(op,args);
 if op='import_history' then
   -- A historic refusal must not be treated as permission to contact an old lead.
   update master_store_private.wa_contacts c set opt_out=true,opt_out_at=now(),opt_out_reason='history_stop'
   where not c.opt_out and c.phone in (
     select master_store_private.wa_normalize_phone(x->>'phone') from jsonb_array_elements(args->'messages') x
     where x->>'direction'='inbound' and x#>>'{metadata,history_stop}'='true'
   );
 end if;
 return result;
end $$;
revoke all on function master_store_private.wa_worker(text,jsonb) from public,anon,authenticated;
grant execute on function master_store_private.wa_worker(text,jsonb) to service_role;
