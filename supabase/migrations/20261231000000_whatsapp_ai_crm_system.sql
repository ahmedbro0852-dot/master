-- Master Store WhatsApp AI Sales, Broadcast CRM & Analytics System
-- Isolated inside master_store_private; accessed only via admin-checked RPCs or service_role worker RPC.

create schema if not exists master_store_private;
revoke all on schema master_store_private from public, anon;
grant usage on schema master_store_private to authenticated, service_role;

create or replace function master_store_private.wa_normalize_phone(raw text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  normalized text;
  digits text;
begin
  if raw is null then
    return null;
  end if;
  normalized := translate(trim(raw), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789');
  digits := regexp_replace(normalized, '[^0-9]', '', 'g');
  if digits like '00%' then
    digits := substring(digits from 3);
  end if;
  if digits ~ '^01[0125][0-9]{8}$' then
    digits := '20' || substring(digits from 2);
  elsif digits ~ '^1[0125][0-9]{8}$' then
    digits := '20' || digits;
  end if;
  if length(digits) < 8 or length(digits) > 16 then
    return null;
  end if;
  return digits;
end;
$$;
revoke all on function master_store_private.wa_normalize_phone(text) from public, anon, authenticated;

create table if not exists master_store_private.wa_settings (
  id integer primary key check (id = 1),
  bot_enabled boolean not null default true,
  channel_mode text not null default 'hybrid' check (channel_mode in ('hybrid', 'baileys', 'meta_cloud', 'assisted')),
  ai_provider text not null default 'hybrid' check (ai_provider in ('hybrid', 'ollama', 'openai_compatible', 'gemini', 'groq', 'openrouter', 'darkapi', 'catalog_only')),
  ai_model text not null default '' check (length(ai_model) <= 120),
  system_persona text not null default '' check (length(system_persona) <= 2000),
  auto_reply_cooldown_sec integer not null default 3 check (auto_reply_cooldown_sec between 0 and 300),
  daily_broadcast_cap integer not null default 5 check (daily_broadcast_cap between 1 and 500),
  hourly_broadcast_cap integer not null default 2 check (hourly_broadcast_cap between 1 and 120),
  min_delay_sec integer not null default 180 check (min_delay_sec between 5 and 3600),
  max_delay_sec integer not null default 480 check (max_delay_sec between 10 and 3600),
  quiet_hours_start integer not null default 22 check (quiet_hours_start between 0 and 23),
  quiet_hours_end integer not null default 10 check (quiet_hours_end between 0 and 23),
  auto_pause_on_failures integer not null default 3 check (auto_pause_on_failures between 1 and 20),
  recipient_cooldown_hours integer not null default 72 check (recipient_cooldown_hours between 1 and 720),
  updated_at timestamptz not null default now(),
  check (max_delay_sec >= min_delay_sec)
);
insert into master_store_private.wa_settings(id) values (1) on conflict (id) do nothing;

create table if not exists master_store_private.wa_contacts (
  phone text primary key,
  display_name text not null default '' check (length(display_name) <= 120),
  crm_contact_id uuid references public.master_crm_contacts(id) on delete set null,
  opt_out boolean not null default false,
  opt_out_at timestamptz,
  opt_out_reason text not null default '' check (length(opt_out_reason) <= 200),
  ai_paused boolean not null default false,
  tags text[] not null default '{}',
  last_inbound_at timestamptz,
  last_outbound_at timestamptz,
  last_campaign_at timestamptz,
  last_intent text not null default '' check (length(last_intent) <= 80),
  inbound_count integer not null default 0 check (inbound_count >= 0),
  outbound_count integer not null default 0 check (outbound_count >= 0),
  orders_count integer not null default 0 check (orders_count >= 0),
  notes text not null default '' check (length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists master_store_private.wa_threads (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique references master_store_private.wa_contacts(phone) on delete cascade,
  channel text not null default 'baileys' check (channel in ('baileys', 'meta_cloud', 'assisted', 'simulator')),
  status text not null default 'open' check (status in ('open', 'handoff', 'closed')),
  last_message_at timestamptz not null default now(),
  last_preview text not null default '' check (length(last_preview) <= 280),
  unread_count integer not null default 0 check (unread_count >= 0),
  lead_product_id text not null default '' check (length(lead_product_id) <= 100),
  lead_stage text not null default 'inquiry' check (lead_stage in ('inquiry', 'quoted', 'checkout_link', 'ordered', 'support', 'opt_out')),
  created_at timestamptz not null default now()
);
create index if not exists wa_threads_last_msg_idx on master_store_private.wa_threads(last_message_at desc);

create table if not exists master_store_private.wa_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references master_store_private.wa_threads(id) on delete cascade,
  phone text not null,
  direction text not null check (direction in ('inbound', 'outbound')),
  channel text not null check (channel in ('baileys', 'meta_cloud', 'assisted', 'simulator')),
  reply_mode text check (reply_mode in ('ai', 'catalog', 'human', 'campaign', 'template', 'system')),
  provider text not null default '' check (length(provider) <= 60),
  model text not null default '' check (length(model) <= 120),
  external_id text,
  body text not null check (length(body) between 1 and 8000),
  metadata jsonb not null default '{}'::jsonb,
  delivery_status text not null default 'received' check (delivery_status in ('received', 'queued', 'sent', 'delivered', 'read', 'failed')),
  latency_ms integer check (latency_ms is null or latency_ms >= 0),
  created_at timestamptz not null default now()
);
create index if not exists wa_messages_thread_created_idx on master_store_private.wa_messages(thread_id, created_at desc);
create unique index if not exists wa_messages_external_id_uidx on master_store_private.wa_messages(channel, external_id) where external_id is not null and external_id <> '';

create table if not exists master_store_private.wa_outbound_queue (
  id uuid primary key default gen_random_uuid(),
  phone text not null,
  channel text not null default 'baileys' check (channel in ('baileys', 'meta_cloud')),
  body text not null check (length(body) between 1 and 4096),
  status text not null default 'pending' check (status in ('pending', 'claimed', 'sent', 'failed')),
  error_message text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists wa_outbound_queue_pending_idx on master_store_private.wa_outbound_queue(status, created_at) where status = 'pending';

create table if not exists master_store_private.wa_campaigns (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 2 and 140),
  segment text not null check (segment in ('all_opted_in', 'previous_buyers', 'expiring_soon', 'expired_subscriptions', 'warranty_soon', 'unpaid_followup', 'custom_list')),
  product_id text not null default '' check (length(product_id) <= 100),
  message_variants jsonb not null check (jsonb_typeof(message_variants) = 'array' and jsonb_array_length(message_variants) between 1 and 5),
  include_stop_footer boolean not null default true,
  status text not null default 'draft' check (status in ('draft', 'running', 'paused', 'completed', 'cancelled', 'safety_paused')),
  pause_reason text not null default '',
  daily_cap integer not null default 5 check (daily_cap between 1 and 500),
  min_delay_sec integer not null default 180 check (min_delay_sec between 5 and 3600),
  max_delay_sec integer not null default 480 check (max_delay_sec between 10 and 3600),
  consecutive_failures integer not null default 0 check (consecutive_failures >= 0),
  total_targets integer not null default 0 check (total_targets >= 0),
  sent_count integer not null default 0 check (sent_count >= 0),
  delivered_count integer not null default 0 check (delivered_count >= 0),
  failed_count integer not null default 0 check (failed_count >= 0),
  reply_count integer not null default 0 check (reply_count >= 0),
  optout_count integer not null default 0 check (optout_count >= 0),
  created_by uuid references auth.users(id),
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (max_delay_sec >= min_delay_sec)
);

create table if not exists master_store_private.wa_campaign_recipients (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references master_store_private.wa_campaigns(id) on delete cascade,
  phone text not null,
  customer_name text not null default '',
  product_name text not null default '',
  plan_name text not null default '',
  ends_on date,
  rendered_message text not null check (length(rendered_message) between 1 and 4096),
  variant_index integer not null default 0 check (variant_index >= 0),
  status text not null default 'pending' check (status in ('pending', 'claimed', 'sent', 'delivered', 'failed', 'skipped_optout', 'skipped_cooldown', 'cancelled')),
  error_message text,
  attempts integer not null default 0 check (attempts >= 0),
  scheduled_after timestamptz not null default now(),
  sent_at timestamptz,
  external_id text,
  unique (campaign_id, phone)
);
create index if not exists wa_campaign_recipients_queue_idx on master_store_private.wa_campaign_recipients(campaign_id, status, scheduled_after);

create table if not exists master_store_private.wa_daily_stats (
  day date primary key,
  inbound_messages bigint not null default 0,
  outbound_ai bigint not null default 0,
  outbound_catalog bigint not null default 0,
  outbound_human bigint not null default 0,
  outbound_campaign bigint not null default 0,
  campaign_failures bigint not null default 0,
  opt_outs bigint not null default 0,
  checkout_links_sent bigint not null default 0,
  conversions bigint not null default 0,
  avg_latency_ms bigint not null default 0,
  latency_samples bigint not null default 0,
  product_hits jsonb not null default '{}'::jsonb
);

create table if not exists master_store_private.wa_worker_heartbeat (
  worker_id text primary key,
  channel text not null default 'baileys',
  connection_state text not null default 'disconnected' check (connection_state in ('disconnected', 'qr_pending', 'connected', 'reconnecting', 'banned_warning')),
  phone_number text not null default '',
  qr_payload text not null default '',
  last_error text not null default '',
  sent_today integer not null default 0,
  sent_this_hour integer not null default 0,
  updated_at timestamptz not null default now()
);

revoke all on
  master_store_private.wa_settings,
  master_store_private.wa_contacts,
  master_store_private.wa_threads,
  master_store_private.wa_messages,
  master_store_private.wa_outbound_queue,
  master_store_private.wa_campaigns,
  master_store_private.wa_campaign_recipients,
  master_store_private.wa_daily_stats,
  master_store_private.wa_worker_heartbeat
from public, anon, authenticated;

grant all on
  master_store_private.wa_settings,
  master_store_private.wa_contacts,
  master_store_private.wa_threads,
  master_store_private.wa_messages,
  master_store_private.wa_outbound_queue,
  master_store_private.wa_campaigns,
  master_store_private.wa_campaign_recipients,
  master_store_private.wa_daily_stats,
  master_store_private.wa_worker_heartbeat
to service_role;

create or replace function master_store_private.wa_bump_stat(
  p_inbound bigint default 0,
  p_ai bigint default 0,
  p_catalog bigint default 0,
  p_human bigint default 0,
  p_campaign bigint default 0,
  p_failures bigint default 0,
  p_optouts bigint default 0,
  p_checkout bigint default 0,
  p_conversions bigint default 0,
  p_latency_ms integer default null,
  p_product_id text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'Africa/Cairo')::date;
  v_hits jsonb;
  v_pid text := nullif(trim(coalesce(p_product_id, '')), '');
  v_prev_avg bigint;
  v_prev_n bigint;
begin
  insert into master_store_private.wa_daily_stats(day) values (v_day) on conflict (day) do nothing;
  select avg_latency_ms, latency_samples, product_hits into v_prev_avg, v_prev_n, v_hits
  from master_store_private.wa_daily_stats where day = v_day for update;

  if v_pid is not null then
    v_hits := jsonb_set(
      coalesce(v_hits, '{}'::jsonb),
      array[v_pid],
      to_jsonb(coalesce((v_hits->>v_pid)::bigint, 0) + 1),
      true
    );
  end if;

  update master_store_private.wa_daily_stats
  set
    inbound_messages = inbound_messages + greatest(0, coalesce(p_inbound, 0)),
    outbound_ai = outbound_ai + greatest(0, coalesce(p_ai, 0)),
    outbound_catalog = outbound_catalog + greatest(0, coalesce(p_catalog, 0)),
    outbound_human = outbound_human + greatest(0, coalesce(p_human, 0)),
    outbound_campaign = outbound_campaign + greatest(0, coalesce(p_campaign, 0)),
    campaign_failures = campaign_failures + greatest(0, coalesce(p_failures, 0)),
    opt_outs = opt_outs + greatest(0, coalesce(p_optouts, 0)),
    checkout_links_sent = checkout_links_sent + greatest(0, coalesce(p_checkout, 0)),
    conversions = conversions + greatest(0, coalesce(p_conversions, 0)),
    latency_samples = case when p_latency_ms is not null and p_latency_ms >= 0 then v_prev_n + 1 else v_prev_n end,
    avg_latency_ms = case
      when p_latency_ms is not null and p_latency_ms >= 0 then round(((v_prev_avg * v_prev_n)::numeric + p_latency_ms) / (v_prev_n + 1))::bigint
      else v_prev_avg
    end,
    product_hits = coalesce(v_hits, product_hits)
  where day = v_day;
end;
$$;
revoke all on function master_store_private.wa_bump_stat(bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, integer, text) from public, anon, authenticated;

create or replace function master_store_private.wa_audience_rows(p_segment text, p_product_id text default '', p_custom_list jsonb default '[]'::jsonb)
returns table(
  phone text,
  customer_name text,
  product_name text,
  plan_name text,
  ends_on date,
  source text,
  opt_out boolean,
  cooldown_active boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_cooldown integer := 72;
  v_prod text := lower(trim(coalesce(p_product_id, '')));
begin
  select recipient_cooldown_hours into v_cooldown from master_store_private.wa_settings where id = 1;
  v_cooldown := coalesce(v_cooldown, 72);

  if p_segment = 'custom_list' then
    return query
    with raw_custom as (
      select
        master_store_private.wa_normalize_phone(x->>'phone') as norm_phone,
        left(trim(coalesce(x->>'name', '')), 120) as cname,
        left(trim(coalesce(x->>'product', '')), 160) as pname
      from jsonb_array_elements(coalesce(p_custom_list, '[]'::jsonb)) x
    ),
    dedup as (
      select distinct on (rc.norm_phone)
        rc.norm_phone, rc.cname, rc.pname
      from raw_custom rc
      where rc.norm_phone is not null
    )
    select
      d.norm_phone,
      coalesce(nullif(d.cname, ''), nullif(wc.display_name, ''), 'عميلنا العزيز'),
      coalesce(nullif(d.pname, ''), 'خدمات MASTER STORE'),
      ''::text,
      null::date,
      'custom_list'::text,
      coalesce(wc.opt_out, false),
      (wc.last_campaign_at is not null and wc.last_campaign_at > now() - make_interval(hours => v_cooldown))
    from dedup d
    left join master_store_private.wa_contacts wc on wc.phone = d.norm_phone;
    return;
  end if;

  return query
  with crm_rows as (
    select
      master_store_private.wa_normalize_phone(c.phone) as norm_phone,
      c.name as cname,
      s.product as pname,
      s.plan as plname,
      s.ends_on,
      s.warranty_ends_on,
      s.lifecycle,
      s.payment_status,
      s.created_at,
      'crm'::text as src
    from public.master_crm_contacts c
    left join public.master_crm_subscriptions s on s.contact_id = c.id
    where nullif(trim(c.phone), '') is not null
  ),
  order_rows as (
    select
      master_store_private.wa_normalize_phone(o.customer->>'phone') as norm_phone,
      coalesce(nullif(trim(o.customer->>'name'), ''), 'عميل المتجر') as cname,
      o.product as pname,
      o.plan as plname,
      null::date as ends_on,
      null::date as warranty_ends_on,
      case when o.status = 'completed' then 'active' when o.status = 'cancelled' then 'cancelled' else 'pending' end as lifecycle,
      case when o.status in ('processing', 'completed') then 'paid' else 'unpaid' end as payment_status,
      o.created_at,
      'order'::text as src
    from public.master_store_orders o
    where nullif(trim(coalesce(o.customer->>'phone', '')), '') is not null
  ),
  wa_rows as (
    select
      wc.phone as norm_phone,
      coalesce(nullif(wc.display_name, ''), 'عميلنا العزيز') as cname,
      ''::text as pname,
      ''::text as plname,
      null::date as ends_on,
      null::date as warranty_ends_on,
      'active'::text as lifecycle,
      'paid'::text as payment_status,
      coalesce(wc.last_inbound_at, wc.created_at) as created_at,
      'whatsapp'::text as src
    from master_store_private.wa_contacts wc
  ),
  combined as (
    select * from crm_rows
    union all
    select * from order_rows
    union all
    select * from wa_rows
  ),
  filtered as (
    select *
    from combined cb
    where cb.norm_phone is not null
      and (v_prod = '' or strpos(lower(coalesce(cb.pname, '')), v_prod) > 0)
      and (
        (p_segment = 'all_opted_in')
        or (p_segment = 'previous_buyers' and cb.payment_status = 'paid' and cb.src in ('crm', 'order'))
        or (p_segment = 'expiring_soon' and cb.lifecycle = 'active' and cb.ends_on is not null and cb.ends_on > v_today and cb.ends_on <= v_today + 14)
        or (p_segment = 'expired_subscriptions' and ((cb.lifecycle = 'active' and cb.ends_on is not null and cb.ends_on <= v_today and cb.ends_on >= v_today - 90) or cb.lifecycle = 'finished'))
        or (p_segment = 'warranty_soon' and cb.lifecycle = 'active' and cb.warranty_ends_on is not null and cb.warranty_ends_on > v_today and cb.warranty_ends_on <= v_today + 7)
        or (p_segment = 'unpaid_followup' and cb.payment_status = 'unpaid' and cb.lifecycle <> 'cancelled')
      )
  ),
  dedup as (
    select distinct on (f.norm_phone)
      f.norm_phone,
      coalesce(nullif(f.cname, ''), 'عميلنا العزيز') as cname,
      coalesce(nullif(f.pname, ''), 'اشتراكات MASTER STORE') as pname,
      coalesce(f.plname, '') as plname,
      f.ends_on,
      f.src
    from filtered f
    order by f.norm_phone, f.created_at desc nulls last
  )
  select
    d.norm_phone,
    d.cname,
    d.pname,
    d.plname,
    d.ends_on,
    d.src,
    coalesce(wc.opt_out, false),
    (wc.last_campaign_at is not null and wc.last_campaign_at > now() - make_interval(hours => v_cooldown))
  from dedup d
  left join master_store_private.wa_contacts wc on wc.phone = d.norm_phone;
end;
$$;
revoke all on function master_store_private.wa_audience_rows(text, text, jsonb) from public, anon, authenticated;

create or replace function master_store_private.wa_admin(op text, args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := auth.uid();
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_settings master_store_private.wa_settings;
  v_phone text;
  v_thread master_store_private.wa_threads;
  v_contact master_store_private.wa_contacts;
  v_camp master_store_private.wa_campaigns;
  v_variants jsonb;
  v_footer text := E'\n\nلإيقاف الرسائل الإعلانية في أي وقت أرسل: إيقاف';
  v_seg text;
  v_prod text;
  v_days integer;
  v_cutoff date;
  v_total integer := 0;
  v_optout integer := 0;
  v_cooldown integer := 0;
  v_idx integer := 0;
  v_rec record;
  v_msg text;
  v_var text;
  v_var_count integer;
  v_msg_id uuid;
  v_search text;
  v_filter text;
begin
  if u is null or not exists (select 1 from public.master_store_admins where user_id = u) then
    raise exception 'ADMIN_REQUIRED';
  end if;

  if op = 'dashboard' then
    v_days := coalesce((args->>'days')::integer, 30);
    if v_days not in (1, 7, 30, 90) then v_days := 30; end if;
    v_cutoff := v_today - (v_days - 1);
    v_search := lower(trim(coalesce(args->>'search', '')));
    v_filter := coalesce(args->>'filter', 'all');

    select * into v_settings from master_store_private.wa_settings where id = 1;

    return jsonb_build_object(
      'settings', to_jsonb(v_settings),
      'workers', coalesce((select jsonb_agg(to_jsonb(w) order by w.updated_at desc) from master_store_private.wa_worker_heartbeat w), '[]'::jsonb),
      'today', coalesce((select to_jsonb(d) from master_store_private.wa_daily_stats d where d.day = v_today), jsonb_build_object('day', v_today, 'inbound_messages', 0, 'outbound_ai', 0, 'outbound_catalog', 0, 'outbound_human', 0, 'outbound_campaign', 0, 'campaign_failures', 0, 'opt_outs', 0, 'checkout_links_sent', 0, 'conversions', 0, 'avg_latency_ms', 0)),
      'summary', (
        select jsonb_build_object(
          'days', v_days,
          'inbound', coalesce(sum(inbound_messages), 0),
          'ai_replies', coalesce(sum(outbound_ai), 0),
          'catalog_replies', coalesce(sum(outbound_catalog), 0),
          'human_replies', coalesce(sum(outbound_human), 0),
          'campaign_sent', coalesce(sum(outbound_campaign), 0),
          'campaign_failures', coalesce(sum(campaign_failures), 0),
          'opt_outs', coalesce(sum(opt_outs), 0),
          'checkout_links', coalesce(sum(checkout_links_sent), 0),
          'avg_latency_ms', coalesce(round(sum(avg_latency_ms * latency_samples)::numeric / nullif(sum(latency_samples), 0)), 0),
          'total_contacts', (select count(*) from master_store_private.wa_contacts),
          'opted_out_contacts', (select count(*) from master_store_private.wa_contacts where opt_out),
          'handoff_threads', (select count(*) from master_store_private.wa_threads where status = 'handoff'),
          'matched_orders', (
            select count(*) from public.master_store_orders o
            where o.created_at >= (v_cutoff::timestamp at time zone 'Africa/Cairo')
              and exists (
                select 1 from master_store_private.wa_contacts wc
                where wc.phone = master_store_private.wa_normalize_phone(o.customer->>'phone')
              )
          ),
          'matched_revenue_piasters', (
            select coalesce(sum(o.amount_piasters), 0) from public.master_store_orders o
            where o.created_at >= (v_cutoff::timestamp at time zone 'Africa/Cairo') and o.status = 'completed'
              and exists (
                select 1 from master_store_private.wa_contacts wc
                where wc.phone = master_store_private.wa_normalize_phone(o.customer->>'phone')
              )
          )
        )
        from master_store_private.wa_daily_stats
        where day >= v_cutoff
      ),
      'series', coalesce((
        select jsonb_agg(jsonb_build_object(
          'day', d.day,
          'inbound', d.inbound_messages,
          'ai', d.outbound_ai,
          'catalog', d.outbound_catalog,
          'human', d.outbound_human,
          'campaign', d.outbound_campaign,
          'checkout', d.checkout_links_sent
        ) order by d.day)
        from master_store_private.wa_daily_stats d
        where d.day >= v_cutoff
      ), '[]'::jsonb),
      'top_products', coalesce((
        select jsonb_agg(t) from (
          select kv.key as product_id, sum((kv.value)::bigint) as hits
          from master_store_private.wa_daily_stats d,
               lateral jsonb_each_text(d.product_hits) kv
          where d.day >= v_cutoff
          group by kv.key
          order by hits desc
          limit 8
        ) t
      ), '[]'::jsonb),
      'threads', coalesce((
        select jsonb_agg(t) from (
          select
            th.id, th.phone, th.channel, th.status, th.last_message_at, th.last_preview,
            th.unread_count, th.lead_product_id, th.lead_stage,
            c.display_name, c.opt_out, c.ai_paused, c.inbound_count, c.outbound_count, c.last_intent
          from master_store_private.wa_threads th
          join master_store_private.wa_contacts c on c.phone = th.phone
          where (v_search = '' or strpos(lower(th.phone || ' ' || c.display_name || ' ' || th.last_preview || ' ' || th.lead_product_id), v_search) > 0)
            and (
              v_filter = 'all'
              or (v_filter = 'handoff' and (th.status = 'handoff' or c.ai_paused))
              or (v_filter = 'checkout' and th.lead_stage in ('quoted', 'checkout_link', 'ordered'))
              or (v_filter = 'opt_out' and c.opt_out)
            )
          order by th.last_message_at desc
          limit 100
        ) t
      ), '[]'::jsonb),
      'campaigns', coalesce((
        select jsonb_agg(to_jsonb(cp) order by cp.created_at desc)
        from (select * from master_store_private.wa_campaigns order by created_at desc limit 40) cp
      ), '[]'::jsonb)
    );
  end if;

  if op = 'thread_messages' then
    v_phone := master_store_private.wa_normalize_phone(args->>'phone');
    if v_phone is null then raise exception 'INVALID_PHONE'; end if;
    select * into v_contact from master_store_private.wa_contacts where phone = v_phone;
    select * into v_thread from master_store_private.wa_threads where phone = v_phone;
    if found then
      update master_store_private.wa_threads set unread_count = 0 where id = v_thread.id;
    end if;
    return jsonb_build_object(
      'contact', to_jsonb(v_contact),
      'thread', to_jsonb(v_thread),
      'messages', coalesce((
        select jsonb_agg(to_jsonb(m) order by m.created_at asc)
        from (
          select * from master_store_private.wa_messages
          where phone = v_phone
          order by created_at desc
          limit 100
        ) m
      ), '[]'::jsonb)
    );
  end if;

  if op = 'toggle_pause' then
    v_phone := master_store_private.wa_normalize_phone(args->>'phone');
    if v_phone is null then raise exception 'INVALID_PHONE'; end if;
    update master_store_private.wa_contacts
    set ai_paused = coalesce((args->>'paused')::boolean, not ai_paused), updated_at = now()
    where phone = v_phone
    returning * into v_contact;
    if not found then raise exception 'NOT_FOUND'; end if;
    update master_store_private.wa_threads
    set status = case when v_contact.ai_paused then 'handoff' else 'open' end
    where phone = v_phone;
    insert into public.master_store_admin_audit(admin_id, action, target, after_data)
    values (u, 'wa_toggle_pause', v_phone, jsonb_build_object('ai_paused', v_contact.ai_paused));
    return to_jsonb(v_contact);
  end if;

  if op = 'toggle_opt_out' then
    v_phone := master_store_private.wa_normalize_phone(args->>'phone');
    if v_phone is null then raise exception 'INVALID_PHONE'; end if;
    update master_store_private.wa_contacts
    set
      opt_out = coalesce((args->>'opt_out')::boolean, not opt_out),
      opt_out_at = case when coalesce((args->>'opt_out')::boolean, not opt_out) then now() else null end,
      opt_out_reason = case when coalesce((args->>'opt_out')::boolean, not opt_out) then 'admin_manual' else '' end,
      updated_at = now()
    where phone = v_phone
    returning * into v_contact;
    if not found then raise exception 'NOT_FOUND'; end if;
    insert into public.master_store_admin_audit(admin_id, action, target, after_data)
    values (u, 'wa_toggle_opt_out', v_phone, jsonb_build_object('opt_out', v_contact.opt_out));
    return to_jsonb(v_contact);
  end if;

  if op = 'queue_human_reply' then
    v_phone := master_store_private.wa_normalize_phone(args->>'phone');
    v_msg := trim(coalesce(args->>'body', ''));
    if v_phone is null or length(v_msg) < 1 or length(v_msg) > 4000 then
      raise exception 'INVALID_MESSAGE';
    end if;
    insert into master_store_private.wa_contacts(phone, display_name)
    values (v_phone, left(coalesce(args->>'name', ''), 120))
    on conflict (phone) do nothing;
    insert into master_store_private.wa_threads(phone, channel, status, last_message_at, last_preview)
    values (v_phone, coalesce(nullif(args->>'channel', ''), 'baileys'), 'handoff', now(), left(v_msg, 280))
    on conflict (phone) do update
      set last_message_at = now(), last_preview = left(v_msg, 280), unread_count = 0
    returning * into v_thread;

    insert into master_store_private.wa_messages(thread_id, phone, direction, channel, reply_mode, provider, body, delivery_status)
    values (
      v_thread.id, v_phone, 'outbound',
      case when coalesce(args->>'channel', 'baileys') in ('baileys', 'meta_cloud', 'assisted') then coalesce(args->>'channel', 'baileys') else 'baileys' end,
      'human', 'admin', v_msg,
      case when coalesce(args->>'assisted_only', 'false')::boolean then 'sent' else 'queued' end
    ) returning id into v_msg_id;

    if not coalesce((args->>'assisted_only')::boolean, false) then
      insert into master_store_private.wa_outbound_queue(phone, channel, body, created_by)
      values (v_phone, case when args->>'channel' = 'meta_cloud' then 'meta_cloud' else 'baileys' end, v_msg, u);
    end if;

    update master_store_private.wa_contacts
    set outbound_count = outbound_count + 1, last_outbound_at = now(), updated_at = now()
    where phone = v_phone;
    perform master_store_private.wa_bump_stat(p_human => 1);
    return jsonb_build_object('ok', true, 'message_id', v_msg_id);
  end if;

  if op = 'update_settings' then
    update master_store_private.wa_settings
    set
      bot_enabled = coalesce((args->>'bot_enabled')::boolean, bot_enabled),
      channel_mode = coalesce(nullif(args->>'channel_mode', ''), channel_mode),
      ai_provider = coalesce(nullif(args->>'ai_provider', ''), ai_provider),
      ai_model = left(coalesce(args->>'ai_model', ai_model), 120),
      system_persona = left(coalesce(args->>'system_persona', system_persona), 2000),
      auto_reply_cooldown_sec = coalesce((args->>'auto_reply_cooldown_sec')::integer, auto_reply_cooldown_sec),
      daily_broadcast_cap = coalesce((args->>'daily_broadcast_cap')::integer, daily_broadcast_cap),
      hourly_broadcast_cap = coalesce((args->>'hourly_broadcast_cap')::integer, hourly_broadcast_cap),
      min_delay_sec = coalesce((args->>'min_delay_sec')::integer, min_delay_sec),
      max_delay_sec = coalesce((args->>'max_delay_sec')::integer, max_delay_sec),
      quiet_hours_start = coalesce((args->>'quiet_hours_start')::integer, quiet_hours_start),
      quiet_hours_end = coalesce((args->>'quiet_hours_end')::integer, quiet_hours_end),
      auto_pause_on_failures = coalesce((args->>'auto_pause_on_failures')::integer, auto_pause_on_failures),
      recipient_cooldown_hours = coalesce((args->>'recipient_cooldown_hours')::integer, recipient_cooldown_hours),
      updated_at = now()
    where id = 1
    returning * into v_settings;
    insert into public.master_store_admin_audit(admin_id, action, target, after_data)
    values (u, 'wa_settings_update', '1', to_jsonb(v_settings));
    return to_jsonb(v_settings);
  end if;

  if op = 'audience_preview' then
    v_seg := coalesce(nullif(args->>'segment', ''), 'previous_buyers');
    v_prod := coalesce(args->>'product_id', '');
    return (
      with rows as (
        select * from master_store_private.wa_audience_rows(v_seg, v_prod, args->'custom_list')
      )
      select jsonb_build_object(
        'segment', v_seg,
        'total_found', count(*),
        'eligible_count', count(*) filter (where not opt_out and not cooldown_active),
        'excluded_optout', count(*) filter (where opt_out),
        'excluded_cooldown', count(*) filter (where not opt_out and cooldown_active),
        'sample', coalesce((
          select jsonb_agg(jsonb_build_object(
            'phone', r.phone,
            'name', r.customer_name,
            'product', r.product_name,
            'plan', r.plan_name,
            'ends_on', r.ends_on,
            'source', r.source,
            'opt_out', r.opt_out,
            'cooldown_active', r.cooldown_active
          ))
          from (select * from rows where not opt_out order by cooldown_active asc, ends_on asc nulls last limit 50) r
        ), '[]'::jsonb)
      )
      from rows
    );
  end if;

  if op = 'create_campaign' then
    v_seg := coalesce(nullif(args->>'segment', ''), 'previous_buyers');
    v_prod := coalesce(args->>'product_id', '');
    v_variants := args->'message_variants';
    if v_variants is null or jsonb_typeof(v_variants) <> 'array' or jsonb_array_length(v_variants) < 1 or jsonb_array_length(v_variants) > 5 then
      raise exception 'INVALID_CAMPAIGN_VARIANTS';
    end if;
    v_var_count := jsonb_array_length(v_variants);
    select * into v_settings from master_store_private.wa_settings where id = 1;

    insert into master_store_private.wa_campaigns(
      title, segment, product_id, message_variants, include_stop_footer, status,
      daily_cap, min_delay_sec, max_delay_sec, created_by
    ) values (
      trim(coalesce(args->>'title', 'حملة عروض المتجر')),
      v_seg,
      left(v_prod, 100),
      v_variants,
      coalesce((args->>'include_stop_footer')::boolean, true),
      case when coalesce((args->>'start_now')::boolean, false) then 'running' else 'draft' end,
      coalesce((args->>'daily_cap')::integer, v_settings.daily_broadcast_cap),
      coalesce((args->>'min_delay_sec')::integer, v_settings.min_delay_sec),
      coalesce((args->>'max_delay_sec')::integer, v_settings.max_delay_sec),
      u
    ) returning * into v_camp;

    if v_camp.status = 'running' then
      update master_store_private.wa_campaigns set started_at = now() where id = v_camp.id;
    end if;

    v_idx := 0;
    for v_rec in
      select * from master_store_private.wa_audience_rows(v_seg, v_prod, args->'custom_list')
      where not opt_out and not cooldown_active
      order by ends_on asc nulls last
      limit 1000
    loop
      v_var := trim(coalesce(v_variants->>(v_idx % v_var_count), ''));
      if length(v_var) > 0 then
        v_msg := replace(v_var, '{name}', coalesce(nullif(v_rec.customer_name, ''), 'عميلنا العزيز'));
        v_msg := replace(v_msg, '{product}', coalesce(nullif(v_rec.product_name, ''), 'خدمات MASTER STORE'));
        v_msg := replace(v_msg, '{plan}', coalesce(v_rec.plan_name, ''));
        v_msg := replace(v_msg, '{ends_on}', coalesce(v_rec.ends_on::text, 'قريبًا'));
        v_msg := replace(v_msg, '{link}', coalesce(nullif(trim(args->>'offer_url'), ''), 'https://master-pi-six.vercel.app/'));
        if v_camp.include_stop_footer and strpos(v_msg, 'إيقاف') = 0 then
          v_msg := left(v_msg, 3950) || v_footer;
        end if;
        insert into master_store_private.wa_campaign_recipients(
          campaign_id, phone, customer_name, product_name, plan_name, ends_on, rendered_message, variant_index
        ) values (
          v_camp.id, v_rec.phone, v_rec.customer_name, v_rec.product_name, v_rec.plan_name, v_rec.ends_on, left(v_msg, 4096), (v_idx % v_var_count)
        ) on conflict (campaign_id, phone) do nothing;
        v_total := v_total + 1;
        v_idx := v_idx + 1;
      end if;
    end loop;

    if v_total = 0 then
      raise exception 'NO_ELIGIBLE_RECIPIENTS';
    end if;

    update master_store_private.wa_campaigns
    set total_targets = v_total
    where id = v_camp.id
    returning * into v_camp;

    insert into public.master_store_admin_audit(admin_id, action, target, after_data)
    values (u, 'wa_campaign_create', v_camp.id::text, jsonb_build_object('title', v_camp.title, 'segment', v_seg, 'total_targets', v_total));
    return to_jsonb(v_camp);
  end if;

  if op = 'campaign_details' then
    select * into v_camp from master_store_private.wa_campaigns where id = (args->>'campaign_id')::uuid;
    if not found then raise exception 'NOT_FOUND'; end if;
    return jsonb_build_object(
      'campaign', to_jsonb(v_camp),
      'recipients', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', r.id,
          'phone', r.phone,
          'customer_name', r.customer_name,
          'product_name', r.product_name,
          'status', r.status,
          'error_message', r.error_message,
          'sent_at', r.sent_at
        ) order by r.sent_at desc nulls last, r.id asc)
        from (select * from master_store_private.wa_campaign_recipients where campaign_id = v_camp.id limit 100) r
      ), '[]'::jsonb)
    );
  end if;

  if op = 'campaign_action' then
    select * into v_camp from master_store_private.wa_campaigns where id = (args->>'campaign_id')::uuid for update;
    if not found then raise exception 'NOT_FOUND'; end if;
    if args->>'action' in ('start', 'resume') then
      update master_store_private.wa_campaigns
      set status = 'running', pause_reason = '', started_at = coalesce(started_at, now()), consecutive_failures = 0, updated_at = now()
      where id = v_camp.id returning * into v_camp;
    elsif args->>'action' = 'pause' then
      update master_store_private.wa_campaigns
      set status = 'paused', pause_reason = 'أُوقفت يدويًا بواسطة الإدارة', updated_at = now()
      where id = v_camp.id returning * into v_camp;
    elsif args->>'action' = 'cancel' then
      update master_store_private.wa_campaigns
      set status = 'cancelled', pause_reason = 'أُلغيت بواسطة الإدارة', completed_at = now(), updated_at = now()
      where id = v_camp.id returning * into v_camp;
      update master_store_private.wa_campaign_recipients
      set status = 'cancelled'
      where campaign_id = v_camp.id and status in ('pending', 'claimed');
    else
      raise exception 'INVALID_ACTION';
    end if;
    insert into public.master_store_admin_audit(admin_id, action, target, after_data)
    values (u, 'wa_campaign_' || (args->>'action'), v_camp.id::text, jsonb_build_object('status', v_camp.status));
    return to_jsonb(v_camp);
  end if;

  if op = 'export_campaign_queue' then
    return coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id,
        'phone', r.phone,
        'customer_name', r.customer_name,
        'product_name', r.product_name,
        'rendered_message', r.rendered_message,
        'status', r.status
      ) order by r.scheduled_after asc)
      from master_store_private.wa_campaign_recipients r
      where r.campaign_id = (args->>'campaign_id')::uuid and r.status = 'pending'
      limit 100
    ), '[]'::jsonb);
  end if;

  if op = 'mark_assisted_sent' then
    update master_store_private.wa_campaign_recipients
    set status = 'sent', sent_at = now(), attempts = attempts + 1
    where id = (args->>'recipient_id')::uuid and status = 'pending'
    returning * into v_rec;
    if not found then return jsonb_build_object('ok', false); end if;

    insert into master_store_private.wa_contacts(phone, display_name, last_campaign_at, last_outbound_at, outbound_count)
    values (v_rec.phone, v_rec.customer_name, now(), now(), 1)
    on conflict (phone) do update
      set last_campaign_at = now(), last_outbound_at = now(), outbound_count = wa_contacts.outbound_count + 1, updated_at = now();

    insert into master_store_private.wa_threads(phone, channel, last_message_at, last_preview)
    values (v_rec.phone, 'assisted', now(), left(v_rec.rendered_message, 280))
    on conflict (phone) do update
      set last_message_at = now(), last_preview = left(v_rec.rendered_message, 280)
    returning * into v_thread;

    insert into master_store_private.wa_messages(
      thread_id, phone, direction, channel, reply_mode, provider, body, metadata, delivery_status
    ) values (
      v_thread.id, v_rec.phone, 'outbound', 'assisted', 'campaign', 'assisted_campaign',
      v_rec.rendered_message, jsonb_build_object('campaign_id', v_rec.campaign_id), 'sent'
    );

    update master_store_private.wa_campaigns
    set sent_count = sent_count + 1, updated_at = now()
    where id = v_rec.campaign_id;

    if not exists (
      select 1 from master_store_private.wa_campaign_recipients
      where campaign_id = v_rec.campaign_id and status in ('pending', 'claimed')
    ) then
      update master_store_private.wa_campaigns
      set status = 'completed', completed_at = now(), updated_at = now()
      where id = v_rec.campaign_id and status in ('draft', 'running', 'paused');
    end if;
    perform master_store_private.wa_bump_stat(p_campaign => 1);
    return jsonb_build_object('ok', true);
  end if;

  raise exception 'INVALID_ACTION';
end;
$$;

create or replace function master_store_private.wa_worker(op text, args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings master_store_private.wa_settings;
  v_phone text;
  v_contact master_store_private.wa_contacts;
  v_thread master_store_private.wa_threads;
  v_crm_id uuid;
  v_body text;
  v_channel text;
  v_ext text;
  v_mode text;
  v_duplicate boolean := false;
  v_recent jsonb;
  v_camp master_store_private.wa_campaigns;
  v_rec master_store_private.wa_campaign_recipients;
  v_q master_store_private.wa_outbound_queue;
  v_cairo_hour integer := extract(hour from (now() at time zone 'Africa/Cairo'))::integer;
  v_sent_today integer := 0;
  v_sent_hour integer := 0;
  v_quiet boolean := false;
  v_ok boolean;
begin
  select * into v_settings from master_store_private.wa_settings where id = 1;

  if op = 'get_config' then
    return jsonb_build_object(
      'settings', to_jsonb(v_settings),
      'workers', coalesce((select jsonb_agg(to_jsonb(w)) from master_store_private.wa_worker_heartbeat w), '[]'::jsonb)
    );
  end if;

  if op = 'heartbeat' then
    insert into master_store_private.wa_worker_heartbeat(
      worker_id, channel, connection_state, phone_number, qr_payload, last_error, sent_today, sent_this_hour, updated_at
    ) values (
      left(coalesce(nullif(args->>'worker_id', ''), 'default-baileys'), 80),
      left(coalesce(nullif(args->>'channel', ''), 'baileys'), 40),
      case when args->>'connection_state' in ('disconnected', 'qr_pending', 'connected', 'reconnecting', 'banned_warning') then args->>'connection_state' else 'disconnected' end,
      left(coalesce(args->>'phone_number', ''), 40),
      coalesce(args->>'qr_payload', ''),
      left(coalesce(args->>'last_error', ''), 500),
      coalesce((args->>'sent_today')::integer, 0),
      coalesce((args->>'sent_this_hour')::integer, 0),
      now()
    )
    on conflict (worker_id) do update set
      channel = excluded.channel,
      connection_state = excluded.connection_state,
      phone_number = case when excluded.phone_number <> '' then excluded.phone_number else master_store_private.wa_worker_heartbeat.phone_number end,
      qr_payload = excluded.qr_payload,
      last_error = excluded.last_error,
      sent_today = excluded.sent_today,
      sent_this_hour = excluded.sent_this_hour,
      updated_at = now();
    return jsonb_build_object('ok', true);
  end if;

  if op = 'inbound' then
    v_phone := master_store_private.wa_normalize_phone(args->>'phone');
    v_body := trim(coalesce(args->>'body', ''));
    v_channel := case when args->>'channel' in ('baileys', 'meta_cloud', 'assisted', 'simulator') then args->>'channel' else 'baileys' end;
    v_ext := nullif(trim(coalesce(args->>'external_id', '')), '');
    if v_phone is null or length(v_body) < 1 then
      raise exception 'INVALID_INBOUND';
    end if;

    if v_ext is not null and exists (
      select 1 from master_store_private.wa_messages where channel = v_channel and external_id = v_ext
    ) then
      v_duplicate := true;
      select * into v_contact from master_store_private.wa_contacts where phone = v_phone;
      select * into v_thread from master_store_private.wa_threads where phone = v_phone;
      return jsonb_build_object('duplicate', true, 'contact', to_jsonb(v_contact), 'thread', to_jsonb(v_thread), 'settings', to_jsonb(v_settings));
    end if;

    select id into v_crm_id from public.master_crm_contacts
    where master_store_private.wa_normalize_phone(phone) = v_phone
    order by updated_at desc limit 1;

    insert into master_store_private.wa_contacts(
      phone, display_name, crm_contact_id, last_inbound_at, inbound_count
    ) values (
      v_phone, left(trim(coalesce(args->>'display_name', '')), 120), v_crm_id, now(), 1
    )
    on conflict (phone) do update set
      display_name = case when length(excluded.display_name) > 0 then excluded.display_name else master_store_private.wa_contacts.display_name end,
      crm_contact_id = coalesce(master_store_private.wa_contacts.crm_contact_id, excluded.crm_contact_id),
      last_inbound_at = now(),
      inbound_count = master_store_private.wa_contacts.inbound_count + 1,
      updated_at = now()
    returning * into v_contact;

    insert into master_store_private.wa_threads(phone, channel, last_message_at, last_preview, unread_count)
    values (v_phone, v_channel, now(), left(v_body, 280), 1)
    on conflict (phone) do update set
      channel = excluded.channel,
      last_message_at = now(),
      last_preview = left(v_body, 280),
      unread_count = master_store_private.wa_threads.unread_count + 1
    returning * into v_thread;

    insert into master_store_private.wa_messages(
      thread_id, phone, direction, channel, external_id, body, metadata, delivery_status
    ) values (
      v_thread.id, v_phone, 'inbound', v_channel, v_ext, left(v_body, 8000), coalesce(args->'metadata', '{}'::jsonb), 'received'
    );

    if v_contact.last_campaign_at is not null and v_contact.last_campaign_at > now() - interval '7 days' then
      update master_store_private.wa_campaigns
      set reply_count = reply_count + 1
      where id = (
        select campaign_id from master_store_private.wa_campaign_recipients
        where phone = v_phone and status in ('sent', 'delivered')
        order by sent_at desc nulls last limit 1
      );
    end if;

    perform master_store_private.wa_bump_stat(p_inbound => 1);

    select coalesce(jsonb_agg(jsonb_build_object('role', case when m.direction = 'inbound' then 'user' else 'assistant' end, 'content', left(m.body, 1200)) order by m.created_at asc), '[]'::jsonb)
    into v_recent
    from (
      select direction, body, created_at
      from master_store_private.wa_messages
      where thread_id = v_thread.id
      order by created_at desc
      limit 16
    ) m;

    return jsonb_build_object(
      'duplicate', false,
      'contact', to_jsonb(v_contact),
      'thread', to_jsonb(v_thread),
      'settings', to_jsonb(v_settings),
      'recent_messages', v_recent,
      'customer_context', jsonb_build_object(
        'displayName', v_contact.display_name,
        'subscriptions', coalesce((
          select jsonb_agg(jsonb_build_object(
            'product', s.product,
            'plan', s.plan,
            'lifecycle', s.lifecycle,
            'ends_on', s.ends_on,
            'warranty_ends_on', s.warranty_ends_on
          ) order by s.created_at desc)
          from (
            select s.product, s.plan, s.lifecycle, s.ends_on, s.warranty_ends_on, s.created_at
            from public.master_crm_subscriptions s
            join public.master_crm_contacts c on c.id = s.contact_id
            where master_store_private.wa_normalize_phone(c.phone) = v_phone
            order by s.created_at desc
            limit 3
          ) s
        ), '[]'::jsonb),
        'last_campaign', (
          select jsonb_build_object('title', cp.title, 'product_name', r.product_name, 'sent_at', r.sent_at)
          from master_store_private.wa_campaign_recipients r
          join master_store_private.wa_campaigns cp on cp.id = r.campaign_id
          where r.phone = v_phone and r.status in ('sent', 'delivered') and r.sent_at > now() - interval '14 days'
          order by r.sent_at desc nulls last
          limit 1
        )
      )
    );
  end if;

  if op = 'outbound' then
    v_phone := master_store_private.wa_normalize_phone(args->>'phone');
    v_body := trim(coalesce(args->>'body', ''));
    v_channel := case when args->>'channel' in ('baileys', 'meta_cloud', 'assisted', 'simulator') then args->>'channel' else 'baileys' end;
    v_mode := case when args->>'reply_mode' in ('ai', 'catalog', 'human', 'campaign', 'template', 'system') then args->>'reply_mode' else 'catalog' end;
    if v_phone is null or length(v_body) < 1 then raise exception 'INVALID_OUTBOUND'; end if;

    select * into v_thread from master_store_private.wa_threads where phone = v_phone;
    if not found then
      insert into master_store_private.wa_contacts(phone) values (v_phone) on conflict (phone) do nothing;
      insert into master_store_private.wa_threads(phone, channel, last_message_at, last_preview)
      values (v_phone, v_channel, now(), left(v_body, 280))
      returning * into v_thread;
    end if;

    insert into master_store_private.wa_messages(
      thread_id, phone, direction, channel, reply_mode, provider, model, external_id, body, metadata, delivery_status, latency_ms
    ) values (
      v_thread.id, v_phone, 'outbound', v_channel, v_mode,
      left(coalesce(args->>'provider', ''), 60),
      left(coalesce(args->>'model', ''), 120),
      nullif(trim(coalesce(args->>'external_id', '')), ''),
      left(v_body, 8000),
      coalesce(args->'metadata', '{}'::jsonb),
      case when args->>'delivery_status' in ('sent', 'delivered', 'failed') then args->>'delivery_status' else 'sent' end,
      (args->>'latency_ms')::integer
    );

    if coalesce((args->>'set_opt_out')::boolean, false) then
      update master_store_private.wa_contacts
      set opt_out = true, opt_out_at = now(), opt_out_reason = 'user_keyword', updated_at = now()
      where phone = v_phone;
      update master_store_private.wa_threads set lead_stage = 'opt_out' where id = v_thread.id;
      update master_store_private.wa_campaigns
      set optout_count = optout_count + 1
      where id = (
        select campaign_id from master_store_private.wa_campaign_recipients
        where phone = v_phone and status in ('sent', 'delivered')
        order by sent_at desc nulls last limit 1
      );
      perform master_store_private.wa_bump_stat(p_optouts => 1);
    end if;

    if coalesce((args->>'set_handoff')::boolean, false) then
      update master_store_private.wa_contacts set ai_paused = true, updated_at = now() where phone = v_phone;
      update master_store_private.wa_threads set status = 'handoff', lead_stage = 'support' where id = v_thread.id;
    end if;

    update master_store_private.wa_contacts
    set
      outbound_count = outbound_count + 1,
      last_outbound_at = now(),
      last_intent = coalesce(nullif(args->>'intent', ''), last_intent),
      updated_at = now()
    where phone = v_phone;

    update master_store_private.wa_threads
    set
      last_message_at = now(),
      last_preview = left(v_body, 280),
      lead_product_id = coalesce(nullif(args->>'lead_product_id', ''), lead_product_id),
      lead_stage = case
        when coalesce((args->>'set_opt_out')::boolean, false) then 'opt_out'
        when coalesce((args->>'set_handoff')::boolean, false) then 'support'
        when coalesce((args->>'has_checkout_link')::boolean, false) then 'checkout_link'
        else lead_stage
      end
    where id = v_thread.id;

    perform master_store_private.wa_bump_stat(
      p_ai => case when v_mode = 'ai' then 1 else 0 end,
      p_catalog => case when v_mode = 'catalog' then 1 else 0 end,
      p_human => case when v_mode = 'human' then 1 else 0 end,
      p_checkout => case when coalesce((args->>'has_checkout_link')::boolean, false) then 1 else 0 end,
      p_latency_ms => (args->>'latency_ms')::integer,
      p_product_id => args->>'lead_product_id'
    );
    return jsonb_build_object('ok', true);
  end if;

  if op = 'status_update' then
    v_ext := nullif(trim(coalesce(args->>'external_id', '')), '');
    if v_ext is null then return jsonb_build_object('ok', false); end if;
    if args->>'status' in ('sent', 'delivered', 'read', 'failed') then
      update master_store_private.wa_messages
      set delivery_status = args->>'status'
      where external_id = v_ext;
      if args->>'status' in ('delivered', 'read') then
        update master_store_private.wa_campaign_recipients
        set status = 'delivered'
        where external_id = v_ext and status = 'sent'
        returning * into v_rec;
        if found then
          update master_store_private.wa_campaigns set delivered_count = delivered_count + 1 where id = v_rec.campaign_id;
        end if;
      end if;
    end if;
    return jsonb_build_object('ok', true);
  end if;

  if op = 'claim_outbound_queue' then
    v_channel := coalesce(nullif(args->>'channel', ''), 'baileys');
    select * into v_q from master_store_private.wa_outbound_queue
    where status = 'pending' and channel = v_channel
    order by created_at asc
    limit 1
    for update skip locked;
    if not found then return jsonb_build_object('item', null); end if;
    update master_store_private.wa_outbound_queue set status = 'claimed' where id = v_q.id;
    return jsonb_build_object('item', to_jsonb(v_q));
  end if;

  if op = 'finish_outbound_queue' then
    v_ok := coalesce((args->>'ok')::boolean, false);
    update master_store_private.wa_outbound_queue
    set status = case when v_ok then 'sent' else 'failed' end,
        sent_at = case when v_ok then now() else null end,
        error_message = left(coalesce(args->>'error', ''), 400)
    where id = (args->>'id')::uuid;
    return jsonb_build_object('ok', true);
  end if;

  if op = 'claim_campaign_recipient' then
    if v_settings.quiet_hours_start < v_settings.quiet_hours_end then
      v_quiet := (v_cairo_hour >= v_settings.quiet_hours_start and v_cairo_hour < v_settings.quiet_hours_end);
    elsif v_settings.quiet_hours_start > v_settings.quiet_hours_end then
      v_quiet := (v_cairo_hour >= v_settings.quiet_hours_start or v_cairo_hour < v_settings.quiet_hours_end);
    end if;
    if v_quiet then
      return jsonb_build_object('status', 'quiet_hours', 'cairo_hour', v_cairo_hour);
    end if;

    select count(*) into v_sent_today from master_store_private.wa_campaign_recipients
    where status in ('sent', 'delivered') and sent_at >= ((now() at time zone 'Africa/Cairo')::date)::timestamp at time zone 'Africa/Cairo';
    select count(*) into v_sent_hour from master_store_private.wa_campaign_recipients
    where status in ('sent', 'delivered') and sent_at >= now() - interval '1 hour';

    if v_sent_today >= v_settings.daily_broadcast_cap then
      return jsonb_build_object('status', 'daily_cap_reached', 'sent_today', v_sent_today);
    end if;
    if v_sent_hour >= v_settings.hourly_broadcast_cap then
      return jsonb_build_object('status', 'hourly_cap_reached', 'sent_this_hour', v_sent_hour);
    end if;

    select * into v_camp from master_store_private.wa_campaigns
    where status = 'running'
    order by started_at asc nulls last, created_at asc
    limit 1;
    if not found then
      return jsonb_build_object('status', 'idle', 'sent_today', v_sent_today, 'sent_this_hour', v_sent_hour);
    end if;

    if (select count(*) from master_store_private.wa_campaign_recipients where campaign_id = v_camp.id and status in ('sent', 'delivered') and sent_at >= ((now() at time zone 'Africa/Cairo')::date)::timestamp at time zone 'Africa/Cairo') >= v_camp.daily_cap then
      return jsonb_build_object('status', 'campaign_daily_cap', 'sent_today', v_sent_today, 'sent_this_hour', v_sent_hour);
    end if;

    select r.* into v_rec
    from master_store_private.wa_campaign_recipients r
    where r.campaign_id = v_camp.id and r.status = 'pending' and r.scheduled_after <= now()
    order by r.scheduled_after asc, r.id asc
    limit 1
    for update of r skip locked;

    if not found then
      if not exists (select 1 from master_store_private.wa_campaign_recipients where campaign_id = v_camp.id and status in ('pending', 'claimed')) then
        update master_store_private.wa_campaigns set status = 'completed', completed_at = now(), updated_at = now() where id = v_camp.id;
      end if;
      return jsonb_build_object('status', 'idle', 'sent_today', v_sent_today, 'sent_this_hour', v_sent_hour);
    end if;

    if exists (select 1 from master_store_private.wa_contacts wc where wc.phone = v_rec.phone and wc.opt_out) then
      update master_store_private.wa_campaign_recipients set status = 'skipped_optout' where id = v_rec.id;
      return jsonb_build_object('status', 'skipped_optout', 'sent_today', v_sent_today, 'sent_this_hour', v_sent_hour);
    end if;

    update master_store_private.wa_campaign_recipients set status = 'claimed', attempts = attempts + 1 where id = v_rec.id;
    return jsonb_build_object(
      'status', 'claimed',
      'campaign', to_jsonb(v_camp),
      'recipient', to_jsonb(v_rec),
      'settings', to_jsonb(v_settings),
      'sent_today', v_sent_today,
      'sent_this_hour', v_sent_hour
    );
  end if;

  if op = 'finish_campaign_recipient' then
    v_ok := coalesce((args->>'ok')::boolean, false);
    select * into v_rec from master_store_private.wa_campaign_recipients where id = (args->>'recipient_id')::uuid for update;
    if not found then return jsonb_build_object('ok', false); end if;

    update master_store_private.wa_campaign_recipients
    set
      status = case when v_ok then 'sent' else 'failed' end,
      sent_at = case when v_ok then now() else null end,
      external_id = nullif(trim(coalesce(args->>'external_id', '')), ''),
      error_message = left(coalesce(args->>'error', ''), 400)
    where id = v_rec.id;

    if v_ok then
      insert into master_store_private.wa_contacts(phone, display_name, last_campaign_at, last_outbound_at, outbound_count)
      values (v_rec.phone, v_rec.customer_name, now(), now(), 1)
      on conflict (phone) do update
        set last_campaign_at = now(), last_outbound_at = now(), outbound_count = wa_contacts.outbound_count + 1, updated_at = now();

      insert into master_store_private.wa_threads(phone, channel, last_message_at, last_preview)
      values (v_rec.phone, 'baileys', now(), left(v_rec.rendered_message, 280))
      on conflict (phone) do update
        set last_message_at = now(), last_preview = left(v_rec.rendered_message, 280)
      returning * into v_thread;

      insert into master_store_private.wa_messages(
        thread_id, phone, direction, channel, reply_mode, provider, external_id, body, metadata, delivery_status
      ) values (
        v_thread.id, v_rec.phone, 'outbound', 'baileys', 'campaign', 'campaign_worker',
        nullif(trim(coalesce(args->>'external_id', '')), ''),
        v_rec.rendered_message, jsonb_build_object('campaign_id', v_rec.campaign_id), 'sent'
      );

      update master_store_private.wa_campaigns
      set sent_count = sent_count + 1, consecutive_failures = 0, updated_at = now()
      where id = v_rec.campaign_id
      returning * into v_camp;
      perform master_store_private.wa_bump_stat(p_campaign => 1);
    else
      update master_store_private.wa_campaigns
      set
        failed_count = failed_count + 1,
        consecutive_failures = consecutive_failures + 1,
        status = case when consecutive_failures + 1 >= v_settings.auto_pause_on_failures then 'safety_paused' else status end,
        pause_reason = case when consecutive_failures + 1 >= v_settings.auto_pause_on_failures then 'توقف أمان تلقائي بسبب تكرار أخطاء الإرسال (' || left(coalesce(args->>'error', ''), 120) || ')' else pause_reason end,
        updated_at = now()
      where id = v_rec.campaign_id
      returning * into v_camp;
      perform master_store_private.wa_bump_stat(p_failures => 1);
    end if;

    if v_camp.status = 'running' and not exists (
      select 1 from master_store_private.wa_campaign_recipients where campaign_id = v_camp.id and status in ('pending', 'claimed')
    ) then
      update master_store_private.wa_campaigns set status = 'completed', completed_at = now(), updated_at = now() where id = v_camp.id;
    end if;

    return jsonb_build_object('ok', true, 'campaign_status', v_camp.status);
  end if;

  raise exception 'INVALID_ACTION';
end;
$$;

create or replace function public.ms_wa_admin(op text, args jsonb default '{}'::jsonb)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select master_store_private.wa_admin(op, args);
$$;

create or replace function public.ms_wa_worker(op text, args jsonb default '{}'::jsonb)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select master_store_private.wa_worker(op, args);
$$;

revoke all on function master_store_private.wa_admin(text, jsonb), public.ms_wa_admin(text, jsonb) from public, anon;
grant execute on function master_store_private.wa_admin(text, jsonb), public.ms_wa_admin(text, jsonb) to authenticated;

revoke all on function master_store_private.wa_worker(text, jsonb), public.ms_wa_worker(text, jsonb) from public, anon, authenticated;
grant execute on function master_store_private.wa_worker(text, jsonb), public.ms_wa_worker(text, jsonb) to service_role;
