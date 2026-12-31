-- Deep WhatsApp Old-Chat History & Long-Term Customer Memory
-- Adds indexed full-thread archive, human-reply memory, oldest-message sync anchor,
-- and expands the verbatim recent window from 18 to 28 messages with speaker/timestamp context.

create index if not exists wa_messages_phone_created_idx
  on master_store_private.wa_messages (phone, created_at desc);

create or replace function master_store_private.wa_chat_history_summary(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_norm text := master_store_private.wa_normalize_phone(p_phone);
  v_total integer := 0;
  v_inbound integer := 0;
  v_human integer := 0;
  v_ai integer := 0;
  v_first timestamptz;
  v_last timestamptz;
  v_oldest_anchor jsonb := null;
  v_human_replies jsonb := '[]'::jsonb;
  v_older_archive jsonb := '[]'::jsonb;
begin
  if v_norm is null then
    return '{}'::jsonb;
  end if;

  select
    count(*)::integer,
    count(*) filter (where direction = 'inbound')::integer,
    count(*) filter (where direction = 'outbound' and reply_mode = 'human')::integer,
    count(*) filter (where direction = 'outbound' and reply_mode in ('ai', 'catalog'))::integer,
    min(created_at),
    max(created_at)
  into v_total, v_inbound, v_human, v_ai, v_first, v_last
  from master_store_private.wa_messages
  where phone = v_norm;

  select jsonb_build_object(
    'external_id', m.external_id,
    'from_me', (m.direction = 'outbound'),
    'ts_sec', floor(extract(epoch from m.created_at))::bigint,
    'remote_jid', coalesce(m.metadata->>'remote_jid', '')
  )
  into v_oldest_anchor
  from master_store_private.wa_messages m
  where m.phone = v_norm
    and m.channel = 'baileys'
    and m.external_id is not null
    and m.external_id <> ''
  order by m.created_at asc
  limit 1;

  select coalesce(jsonb_agg(jsonb_build_object(
    'body', left(h.body, 280),
    'at', h.created_at
  ) order by h.created_at asc), '[]'::jsonb)
  into v_human_replies
  from (
    select body, created_at
    from master_store_private.wa_messages
    where phone = v_norm
      and direction = 'outbound'
      and reply_mode = 'human'
      and created_at > now() - interval '180 days'
      and length(trim(body)) > 0
    order by created_at desc
    limit 10
  ) h;

  -- Older messages beyond the 28-message verbatim window (chronological digest of up to 50 older turns)
  select coalesce(jsonb_agg(jsonb_build_object(
    'role', case when o.direction = 'inbound' then 'user' else 'assistant' end,
    'speaker', case
      when o.direction = 'inbound' then 'customer'
      when o.reply_mode = 'human' then 'owner_human'
      else 'bot'
    end,
    'body', left(o.body, 240),
    'at', o.created_at
  ) order by o.created_at asc), '[]'::jsonb)
  into v_older_archive
  from (
    select direction, reply_mode, body, created_at
    from master_store_private.wa_messages
    where phone = v_norm
      and created_at > now() - interval '180 days'
      and length(trim(body)) > 0
    order by created_at desc
    offset 28
    limit 50
  ) o;

  return jsonb_build_object(
    'total_messages', coalesce(v_total, 0),
    'inbound_count', coalesce(v_inbound, 0),
    'human_outbound_count', coalesce(v_human, 0),
    'ai_outbound_count', coalesce(v_ai, 0),
    'first_contact_at', v_first,
    'last_message_at', v_last,
    'oldest_anchor', v_oldest_anchor,
    'recent_human_replies', v_human_replies,
    'older_messages_archive', v_older_archive
  );
end;
$$;

revoke all on function master_store_private.wa_chat_history_summary(text) from public, anon, authenticated;

create or replace function master_store_private.wa_customer_dossier(p_phone text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with recent as (
    select metadata->'coach' c, created_at ts
    from master_store_private.wa_messages
    where phone = master_store_private.wa_normalize_phone(p_phone)
      and direction = 'outbound'
      and delivery_status in ('sent', 'delivered', 'read')
      and metadata ? 'coach'
      and created_at > now() - interval '90 days'
    order by created_at desc
    limit 250
  )
  select
    coalesce(master_store_private.wa_dossier_base(p_phone), '{}'::jsonb)
    || jsonb_build_object(
      'memory', jsonb_build_object(
        'last', (select c from recent order by ts desc limit 1),
        'focus', (select c || jsonb_build_object('asOf', ts) from recent where c->>'product' is not null or c->>'stage' = 'reset' order by ts desc limit 1),
        'correction', (
          select c->>'correction'
          from recent
          where c ? 'correction'
            and ts > coalesce((select max(ts) from recent where c->>'stage' = 'reset'), '-infinity')
          order by ts desc
          limit 1
        )
      ),
      'chat_history_summary', master_store_private.wa_chat_history_summary(p_phone)
    );
$$;

revoke all on function master_store_private.wa_customer_dossier(text) from public, anon, authenticated;

alter function master_store_private.wa_worker(text, jsonb) rename to wa_worker_before_deep_history;

create or replace function master_store_private.wa_worker(op text, args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res jsonb;
  v_phone text;
  v_recent jsonb;
begin
  if op = 'history_stats' then
    return jsonb_build_object(
      'contacts', (select count(*) from master_store_private.wa_contacts),
      'threads', (select count(*) from master_store_private.wa_threads),
      'messages', (select count(*) from master_store_private.wa_messages),
      'imported_messages', (select count(*) from master_store_private.wa_messages where metadata->>'imported' = 'true' or provider = 'history_sync'),
      'human_replies', (select count(*) from master_store_private.wa_messages where direction = 'outbound' and reply_mode = 'human'),
      'oldest_message_at', (select min(created_at) from master_store_private.wa_messages)
    );
  end if;

  v_res := master_store_private.wa_worker_before_deep_history(op, args);

  if op in ('inbound', 'inbound_context') and coalesce((v_res->>'duplicate')::boolean, false) = false then
    v_phone := master_store_private.wa_normalize_phone(args->>'phone');
    if v_phone is not null then
      select coalesce(jsonb_agg(jsonb_build_object(
        'role', case when m.direction = 'inbound' then 'user' else 'assistant' end,
        'content', left(m.body, 1200),
        'speaker', case
          when m.direction = 'inbound' then 'customer'
          when m.reply_mode = 'human' then 'owner_human'
          else 'bot'
        end,
        'at', m.created_at
      ) order by m.created_at asc), '[]'::jsonb)
      into v_recent
      from (
        select direction, reply_mode, body, created_at
        from master_store_private.wa_messages
        where phone = v_phone
        order by created_at desc
        limit 28
      ) m;

      return v_res || jsonb_build_object('recent_messages', v_recent);
    end if;
  end if;

  return v_res;
end;
$$;

revoke all on function master_store_private.wa_worker(text, jsonb) from public, anon, authenticated;
grant execute on function master_store_private.wa_worker(text, jsonb) to service_role;
