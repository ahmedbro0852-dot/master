-- Apply a rolling 168-hour inbound-only cutoff to all five proactive selectors.
create or replace function master_store_private.wa_recent_inbound(p_phone text)
returns timestamptz language sql stable set search_path='' as $$
  select max(m.created_at) from master_store_private.wa_messages m
  where m.phone=p_phone and m.direction='inbound'
    and m.created_at>statement_timestamp()-interval '168 hours'
    and m.created_at<=statement_timestamp()
$$;
revoke all on function master_store_private.wa_recent_inbound(text) from public,anon,authenticated;

do $migration$
declare
  src text:=pg_get_functiondef('master_store_private.wa_worker_before_media_summary(text,jsonb)'::regprocedure);
  field text;
  marker text;
begin
  if position('wa_recent_inbound(' in src)>0 then return; end if;
  foreach field in array array['t.phone','norm.phone','d.phone'] loop
    marker:='and not master_store_private.wa_is_blocked_proactive_phone('||field||', v_owner)';
    src:=replace(src,marker,marker||E'\n        and master_store_private.wa_recent_inbound('||field||') is not null');
  end loop;
  src:=replace(src,'''phone'', v_target.phone,','''phone'', v_target.phone, ''last_customer_inbound_at'', master_store_private.wa_recent_inbound(v_target.phone),');
  if regexp_count(src,'wa_recent_inbound\(')<>6 or position('last_customer_inbound_at' in src)=0 then
    raise exception 'Unexpected proactive worker definition';
  end if;
  execute src;
end $migration$;
