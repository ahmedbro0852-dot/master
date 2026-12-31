-- Read the CRM's canonical subscription rows; website orders already sync into it.
create function public.ms_wa_register() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select 1 from public.master_store_admins where user_id=auth.uid()) then raise exception 'ADMIN_REQUIRED'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object(
  'id',s.id,'ref',s.reference,'date',s.ordered_on,'name',c.name,'phone',c.phone,'product',s.product,
  'plan',s.plan,'qty',s.quantity,'amount',s.amount_piasters,'payment',s.payment_status,'status',s.lifecycle,
  'end',s.ends_on,'source',case when s.source='manual' and s.reference like 'WA-%' then 'whatsapp' else s.source end
 ) order by s.ordered_on desc,s.created_at desc) from public.master_crm_subscriptions s
 join public.master_crm_contacts c on c.id=s.contact_id),'[]'::jsonb);
end $$;
revoke all on function public.ms_wa_register() from public,anon;
grant execute on function public.ms_wa_register() to authenticated;

-- A live operator response clears an automatic handoff only. Never undo an admin pause.
create function master_store_private.wa_operator_turn() returns trigger
language plpgsql security definer set search_path='' as $$
declare last_handoff timestamptz;
begin
 if new.direction<>'outbound' or new.reply_mode is distinct from 'human' then return new; end if;
 if new.provider='history_sync' and new.metadata->>'manual_from_phone'='true' then
   new.created_at:=clock_timestamp();
 elsif new.provider<>'admin' then return new;
 end if;
 select max(created_at) into last_handoff from master_store_private.wa_messages
 where phone=new.phone and direction='outbound' and reply_mode='system' and model='handoff_guard';
 if last_handoff is not null and not exists(select 1 from public.master_store_admin_audit
    where action='wa_toggle_pause' and target=new.phone and created_at>=last_handoff)
 then
   update master_store_private.wa_contacts set ai_paused=false,updated_at=now()
   where phone=new.phone and ai_paused and exists(select 1 from master_store_private.wa_threads
     where id=new.thread_id and status='handoff' and lead_stage='support');
   if found then update master_store_private.wa_threads set status='open',lead_stage='inquiry' where id=new.thread_id; end if;
 end if;
 return new;
end $$;
revoke all on function master_store_private.wa_operator_turn() from public,anon,authenticated;
create trigger wa_operator_turn before insert on master_store_private.wa_messages
 for each row execute function master_store_private.wa_operator_turn();
