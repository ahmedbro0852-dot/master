-- WhatsApp Proactive Autopilot Engine ("المبادرة التلقائية الذكية")
-- Safely initiates 2-5 daily personalized messages (forgotten chats, renewals, unpaid/warm leads, smart offers)
-- with strict Cairo schedule, per-customer cooldown, test-phone exclusion, advisory locking, and auto-pause fuse.

alter table master_store_private.wa_settings
  add column if not exists proactive_enabled boolean not null default true,
  add column if not exists proactive_daily_cap integer not null default 4 check (proactive_daily_cap between 1 and 15),
  add column if not exists proactive_hourly_cap integer not null default 2 check (proactive_hourly_cap between 1 and 5),
  add column if not exists proactive_window_start integer not null default 11 check (proactive_window_start between 0 and 23),
  add column if not exists proactive_window_end integer not null default 21 check (proactive_window_end between 0 and 23),
  add column if not exists proactive_cooldown_days integer not null default 7 check (proactive_cooldown_days between 1 and 90),
  add column if not exists proactive_min_gap_min integer not null default 25 check (proactive_min_gap_min between 5 and 240),
  add column if not exists proactive_modes jsonb not null default '{"forgotten_chat":true,"renewal":true,"unpaid_or_lead":true,"smart_offer":true}'::jsonb,
  add column if not exists proactive_consecutive_failures integer not null default 0,
  add column if not exists proactive_pause_reason text not null default '';

create table if not exists master_store_private.wa_proactive_log (
  id uuid primary key default gen_random_uuid(),
  phone text not null,
  customer_name text not null default '',
  mode text not null check (mode in ('forgotten_chat', 'renewal', 'unpaid_or_lead', 'smart_offer')),
  status text not null check (status in ('claimed', 'sent', 'failed', 'skipped')),
  product_id text not null default '',
  product_name text not null default '',
  body text not null default '',
  external_id text,
  error_message text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists wa_proactive_log_phone_created_idx
  on master_store_private.wa_proactive_log (phone, created_at desc);

create index if not exists wa_proactive_log_status_sent_idx
  on master_store_private.wa_proactive_log (status, sent_at desc);

alter table master_store_private.wa_proactive_log enable row level security;
revoke all on master_store_private.wa_proactive_log from public, anon, authenticated;

create or replace function master_store_private.wa_is_blocked_proactive_phone(p_phone text, p_owner_phone text default '')
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := coalesce(p_phone, '');
  v_owner text := coalesce(p_owner_phone, '');
begin
  if length(v) < 10 or length(v) > 15 or v !~ '^\d+$' then
    return true;
  end if;
  if v_owner <> '' and v = v_owner then
    return true;
  end if;
  -- Reject malformed Egyptian local numbers (valid Egypt mobile is 12 digits: 2010/2011/2012/2015 + 8 digits)
  if v like '20%' and v !~ '^201[0125]\d{8}$' then
    return true;
  end if;
  -- Reject obvious test/placeholder numbers
  if v in ('20123456789', '201234567890', '201000000000', '201111111111', '201222222222', '201555555555', '201012345678') then
    return true;
  end if;
  if v ~ '^(\d)\1{7,}$' then
    return true;
  end if;
  return false;
end;
$$;

revoke all on function master_store_private.wa_is_blocked_proactive_phone(text, text) from public, anon, authenticated;

create or replace function master_store_private.wa_proactive_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_s master_store_private.wa_settings;
  v_day_start timestamptz := ((now() at time zone 'Africa/Cairo')::date)::timestamp at time zone 'Africa/Cairo';
  v_sent_today integer := 0;
  v_sent_week integer := 0;
  v_recent jsonb := '[]'::jsonb;
  v_by_mode jsonb := '{}'::jsonb;
begin
  select * into v_s from master_store_private.wa_settings where id = 1;

  select count(*)::integer into v_sent_today
  from master_store_private.wa_proactive_log
  where status = 'sent' and sent_at >= v_day_start;

  select count(*)::integer into v_sent_week
  from master_store_private.wa_proactive_log
  where status = 'sent' and sent_at >= now() - interval '7 days';

  select coalesce(jsonb_object_agg(mode, cnt), '{}'::jsonb)
  into v_by_mode
  from (
    select mode, count(*)::integer as cnt
    from master_store_private.wa_proactive_log
    where status = 'sent' and sent_at >= now() - interval '7 days'
    group by mode
  ) t;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', l.id,
    'phone', l.phone,
    'customer_name', l.customer_name,
    'mode', l.mode,
    'status', l.status,
    'product_name', l.product_name,
    'body_preview', left(l.body, 140),
    'sent_at', l.sent_at,
    'created_at', l.created_at,
    'error_message', l.error_message
  ) order by l.created_at desc), '[]'::jsonb)
  into v_recent
  from (
    select * from master_store_private.wa_proactive_log
    order by created_at desc
    limit 10
  ) l;

  return jsonb_build_object(
    'enabled', coalesce(v_s.proactive_enabled, false),
    'daily_cap', coalesce(v_s.proactive_daily_cap, 4),
    'hourly_cap', coalesce(v_s.proactive_hourly_cap, 2),
    'window_start', coalesce(v_s.proactive_window_start, 11),
    'window_end', coalesce(v_s.proactive_window_end, 21),
    'cooldown_days', coalesce(v_s.proactive_cooldown_days, 7),
    'min_gap_min', coalesce(v_s.proactive_min_gap_min, 25),
    'modes', coalesce(v_s.proactive_modes, '{}'::jsonb),
    'consecutive_failures', coalesce(v_s.proactive_consecutive_failures, 0),
    'pause_reason', coalesce(v_s.proactive_pause_reason, ''),
    'sent_today', v_sent_today,
    'sent_last_7d', v_sent_week,
    'by_mode_7d', v_by_mode,
    'recent', v_recent
  );
end;
$$;

revoke all on function master_store_private.wa_proactive_summary() from public, anon, authenticated;

alter function master_store_private.wa_worker(text, jsonb) rename to wa_worker_before_proactive;

create or replace function master_store_private.wa_worker(op text, args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s master_store_private.wa_settings;
  v_owner text;
  v_cairo_hour integer := extract(hour from (now() at time zone 'Africa/Cairo'))::integer;
  v_day_start timestamptz := ((now() at time zone 'Africa/Cairo')::date)::timestamp at time zone 'Africa/Cairo';
  v_quiet boolean := false;
  v_in_window boolean := false;
  v_pro_today integer := 0;
  v_pro_hour integer := 0;
  v_camp_today integer := 0;
  v_camp_hour integer := 0;
  v_last_pro timestamptz;
  v_modes jsonb;
  v_cooldown interval;
  v_target record;
  v_found boolean := false;
  v_job_id uuid;
  v_recent jsonb := '[]'::jsonb;
  v_log master_store_private.wa_proactive_log;
  v_status text;
  v_body text;
  v_ext text;
  v_thread master_store_private.wa_threads;
  v_ok boolean;
begin
  if op = 'proactive_summary' then
    return master_store_private.wa_proactive_summary();
  end if;

  if op = 'set_proactive_enabled' then
    update master_store_private.wa_settings
    set
      proactive_enabled = coalesce((args->>'enabled')::boolean, true),
      proactive_consecutive_failures = case when coalesce((args->>'enabled')::boolean, true) then 0 else proactive_consecutive_failures end,
      proactive_pause_reason = case when coalesce((args->>'enabled')::boolean, true) then '' else left(coalesce(args->>'reason', 'تم الإيقاف يدويًا'), 240) end,
      updated_at = now()
    where id = 1;
    return master_store_private.wa_proactive_summary();
  end if;

  if op = 'claim_proactive_target' then
    perform pg_advisory_xact_lock(94827105);
    select * into v_s from master_store_private.wa_settings where id = 1;
    if not found or not v_s.bot_enabled or not v_s.proactive_enabled or v_s.channel_mode not in ('baileys', 'hybrid') then
      return jsonb_build_object('status', 'disabled');
    end if;

    -- Quiet hours guard
    if v_s.quiet_hours_start < v_s.quiet_hours_end then
      v_quiet := (v_cairo_hour >= v_s.quiet_hours_start and v_cairo_hour < v_s.quiet_hours_end);
    elsif v_s.quiet_hours_start > v_s.quiet_hours_end then
      v_quiet := (v_cairo_hour >= v_s.quiet_hours_start or v_cairo_hour < v_s.quiet_hours_end);
    end if;
    if v_quiet then
      return jsonb_build_object('status', 'quiet_hours', 'cairo_hour', v_cairo_hour);
    end if;

    -- Active Cairo outreach window guard
    if v_s.proactive_window_start < v_s.proactive_window_end then
      v_in_window := (v_cairo_hour >= v_s.proactive_window_start and v_cairo_hour < v_s.proactive_window_end);
    elsif v_s.proactive_window_start > v_s.proactive_window_end then
      v_in_window := (v_cairo_hour >= v_s.proactive_window_start or v_cairo_hour < v_s.proactive_window_end);
    else
      v_in_window := true;
    end if;
    if not v_in_window then
      return jsonb_build_object('status', 'outside_window', 'cairo_hour', v_cairo_hour, 'window_start', v_s.proactive_window_start, 'window_end', v_s.proactive_window_end);
    end if;

    -- Expire any stuck claimed jobs older than 10 minutes
    update master_store_private.wa_proactive_log
    set status = 'failed', error_message = 'claim_timeout'
    where status = 'claimed' and created_at < now() - interval '10 minutes';

    if exists (select 1 from master_store_private.wa_proactive_log where status = 'claimed') then
      return jsonb_build_object('status', 'busy');
    end if;

    select count(*)::integer into v_pro_today
    from master_store_private.wa_proactive_log
    where status = 'sent' and sent_at >= v_day_start;

    select count(*)::integer into v_pro_hour
    from master_store_private.wa_proactive_log
    where status = 'sent' and sent_at >= now() - interval '1 hour';

    select count(*)::integer into v_camp_today
    from master_store_private.wa_campaign_recipients
    where status in ('sent', 'delivered') and sent_at >= v_day_start;

    select count(*)::integer into v_camp_hour
    from master_store_private.wa_campaign_recipients
    where status in ('sent', 'delivered') and sent_at >= now() - interval '1 hour';

    if v_pro_today >= v_s.proactive_daily_cap or (v_pro_today + v_camp_today) >= greatest(v_s.daily_broadcast_cap, v_s.proactive_daily_cap) then
      return jsonb_build_object('status', 'daily_cap_reached', 'sent_today', v_pro_today, 'daily_cap', v_s.proactive_daily_cap);
    end if;
    if v_pro_hour >= v_s.proactive_hourly_cap or (v_pro_hour + v_camp_hour) >= greatest(v_s.hourly_broadcast_cap, v_s.proactive_hourly_cap) then
      return jsonb_build_object('status', 'hourly_cap_reached', 'sent_this_hour', v_pro_hour);
    end if;

    select max(sent_at) into v_last_pro
    from master_store_private.wa_proactive_log
    where status = 'sent';
    if v_last_pro is not null and v_last_pro > now() - make_interval(mins => v_s.proactive_min_gap_min) then
      return jsonb_build_object('status', 'spacing_wait', 'next_in_min', ceil(extract(epoch from ((v_last_pro + make_interval(mins => v_s.proactive_min_gap_min)) - now())) / 60.0));
    end if;

    v_owner := coalesce(master_store_private.wa_normalize_phone(v_s.owner_phone), '');
    v_modes := coalesce(v_s.proactive_modes, '{"forgotten_chat":true,"renewal":true,"unpaid_or_lead":true,"smart_offer":true}'::jsonb);
    v_cooldown := make_interval(days => greatest(1, coalesce(v_s.proactive_cooldown_days, 7)));

    -- Priority 1: Forgotten WhatsApp chats (customer wrote 4h..7d ago and got no reply)
    if coalesce((v_modes->>'forgotten_chat')::boolean, true) and not v_found then
      select
        t.phone,
        coalesce(nullif(c.display_name, ''), '') as customer_name,
        'forgotten_chat'::text as mode,
        coalesce(t.lead_product_id, '') as product,
        ''::text as plan,
        0::numeric as owed_egp,
        null::date as ends_on,
        left(lm.body, 220) as last_message,
        round(extract(epoch from (now() - lm.created_at)) / 3600.0, 1) as hours_waiting
      into v_target
      from master_store_private.wa_threads t
      left join master_store_private.wa_contacts c on c.phone = t.phone
      cross join lateral (
        select m.direction, m.body, m.created_at
        from master_store_private.wa_messages m
        where m.thread_id = t.id
        order by m.created_at desc
        limit 1
      ) lm
      where lm.direction = 'inbound'
        and lm.created_at between now() - interval '7 days' and now() - interval '4 hours'
        and coalesce(c.opt_out, false) = false
        and coalesce(c.ai_paused, false) = false
        and not master_store_private.wa_is_blocked_proactive_phone(t.phone, v_owner)
        and not exists (
          select 1 from master_store_private.wa_proactive_log l
          where l.phone = t.phone
            and (
              (l.status = 'sent' and l.sent_at > now() - v_cooldown)
              or (l.status = 'skipped' and l.error_message = 'not_on_whatsapp' and l.created_at > now() - interval '30 days')
            )
        )
      order by lm.created_at desc
      limit 1;
      if found then v_found := true; end if;
    end if;

    -- Priority 2: Subscription renewals (expiring in 3 days or expired within 14 days)
    if coalesce((v_modes->>'renewal')::boolean, true) and not v_found then
      select
        norm.phone,
        coalesce(nullif(c.name, ''), nullif(wc.display_name, ''), '') as customer_name,
        'renewal'::text as mode,
        coalesce(s.product, '') as product,
        coalesce(s.plan, '') as plan,
        0::numeric as owed_egp,
        s.ends_on,
        ''::text as last_message,
        0::numeric as hours_waiting
      into v_target
      from public.master_crm_subscriptions s
      join public.master_crm_contacts c on c.id = s.contact_id
      cross join lateral (select master_store_private.wa_normalize_phone(c.phone) as phone) norm
      left join master_store_private.wa_contacts wc on wc.phone = norm.phone
      where norm.phone is not null
        and s.payment_status = 'paid'
        and coalesce(s.lifecycle, 'active') <> 'cancelled'
        and s.ends_on between current_date - 14 and current_date + 3
        and coalesce(wc.opt_out, false) = false
        and coalesce(wc.ai_paused, false) = false
        and not master_store_private.wa_is_blocked_proactive_phone(norm.phone, v_owner)
        and not exists (
          select 1 from master_store_private.wa_messages m
          where m.phone = norm.phone and m.created_at > now() - interval '24 hours'
        )
        and not exists (
          select 1 from master_store_private.wa_proactive_log l
          where l.phone = norm.phone
            and (
              (l.status = 'sent' and l.sent_at > now() - v_cooldown)
              or (l.status = 'skipped' and l.error_message = 'not_on_whatsapp' and l.created_at > now() - interval '30 days')
            )
        )
      order by abs(s.ends_on - current_date) asc, s.created_at desc
      limit 1;
      if found then v_found := true; end if;
    end if;

    -- Priority 3: Recent unpaid CRM orders (24h..30d) or warm WhatsApp inquiries (24h..14d)
    if coalesce((v_modes->>'unpaid_or_lead')::boolean, true) and not v_found then
      select
        norm.phone,
        coalesce(nullif(c.name, ''), nullif(wc.display_name, ''), '') as customer_name,
        'unpaid_or_lead'::text as mode,
        coalesce(s.product, '') as product,
        coalesce(s.plan, '') as plan,
        round(coalesce(s.amount_piasters, 0)::numeric / 100.0, 2) as owed_egp,
        null::date as ends_on,
        ''::text as last_message,
        round(extract(epoch from (now() - s.created_at)) / 3600.0, 1) as hours_waiting
      into v_target
      from public.master_crm_subscriptions s
      join public.master_crm_contacts c on c.id = s.contact_id
      cross join lateral (select master_store_private.wa_normalize_phone(c.phone) as phone) norm
      left join master_store_private.wa_contacts wc on wc.phone = norm.phone
      where norm.phone is not null
        and s.payment_status = 'unpaid'
        and coalesce(s.lifecycle, 'pending') <> 'cancelled'
        and s.created_at between now() - interval '30 days' and now() - interval '24 hours'
        and coalesce(wc.opt_out, false) = false
        and coalesce(wc.ai_paused, false) = false
        and not master_store_private.wa_is_blocked_proactive_phone(norm.phone, v_owner)
        and not exists (
          select 1 from master_store_private.wa_messages m
          where m.phone = norm.phone and m.created_at > now() - interval '24 hours'
        )
        and not exists (
          select 1 from master_store_private.wa_proactive_log l
          where l.phone = norm.phone
            and (
              (l.status = 'sent' and l.sent_at > now() - v_cooldown)
              or (l.status = 'skipped' and l.error_message = 'not_on_whatsapp' and l.created_at > now() - interval '30 days')
            )
        )
      order by s.created_at desc
      limit 1;
      if found then v_found := true; end if;
    end if;

    -- Priority 3b: Warm WhatsApp leads (inquired 24h..14d ago, no recent activity)
    if coalesce((v_modes->>'unpaid_or_lead')::boolean, true) and not v_found then
      select
        t.phone,
        coalesce(nullif(wc.display_name, ''), '') as customer_name,
        'unpaid_or_lead'::text as mode,
        coalesce(t.lead_product_id, '') as product,
        ''::text as plan,
        0::numeric as owed_egp,
        null::date as ends_on,
        left(t.last_preview, 220) as last_message,
        round(extract(epoch from (now() - t.last_message_at)) / 3600.0, 1) as hours_waiting
      into v_target
      from master_store_private.wa_threads t
      join master_store_private.wa_contacts wc on wc.phone = t.phone
      where t.last_message_at between now() - interval '14 days' and now() - interval '24 hours'
        and coalesce(wc.opt_out, false) = false
        and coalesce(wc.ai_paused, false) = false
        and not master_store_private.wa_is_blocked_proactive_phone(t.phone, v_owner)
        and not exists (
          select 1 from master_store_private.wa_proactive_log l
          where l.phone = t.phone
            and (
              (l.status = 'sent' and l.sent_at > now() - v_cooldown)
              or (l.status = 'skipped' and l.error_message = 'not_on_whatsapp' and l.created_at > now() - interval '30 days')
            )
        )
      order by t.last_message_at desc
      limit 1;
      if found then v_found := true; end if;
    end if;

    -- Priority 4: Smart personalized offers for existing store customers (CRM / orders / WA contacts)
    if coalesce((v_modes->>'smart_offer')::boolean, true) and not v_found then
      with pool as (
        select
          master_store_private.wa_normalize_phone(c.phone) as phone,
          coalesce(nullif(c.name, ''), '') as customer_name,
          coalesce((
            select s.product from public.master_crm_subscriptions s
            where s.contact_id = c.id order by s.created_at desc limit 1
          ), '') as last_product,
          c.created_at as ref_at
        from public.master_crm_contacts c
        union all
        select
          master_store_private.wa_normalize_phone(o.customer->>'phone') as phone,
          coalesce(nullif(o.customer->>'name', ''), '') as customer_name,
          coalesce(o.product, '') as last_product,
          o.created_at as ref_at
        from public.master_store_orders o
        union all
        select
          wc.phone,
          coalesce(nullif(wc.display_name, ''), '') as customer_name,
          coalesce((select t.lead_product_id from master_store_private.wa_threads t where t.phone = wc.phone limit 1), '') as last_product,
          wc.created_at as ref_at
        from master_store_private.wa_contacts wc
      ),
      dedup as (
        select distinct on (phone)
          phone, customer_name, last_product, ref_at
        from pool
        where phone is not null
        order by phone, (case when customer_name <> '' then 0 else 1 end), ref_at desc
      )
      select
        d.phone,
        coalesce(nullif(d.customer_name, ''), nullif(wc.display_name, ''), '') as customer_name,
        'smart_offer'::text as mode,
        d.last_product as product,
        ''::text as plan,
        0::numeric as owed_egp,
        null::date as ends_on,
        ''::text as last_message,
        0::numeric as hours_waiting
      into v_target
      from dedup d
      left join master_store_private.wa_contacts wc on wc.phone = d.phone
      left join lateral (
        select max(l.sent_at) as last_sent_at
        from master_store_private.wa_proactive_log l
        where l.phone = d.phone and l.status = 'sent'
      ) lp on true
      where coalesce(wc.opt_out, false) = false
        and coalesce(wc.ai_paused, false) = false
        and not master_store_private.wa_is_blocked_proactive_phone(d.phone, v_owner)
        and (lp.last_sent_at is null or lp.last_sent_at < now() - v_cooldown)
        and not exists (
          select 1 from master_store_private.wa_messages m
          where m.phone = d.phone and m.created_at > now() - interval '48 hours'
        )
        and not exists (
          select 1 from master_store_private.wa_proactive_log l
          where l.phone = d.phone and l.status = 'skipped' and l.error_message = 'not_on_whatsapp' and l.created_at > now() - interval '30 days'
        )
      order by lp.last_sent_at asc nulls first, d.ref_at desc
      limit 1;
      if found then v_found := true; end if;
    end if;

    if not v_found then
      return jsonb_build_object('status', 'idle', 'sent_today', v_pro_today, 'daily_cap', v_s.proactive_daily_cap);
    end if;

    insert into master_store_private.wa_proactive_log(phone, customer_name, mode, status, product_name)
    values (v_target.phone, left(coalesce(v_target.customer_name, ''), 120), v_target.mode, 'claimed', left(coalesce(v_target.product, ''), 160))
    returning id into v_job_id;

    select coalesce(jsonb_agg(jsonb_build_object(
      'role', case when m.direction = 'inbound' then 'user' else 'assistant' end,
      'content', left(m.body, 800),
      'speaker', case when m.direction = 'inbound' then 'customer' when m.reply_mode = 'human' then 'owner_human' else 'bot' end,
      'at', m.created_at
    ) order by m.created_at asc), '[]'::jsonb)
    into v_recent
    from (
      select direction, reply_mode, body, created_at
      from master_store_private.wa_messages
      where phone = v_target.phone
      order by created_at desc
      limit 12
    ) m;

    return jsonb_build_object(
      'status', 'claimed',
      'job_id', v_job_id,
      'sent_today', v_pro_today,
      'daily_cap', v_s.proactive_daily_cap,
      'target', jsonb_build_object(
        'phone', v_target.phone,
        'customer_name', coalesce(v_target.customer_name, ''),
        'mode', v_target.mode,
        'product', coalesce(v_target.product, ''),
        'plan', coalesce(v_target.plan, ''),
        'owed_egp', coalesce(v_target.owed_egp, 0),
        'ends_on', v_target.ends_on,
        'last_message', coalesce(v_target.last_message, ''),
        'hours_waiting', coalesce(v_target.hours_waiting, 0)
      ),
      'customer_context', master_store_private.wa_customer_dossier(v_target.phone),
      'recent_messages', v_recent,
      'settings', to_jsonb(v_s)
    );
  end if;

  if op = 'finish_proactive_target' then
    select * into v_log from master_store_private.wa_proactive_log where id = (args->>'job_id')::uuid for update;
    if not found then return jsonb_build_object('ok', false); end if;

    v_ok := coalesce((args->>'ok')::boolean, false);
    v_status := case
      when v_ok then 'sent'
      when coalesce((args->>'skipped')::boolean, false) then 'skipped'
      else 'failed'
    end;
    v_body := left(trim(coalesce(args->>'body', '')), 4000);
    v_ext := nullif(trim(coalesce(args->>'external_id', '')), '');

    update master_store_private.wa_proactive_log
    set
      status = v_status,
      product_id = left(coalesce(args->>'product_id', ''), 80),
      product_name = case when length(coalesce(args->>'product_name', '')) > 0 then left(args->>'product_name', 160) else product_name end,
      body = v_body,
      external_id = v_ext,
      error_message = left(coalesce(args->>'error', ''), 300),
      sent_at = case when v_status = 'sent' then now() else null end
    where id = v_log.id;

    if v_status = 'sent' and length(v_body) > 0 then
      insert into master_store_private.wa_contacts(phone, display_name, last_campaign_at, last_outbound_at, outbound_count)
      values (v_log.phone, v_log.customer_name, now(), now(), 1)
      on conflict (phone) do update set
        display_name = case when length(master_store_private.wa_contacts.display_name) = 0 and length(excluded.display_name) > 0 then excluded.display_name else master_store_private.wa_contacts.display_name end,
        last_campaign_at = now(),
        last_outbound_at = now(),
        outbound_count = master_store_private.wa_contacts.outbound_count + 1,
        updated_at = now();

      insert into master_store_private.wa_threads(phone, channel, last_message_at, last_preview, unread_count, lead_product_id)
      values (v_log.phone, 'baileys', now(), left(v_body, 280), 0, left(coalesce(args->>'product_id', ''), 80))
      on conflict (phone) do update set
        last_message_at = now(),
        last_preview = left(v_body, 280),
        unread_count = 0,
        lead_product_id = coalesce(nullif(left(coalesce(args->>'product_id', ''), 80), ''), master_store_private.wa_threads.lead_product_id)
      returning * into v_thread;

      insert into master_store_private.wa_messages(
        thread_id, phone, direction, channel, reply_mode, provider, model, external_id, body, metadata, delivery_status
      ) values (
        v_thread.id,
        v_log.phone,
        'outbound',
        'baileys',
        'campaign',
        'proactive_autopilot',
        left(coalesce(args->>'model', ''), 120),
        v_ext,
        v_body,
        jsonb_build_object('proactive_mode', v_log.mode, 'proactive_job_id', v_log.id, 'product_id', left(coalesce(args->>'product_id', ''), 80)),
        'sent'
      );

      update master_store_private.wa_settings
      set proactive_consecutive_failures = 0, updated_at = now()
      where id = 1;

      perform master_store_private.wa_bump_stat(p_campaign => 1, p_product_id => nullif(left(coalesce(args->>'product_id', ''), 80), ''));
    elsif v_status = 'failed' then
      update master_store_private.wa_settings
      set
        proactive_consecutive_failures = proactive_consecutive_failures + 1,
        proactive_enabled = case when proactive_consecutive_failures + 1 >= auto_pause_on_failures then false else proactive_enabled end,
        proactive_pause_reason = case when proactive_consecutive_failures + 1 >= auto_pause_on_failures then 'إيقاف أمان تلقائي بسبب تكرار أخطاء الإرسال (' || left(coalesce(args->>'error', ''), 120) || ')' else proactive_pause_reason end,
        updated_at = now()
      where id = 1;
      perform master_store_private.wa_bump_stat(p_failures => 1);
    end if;

    return jsonb_build_object('ok', true, 'status', v_status);
  end if;

  return master_store_private.wa_worker_before_proactive(op, args);
end;
$$;

revoke all on function master_store_private.wa_worker(text, jsonb) from public, anon, authenticated;
grant execute on function master_store_private.wa_worker(text, jsonb) to service_role;

alter function master_store_private.wa_admin(text, jsonb) rename to wa_admin_before_proactive;

create or replace function master_store_private.wa_admin(op text, args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res jsonb;
begin
  if not exists (select 1 from public.master_store_admins where user_id = auth.uid()) then
    raise exception 'ADMIN_REQUIRED';
  end if;

  if op = 'proactive_summary' then
    return master_store_private.wa_proactive_summary();
  end if;

  v_res := master_store_private.wa_admin_before_proactive(op, args);

  if op = 'save_settings' then
    update master_store_private.wa_settings
    set
      proactive_enabled = coalesce((args->>'proactive_enabled')::boolean, proactive_enabled),
      proactive_daily_cap = least(15, greatest(1, coalesce((args->>'proactive_daily_cap')::integer, proactive_daily_cap))),
      proactive_hourly_cap = least(5, greatest(1, coalesce((args->>'proactive_hourly_cap')::integer, proactive_hourly_cap))),
      proactive_window_start = least(23, greatest(0, coalesce((args->>'proactive_window_start')::integer, proactive_window_start))),
      proactive_window_end = least(23, greatest(0, coalesce((args->>'proactive_window_end')::integer, proactive_window_end))),
      proactive_cooldown_days = least(90, greatest(1, coalesce((args->>'proactive_cooldown_days')::integer, proactive_cooldown_days))),
      proactive_min_gap_min = least(240, greatest(5, coalesce((args->>'proactive_min_gap_min')::integer, proactive_min_gap_min))),
      proactive_modes = case when jsonb_typeof(args->'proactive_modes') = 'object' then proactive_modes || (args->'proactive_modes') else proactive_modes end,
      proactive_consecutive_failures = case when coalesce((args->>'proactive_enabled')::boolean, proactive_enabled) then 0 else proactive_consecutive_failures end,
      proactive_pause_reason = case when coalesce((args->>'proactive_enabled')::boolean, proactive_enabled) then '' else proactive_pause_reason end,
      updated_at = now()
    where id = 1;
    return jsonb_build_object('ok', true, 'settings', (select to_jsonb(s) from master_store_private.wa_settings s where id = 1));
  end if;

  if op = 'dashboard' then
    return v_res || jsonb_build_object('proactive_summary', master_store_private.wa_proactive_summary());
  end if;

  return v_res;
end;
$$;

revoke all on function master_store_private.wa_admin(text, jsonb) from public, anon, authenticated;
grant execute on function master_store_private.wa_admin(text, jsonb) to authenticated;
