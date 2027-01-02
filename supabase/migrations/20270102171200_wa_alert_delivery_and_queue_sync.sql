-- 1) Sync historical admin wa_messages rows stuck at 'queued' whose wa_outbound_queue row is already 'sent'.
update master_store_private.wa_messages m
set delivery_status = 'sent'
where m.delivery_status = 'queued'
  and m.direction = 'outbound'
  and m.reply_mode = 'human'
  and exists (
    select 1 from master_store_private.wa_outbound_queue q
    where q.status = 'sent'
      and q.phone = m.phone
      and q.body = m.body
      and q.created_at between m.created_at - interval '10 minutes' and m.created_at + interval '10 minutes'
  );

-- 2) Wrap wa_worker cleanly to support mark_owner_alert_delivery and sync wa_messages on finish_outbound_queue.
alter function master_store_private.wa_worker(text, jsonb) rename to wa_worker_before_delivery_sync;

create function master_store_private.wa_worker(op text, args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res jsonb;
  v_ids uuid[];
  v_q master_store_private.wa_outbound_queue;
begin
  if op = 'mark_owner_alert_delivery' then
    select coalesce(array_agg(x::uuid), array[]::uuid[])
    into v_ids
    from jsonb_array_elements_text(coalesce(args->'ids', '[]'::jsonb)) x
    where x ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

    update master_store_private.wa_owner_alerts
    set delivered = coalesce((args->>'delivered')::boolean, false),
        delivery_error = left(coalesce(args->>'error', ''), 300)
    where id = any(v_ids);

    return jsonb_build_object('ok', true, 'updated', coalesce(array_length(v_ids, 1), 0));
  end if;

  v_res := master_store_private.wa_worker_before_delivery_sync(op, args);

  if op = 'finish_outbound_queue' and (args->>'id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select * into v_q from master_store_private.wa_outbound_queue where id = (args->>'id')::uuid;
    if found then
      update master_store_private.wa_messages m
      set delivery_status = case when coalesce((args->>'ok')::boolean, false) then 'sent' else 'failed' end
      where m.delivery_status = 'queued'
        and m.direction = 'outbound'
        and m.phone = v_q.phone
        and m.body = v_q.body
        and m.created_at between v_q.created_at - interval '10 minutes' and v_q.created_at + interval '10 minutes';
    end if;
  end if;

  return v_res;
end $$;

revoke all on function master_store_private.wa_worker(text, jsonb) from public, anon, authenticated;
revoke all on function master_store_private.wa_worker_before_delivery_sync(text, jsonb) from public, anon, authenticated;
