-- Owner WhatsApp alerts channel, gated <=10% discount offers ledger, and smarter sales settings

alter table master_store_private.wa_settings
  add column if not exists owner_phone text not null default '201500950624',
  add column if not exists owner_alerts_enabled boolean not null default true,
  add column if not exists discount_enabled boolean not null default true,
  add column if not exists discount_max_pct integer not null default 10 check (discount_max_pct between 0 and 10);

update master_store_private.wa_settings
set system_persona = 'رد بأسلوب موظف مبيعات مصري شاطر جدًا وطبيعي وودود (وبالإنجليزي لو العميل بيكتب إنجليزي)، افهم السؤال الفعلي وجاوب عليه مباشرة بدون تكرار أو ردود آلية، استخدم بيانات الموقع الحي والبحث المرفق وملف العميل، أضف 1–3 إيموجي خفيفة ومرتبة فقط، ولا تمنح أي خصم إلا المعتمد من السياسة (بحد أقصى 10%).'
where id = 1;

create table if not exists master_store_private.wa_owner_alerts (
  id uuid primary key default gen_random_uuid(),
  phone text not null,
  display_name text not null default '',
  kind text not null check (kind in ('payment','complaint','handoff','discount_granted','discount_request','competitor_mention','special_request','off_topic','hot_lead')),
  severity text not null default 'medium' check (severity in ('low','medium','high')),
  summary text not null default '',
  customer_message text not null default '',
  bot_reply text not null default '',
  discount_pct integer not null default 0 check (discount_pct between 0 and 10),
  delivered boolean not null default false,
  delivery_error text not null default '',
  resolved boolean not null default false,
  resolved_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists wa_owner_alerts_created_idx on master_store_private.wa_owner_alerts (created_at desc);
create index if not exists wa_owner_alerts_phone_kind_idx on master_store_private.wa_owner_alerts (phone, kind, created_at desc);
create index if not exists wa_owner_alerts_open_idx on master_store_private.wa_owner_alerts (resolved, created_at desc);

alter table master_store_private.wa_owner_alerts enable row level security;
revoke all on master_store_private.wa_owner_alerts from public, anon, authenticated;
grant all on master_store_private.wa_owner_alerts to service_role;

create table if not exists master_store_private.wa_discount_offers (
  id uuid primary key default gen_random_uuid(),
  phone text not null,
  product_id text not null default '',
  plan_index integer not null default 0,
  plan_label text not null default '',
  pct integer not null check (pct between 1 and 10),
  base_price_egp numeric(10,2) not null default 0,
  offered_price_egp numeric(10,2) not null default 0,
  round_num integer not null default 1,
  score integer not null default 0,
  reasons jsonb not null default '[]'::jsonb,
  status text not null default 'offered' check (status in ('offered','accepted','expired','cancelled')),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  created_at timestamptz not null default now()
);

create index if not exists wa_discount_offers_phone_idx on master_store_private.wa_discount_offers (phone, created_at desc);
create index if not exists wa_discount_offers_created_idx on master_store_private.wa_discount_offers (created_at desc);

alter table master_store_private.wa_discount_offers enable row level security;
revoke all on master_store_private.wa_discount_offers from public, anon, authenticated;
grant all on master_store_private.wa_discount_offers to service_role;

create or replace function master_store_private.wa_recent_discount_offers(p_phone text)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(to_jsonb(d) order by d.created_at desc), '[]'::jsonb)
  from (
    select id, phone, product_id, plan_index, plan_label, pct, base_price_egp, offered_price_egp, round_num, score, status, expires_at, created_at
    from master_store_private.wa_discount_offers
    where phone = master_store_private.wa_normalize_phone(p_phone)
      and created_at >= now() - interval '14 days'
    order by created_at desc
    limit 10
  ) d;
$$;

revoke all on function master_store_private.wa_recent_discount_offers(text) from public, anon, authenticated;

do $$
begin
  if to_regprocedure('master_store_private.wa_admin_v2(text,jsonb)') is null then
    alter function master_store_private.wa_admin(text, jsonb) rename to wa_admin_v2;
  end if;
  if to_regprocedure('master_store_private.wa_worker_v2(text,jsonb)') is null then
    alter function master_store_private.wa_worker(text, jsonb) rename to wa_worker_v2;
  end if;
end $$;

create or replace function master_store_private.wa_admin(op text, args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := auth.uid();
  v_res jsonb;
  v_settings master_store_private.wa_settings;
begin
  if u is null or not exists (select 1 from public.master_store_admins where user_id = u) then
    raise exception 'ADMIN_REQUIRED';
  end if;

  if op = 'owner_alerts' then
    return jsonb_build_object(
      'alerts', coalesce((
        select jsonb_agg(to_jsonb(a) order by a.created_at desc)
        from (
          select * from master_store_private.wa_owner_alerts
          where (coalesce((args->>'only_open')::boolean, false) = false or resolved = false)
          order by created_at desc
          limit least(greatest(coalesce((args->>'limit')::integer, 40), 1), 100)
        ) a
      ), '[]'::jsonb),
      'discounts', coalesce((
        select jsonb_agg(to_jsonb(d) order by d.created_at desc)
        from (
          select * from master_store_private.wa_discount_offers
          order by created_at desc
          limit 40
        ) d
      ), '[]'::jsonb),
      'open_count', (select count(*) from master_store_private.wa_owner_alerts where resolved = false)
    );
  end if;

  if op = 'resolve_owner_alert' then
    update master_store_private.wa_owner_alerts
    set resolved = true, resolved_at = now()
    where id = (args->>'alert_id')::uuid;
    return jsonb_build_object('ok', true);
  end if;

  v_res := master_store_private.wa_admin_v2(op, args);

  if op = 'dashboard' then
    return v_res || jsonb_build_object(
      'alerts_summary', jsonb_build_object(
        'open_alerts', (select count(*) from master_store_private.wa_owner_alerts where resolved = false),
        'alerts_24h', (select count(*) from master_store_private.wa_owner_alerts where created_at >= now() - interval '24 hours'),
        'discounts_7d', (select count(*) from master_store_private.wa_discount_offers where created_at >= now() - interval '7 days')
      )
    );
  end if;

  if op = 'update_settings' then
    update master_store_private.wa_settings
    set
      owner_phone = coalesce(nullif(master_store_private.wa_normalize_phone(args->>'owner_phone'), ''), owner_phone),
      owner_alerts_enabled = coalesce((args->>'owner_alerts_enabled')::boolean, owner_alerts_enabled),
      discount_enabled = coalesce((args->>'discount_enabled')::boolean, discount_enabled),
      discount_max_pct = least(10, greatest(0, coalesce((args->>'discount_max_pct')::integer, discount_max_pct))),
      updated_at = now()
    where id = 1
    returning * into v_settings;
    return to_jsonb(v_settings);
  end if;

  return v_res;
end;
$$;

revoke all on function master_store_private.wa_admin(text, jsonb) from public, anon;
grant execute on function master_store_private.wa_admin(text, jsonb) to authenticated, service_role;

create or replace function master_store_private.wa_worker(op text, args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text;
  v_alert_id uuid;
  v_offer_id uuid;
  v_pct integer;
  v_res jsonb;
begin
  if op = 'log_owner_alert' then
    v_phone := coalesce(master_store_private.wa_normalize_phone(args->>'phone'), left(coalesce(args->>'phone', ''), 30));
    if coalesce(args->>'kind', '') not in ('payment','complaint','handoff','discount_granted','discount_request','competitor_mention','special_request','off_topic','hot_lead') then
      raise exception 'INVALID_ALERT_KIND';
    end if;
    if coalesce((args->>'dedup_minutes')::integer, 20) > 0 and exists (
      select 1 from master_store_private.wa_owner_alerts a
      where a.phone = v_phone
        and a.kind = args->>'kind'
        and a.created_at >= now() - make_interval(mins => least(greatest(coalesce((args->>'dedup_minutes')::integer, 20), 1), 180))
    ) then
      return jsonb_build_object('ok', true, 'deduplicated', true);
    end if;
    insert into master_store_private.wa_owner_alerts(
      phone, display_name, kind, severity, summary, customer_message, bot_reply, discount_pct, delivered, delivery_error, metadata
    ) values (
      v_phone,
      left(coalesce(args->>'display_name', ''), 120),
      args->>'kind',
      case when args->>'severity' in ('low','medium','high') then args->>'severity' else 'medium' end,
      left(coalesce(args->>'summary', ''), 600),
      left(coalesce(args->>'customer_message', ''), 1000),
      left(coalesce(args->>'bot_reply', ''), 1000),
      least(10, greatest(0, coalesce((args->>'discount_pct')::integer, 0))),
      coalesce((args->>'delivered')::boolean, false),
      left(coalesce(args->>'delivery_error', ''), 300),
      coalesce(args->'metadata', '{}'::jsonb)
    ) returning id into v_alert_id;
    return jsonb_build_object('ok', true, 'deduplicated', false, 'alert_id', v_alert_id);
  end if;

  if op = 'list_owner_alerts' then
    return jsonb_build_object(
      'alerts', coalesce((
        select jsonb_agg(to_jsonb(a) order by a.created_at desc)
        from (
          select * from master_store_private.wa_owner_alerts
          where (coalesce((args->>'only_open')::boolean, false) = false or resolved = false)
          order by created_at desc
          limit least(greatest(coalesce((args->>'limit')::integer, 15), 1), 50)
        ) a
      ), '[]'::jsonb),
      'open_count', (select count(*) from master_store_private.wa_owner_alerts where resolved = false)
    );
  end if;

  if op = 'log_discount_offer' then
    v_phone := master_store_private.wa_normalize_phone(args->>'phone');
    if v_phone is null then raise exception 'INVALID_PHONE'; end if;
    v_pct := least(10, greatest(1, coalesce((args->>'pct')::integer, 1)));
    insert into master_store_private.wa_discount_offers(
      phone, product_id, plan_index, plan_label, pct, base_price_egp, offered_price_egp, round_num, score, reasons, expires_at
    ) values (
      v_phone,
      left(coalesce(args->>'product_id', ''), 80),
      coalesce((args->>'plan_index')::integer, 0),
      left(coalesce(args->>'plan_label', ''), 180),
      v_pct,
      coalesce((args->>'base_price_egp')::numeric, 0),
      coalesce((args->>'offered_price_egp')::numeric, 0),
      least(4, greatest(1, coalesce((args->>'round_num')::integer, 1))),
      coalesce((args->>'score')::integer, 0),
      coalesce(args->'reasons', '[]'::jsonb),
      coalesce((args->>'expires_at')::timestamptz, now() + interval '24 hours')
    ) returning id into v_offer_id;
    return jsonb_build_object('ok', true, 'offer_id', v_offer_id, 'pct', v_pct);
  end if;

  if op = 'list_discount_offers' then
    return jsonb_build_object(
      'offers', coalesce((
        select jsonb_agg(to_jsonb(d) order by d.created_at desc)
        from (
          select * from master_store_private.wa_discount_offers
          order by created_at desc
          limit least(greatest(coalesce((args->>'limit')::integer, 15), 1), 50)
        ) d
      ), '[]'::jsonb)
    );
  end if;

  v_res := master_store_private.wa_worker_v2(op, args);

  if op in ('inbound', 'inbound_context') and coalesce((v_res->>'duplicate')::boolean, false) = false then
    v_phone := master_store_private.wa_normalize_phone(args->>'phone');
    if v_phone is not null then
      return v_res || jsonb_build_object('discount_offers', master_store_private.wa_recent_discount_offers(v_phone));
    end if;
  end if;

  return v_res;
end;
$$;

revoke all on function master_store_private.wa_worker(text, jsonb) from public, anon, authenticated;
grant execute on function master_store_private.wa_worker(text, jsonb) to service_role;
