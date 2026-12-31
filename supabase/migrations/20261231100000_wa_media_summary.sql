-- Persist analyzed WhatsApp media summaries (images/voice notes) back into wa_messages
-- so rapid follow-up messages (e.g. "محتاج العرض ده") and future turns retain full visual/audio context.

alter function master_store_private.wa_worker(text, jsonb) rename to wa_worker_before_media_summary;

create or replace function master_store_private.wa_worker(op text, args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text;
  v_ext text;
  v_summary text;
  v_msg master_store_private.wa_messages;
  v_new_body text;
  v_latest_id uuid;
begin
  if op = 'update_media_summary' then
    v_phone := master_store_private.wa_normalize_phone(coalesce(args->>'phone', ''));
    v_ext := left(trim(coalesce(args->>'external_id', '')), 160);
    v_summary := left(trim(coalesce(args->>'summary', '')), 3000);
    if v_phone = '' or v_ext = '' or v_summary = '' then
      return jsonb_build_object('ok', false, 'updated', false);
    end if;

    select * into v_msg
    from master_store_private.wa_messages
    where channel = 'baileys'
      and external_id = v_ext
      and phone = v_phone
      and direction = 'inbound'
    limit 1;

    if not found then
      return jsonb_build_object('ok', false, 'updated', false);
    end if;

    if v_msg.body = '[رسالة مرفقة]' then
      v_new_body := v_summary;
    elsif position(left(v_summary, 40) in v_msg.body) > 0 then
      v_new_body := v_msg.body;
    else
      v_new_body := left(v_summary || E'\n' || v_msg.body, 4000);
    end if;

    update master_store_private.wa_messages
    set
      body = v_new_body,
      metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('media_analyzed', true)
    where id = v_msg.id;

    select m.id into v_latest_id
    from master_store_private.wa_messages m
    where m.thread_id = v_msg.thread_id
    order by m.created_at desc
    limit 1;

    if v_latest_id = v_msg.id then
      update master_store_private.wa_threads
      set last_preview = left(v_new_body, 220)
      where id = v_msg.thread_id;
    end if;

    return jsonb_build_object('ok', true, 'updated', true, 'message_id', v_msg.id);
  end if;

  return master_store_private.wa_worker_before_media_summary(op, args);
end;
$$;

revoke all on function master_store_private.wa_worker(text, jsonb) from public, anon, authenticated;
grant execute on function master_store_private.wa_worker(text, jsonb) to service_role;
