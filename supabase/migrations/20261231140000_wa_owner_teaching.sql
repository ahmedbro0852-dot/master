-- WhatsApp Owner Teaching Rules ("علّم البوت من واتساب أو لوحة التحكم")
-- Lets the store owner teach persistent rules/notes via WhatsApp self-chat ("علّم: ...", "معلومات", "مسح معلومة ID")
-- or via the Admin Dashboard, automatically injected into every AI reply and proactive message.

create table if not exists master_store_private.wa_owner_notes (
  id bigserial primary key,
  note text not null check (length(trim(note)) between 3 and 500),
  category text not null default 'general' check (category in ('general', 'offer', 'policy', 'style', 'product')),
  active boolean not null default true,
  source text not null default 'whatsapp' check (source in ('whatsapp', 'admin')),
  created_by_phone text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists wa_owner_notes_active_id_idx
  on master_store_private.wa_owner_notes (id desc)
  where active = true;

alter table master_store_private.wa_owner_notes enable row level security;
revoke all on master_store_private.wa_owner_notes from public, anon, authenticated;

create or replace function master_store_private.wa_active_owner_notes(p_limit integer default 25)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', n.id,
    'note', n.note,
    'category', n.category,
    'source', n.source,
    'created_at', n.created_at
  ) order by n.id desc), '[]'::jsonb)
  from (
    select id, note, category, source, created_at
    from master_store_private.wa_owner_notes
    where active = true
    order by id desc
    limit greatest(1, least(coalesce(p_limit, 25), 50))
  ) n;
$$;

revoke all on function master_store_private.wa_active_owner_notes(integer) from public, anon, authenticated;

create or replace function master_store_private.wa_add_owner_note(
  p_note text,
  p_category text default 'general',
  p_source text default 'whatsapp',
  p_phone text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clean text;
  v_cat text;
  v_src text;
  v_existing_id bigint;
  v_new_id bigint;
  v_cnt integer;
begin
  v_clean := left(regexp_replace(trim(coalesce(p_note, '')), E'[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F]+', ' ', 'g'), 500);
  if length(v_clean) < 3 then
    return jsonb_build_object('ok', false, 'error', 'note_too_short');
  end if;

  -- Refuse accidentally pasted API keys / server secrets
  if v_clean ~* '(?:sk-[a-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,}|AQ\.Ab[0-9A-Za-z_-]{16,}|service_role|eyJ[a-zA-Z0-9_-]{20,}\.)' then
    return jsonb_build_object('ok', false, 'error', 'secret_rejected');
  end if;

  v_cat := case when lower(coalesce(p_category, 'general')) in ('general', 'offer', 'policy', 'style', 'product')
    then lower(p_category) else 'general' end;
  v_src := case when lower(coalesce(p_source, 'whatsapp')) in ('whatsapp', 'admin')
    then lower(p_source) else 'whatsapp' end;

  select id into v_existing_id
  from master_store_private.wa_owner_notes
  where active = true and lower(trim(note)) = lower(v_clean)
  limit 1;

  if v_existing_id is not null then
    update master_store_private.wa_owner_notes
    set updated_at = now()
    where id = v_existing_id;
    select count(*)::integer into v_cnt from master_store_private.wa_owner_notes where active = true;
    return jsonb_build_object('ok', true, 'id', v_existing_id, 'note', v_clean, 'duplicate', true, 'active_count', v_cnt);
  end if;

  insert into master_store_private.wa_owner_notes (note, category, source, created_by_phone)
  values (v_clean, v_cat, v_src, left(coalesce(p_phone, ''), 32))
  returning id into v_new_id;

  -- Keep at most 40 active notes (deactivate oldest beyond 40)
  update master_store_private.wa_owner_notes
  set active = false, updated_at = now()
  where active = true
    and id not in (
      select id from master_store_private.wa_owner_notes
      where active = true
      order by id desc
      limit 40
    );

  select count(*)::integer into v_cnt from master_store_private.wa_owner_notes where active = true;
  return jsonb_build_object('ok', true, 'id', v_new_id, 'note', v_clean, 'duplicate', false, 'active_count', v_cnt);
end;
$$;

revoke all on function master_store_private.wa_add_owner_note(text, text, text, text) from public, anon, authenticated;

alter function master_store_private.wa_worker(text, jsonb) rename to wa_worker_before_owner_teaching;

create or replace function master_store_private.wa_worker(op text, args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res jsonb;
  v_id bigint;
  v_deleted boolean := false;
begin
  if op = 'add_owner_note' then
    return master_store_private.wa_add_owner_note(
      coalesce(args->>'note', ''),
      coalesce(args->>'category', 'general'),
      coalesce(args->>'source', 'whatsapp'),
      coalesce(args->>'phone', '')
    );
  end if;

  if op = 'list_owner_notes' then
    return jsonb_build_object('ok', true, 'notes', master_store_private.wa_active_owner_notes(30));
  end if;

  if op = 'delete_owner_note' then
    begin
      v_id := nullif(trim(coalesce(args->>'id', '')), '')::bigint;
    exception when others then
      v_id := null;
    end;
    if v_id is null or v_id <= 0 then
      return jsonb_build_object('ok', false, 'deleted', false, 'error', 'invalid_id');
    end if;
    update master_store_private.wa_owner_notes
    set active = false, updated_at = now()
    where id = v_id and active = true;
    v_deleted := found;
    return jsonb_build_object(
      'ok', v_deleted,
      'deleted', v_deleted,
      'id', v_id,
      'notes', master_store_private.wa_active_owner_notes(30)
    );
  end if;

  v_res := master_store_private.wa_worker_before_owner_teaching(op, args);

  if op in ('inbound', 'inbound_context', 'claim_proactive_target')
     and v_res is not null
     and jsonb_typeof(v_res->'settings') = 'object' then
    v_res := jsonb_set(
      v_res,
      '{settings,owner_notes}',
      master_store_private.wa_active_owner_notes(20),
      true
    );
  end if;

  return v_res;
end;
$$;

revoke all on function master_store_private.wa_worker(text, jsonb) from public, anon, authenticated;
grant execute on function master_store_private.wa_worker(text, jsonb) to service_role;

alter function master_store_private.wa_admin(text, jsonb) rename to wa_admin_before_owner_teaching;

create or replace function master_store_private.wa_admin(op text, args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res jsonb;
  v_id bigint;
  v_deleted boolean := false;
begin
  if not exists (select 1 from public.master_store_admins where user_id = auth.uid()) then
    raise exception 'ADMIN_REQUIRED';
  end if;

  if op = 'list_owner_notes' then
    return jsonb_build_object('ok', true, 'notes', master_store_private.wa_active_owner_notes(40));
  end if;

  if op = 'add_owner_note' then
    return master_store_private.wa_add_owner_note(
      coalesce(args->>'note', ''),
      coalesce(args->>'category', 'general'),
      'admin',
      ''
    ) || jsonb_build_object('notes', master_store_private.wa_active_owner_notes(40));
  end if;

  if op = 'delete_owner_note' then
    begin
      v_id := nullif(trim(coalesce(args->>'id', '')), '')::bigint;
    exception when others then
      v_id := null;
    end;
    if v_id is null or v_id <= 0 then
      return jsonb_build_object('ok', false, 'deleted', false);
    end if;
    update master_store_private.wa_owner_notes
    set active = false, updated_at = now()
    where id = v_id and active = true;
    v_deleted := found;
    return jsonb_build_object('ok', v_deleted, 'deleted', v_deleted, 'id', v_id, 'notes', master_store_private.wa_active_owner_notes(40));
  end if;

  v_res := master_store_private.wa_admin_before_owner_teaching(op, args);

  if op = 'dashboard' and v_res is not null then
    v_res := v_res || jsonb_build_object('owner_notes', master_store_private.wa_active_owner_notes(40));
    if jsonb_typeof(v_res->'settings') = 'object' then
      v_res := jsonb_set(v_res, '{settings,owner_notes}', master_store_private.wa_active_owner_notes(20), true);
    end if;
  end if;

  return v_res;
end;
$$;

revoke all on function master_store_private.wa_admin(text, jsonb) from public, anon, authenticated;
grant execute on function master_store_private.wa_admin(text, jsonb) to authenticated;
