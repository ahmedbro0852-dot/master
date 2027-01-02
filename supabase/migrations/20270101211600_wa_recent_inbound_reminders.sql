-- Only customer reminders, never daily reports to the owner.
do $migration$
declare src text; fn regprocedure;
begin
 foreach fn in array array['master_store_private.wa_worker_before_archive(text,jsonb)'::regprocedure,
    'master_store_private.wa_worker_before_personal_history(text,jsonb)'::regprocedure] loop
  src:=pg_get_functiondef(fn);
  if position('wa_recent_inbound(' in src)>0 then continue; end if;
  src:=replace(src,'and not master_store_private.wa_is_blocked_proactive_phone(v.phone,',
    'and master_store_private.wa_recent_inbound(v.phone) is not null and not master_store_private.wa_is_blocked_proactive_phone(v.phone,');
  src:=replace(src,'where v.sub=(args->>''sub'')::uuid and v.phone=',
    'where master_store_private.wa_recent_inbound(v.phone) is not null and v.sub=(args->>''sub'')::uuid and v.phone=');
  src:=replace(src,'and not master_store_private.wa_is_blocked_proactive_phone(cc.phone,',
    'and master_store_private.wa_recent_inbound(cc.phone) is not null and not master_store_private.wa_is_blocked_proactive_phone(cc.phone,');
  src:=replace(src,'and cc.last_reminded_day = v_day',
    'and master_store_private.wa_recent_inbound(cc.phone) is not null and cc.last_reminded_day = v_day');
  if regexp_count(src,'wa_recent_inbound\(')<>2 then raise exception 'Unexpected reminder worker definition %',fn; end if;
  execute src;
 end loop;
end $migration$;
