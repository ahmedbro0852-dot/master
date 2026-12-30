-- Master Store WhatsApp History Sync, Live Dues Dossier & Follow-up Radar Upgrade

alter table master_store_private.wa_settings
  add column if not exists pending_worker_command text not null default ''
  check (length(pending_worker_command) <= 80);

alter table master_store_private.wa_campaigns
  drop constraint if exists wa_campaigns_segment_check;

alter table master_store_private.wa_campaigns
  add constraint wa_campaigns_segment_check
  check (segment in (
    'all_opted_in',
    'previous_buyers',
    'expiring_soon',
    'expired_subscriptions',
    'warranty_soon',
    'unpaid_followup',
    'forgotten_followup',
    'custom_list'
  ));

update master_store_private.wa_settings
set
  system_persona = 'رد بأسلوب موظف مبيعات مصري محترف وودود ومختصر، اقرأ سجل المحادثات القديم وبيانات الموقع الحي قبل الرد، أضف 1–3 إيموجي خفيفة ومرتبة فقط بدون مبالغة (مثل 👋 ✨ ✅ 💬 ⚡)، وإذا كان على العميل طلب أو اشتراك معلق بدون دفع فكّره به بذوق واحترافية عند المناسبة، وإذا كان منتظرًا ردًا قديمًا اعتذر له بلطف وأكمل مساعدته فورًا.',
  updated_at = now()
where id = 1;

create or replace function master_store_private.wa_customer_dossier(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_norm text := master_store_private.wa_normalize_phone(p_phone);
  v_contact master_store_private.wa_contacts;
  v_subs jsonb := '[]'::jsonb;
  v_unpaid_crm jsonb := '[]'::jsonb;
  v_pending_orders jsonb := '[]'::jsonb;
  v_unpaid_piasters bigint := 0;
  v_pending_piasters bigint := 0;
  v_last_camp jsonb := null;
  v_unanswered boolean := false;
begin
  if v_norm is null then
    return '{}'::jsonb;
  end if;

  select * into v_contact from master_store_private.wa_contacts where phone = v_norm;

  select coalesce(jsonb_agg(jsonb_build_object(
    'product', s.product,
    'plan', s.plan,
    'lifecycle', s.lifecycle,
    'payment_status', s.payment_status,
    'amount_egp', round(coalesce(s.amount_piasters, 0)::numeric / 100.0, 2),
    'ends_on', s.ends_on,
    'warranty_ends_on', s.warranty_ends_on,
    'notes', left(coalesce(s.notes, ''), 160)
  ) order by s.created_at desc), '[]'::jsonb)
  into v_subs
  from (
    select s.product, s.plan, s.lifecycle, s.payment_status, s.amount_piasters, s.ends_on, s.warranty_ends_on, s.notes, s.created_at
    from public.master_crm_subscriptions s
    join public.master_crm_contacts c on c.id = s.contact_id
    where master_store_private.wa_normalize_phone(c.phone) = v_norm
    order by s.created_at desc
    limit 5
  ) s;

  select
    coalesce(jsonb_agg(jsonb_build_object(
      'product', s.product,
      'plan', s.plan,
      'amount_egp', round(coalesce(s.amount_piasters, 0)::numeric / 100.0, 2),
      'ordered_on', s.ordered_on,
      'notes', left(coalesce(s.notes, ''), 160)
    ) order by s.created_at desc), '[]'::jsonb),
    coalesce(sum(coalesce(s.amount_piasters, 0)), 0)
  into v_unpaid_crm, v_unpaid_piasters
  from (
    select s.product, s.plan, s.amount_piasters, s.ordered_on, s.notes, s.created_at
    from public.master_crm_subscriptions s
    join public.master_crm_contacts c on c.id = s.contact_id
    where master_store_private.wa_normalize_phone(c.phone) = v_norm
      and s.payment_status = 'unpaid'
      and coalesce(s.lifecycle, 'pending') <> 'cancelled'
    order by s.created_at desc
    limit 5
  ) s;

  select
    coalesce(jsonb_agg(jsonb_build_object(
      'id', o.id,
      'product', o.product,
      'plan', o.plan,
      'amount_egp', round(coalesce(o.amount_piasters, 0)::numeric / 100.0, 2),
      'created_at', o.created_at
    ) order by o.created_at desc), '[]'::jsonb),
    coalesce(sum(coalesce(o.amount_piasters, 0)), 0)
  into v_pending_orders, v_pending_piasters
  from (
    select o.id, o.product, o.plan, o.amount_piasters, o.created_at
    from public.master_store_orders o
    where master_store_private.wa_normalize_phone(o.customer->>'phone') = v_norm
      and o.status in ('pending_payment', 'pending')
      and not exists (
        select 1 from public.master_crm_subscriptions s2 where s2.source_order_id = o.id
      )
    order by o.created_at desc
    limit 5
  ) o;

  select jsonb_build_object('title', cp.title, 'product_name', r.product_name, 'sent_at', r.sent_at)
  into v_last_camp
  from master_store_private.wa_campaign_recipients r
  join master_store_private.wa_campaigns cp on cp.id = r.campaign_id
  where r.phone = v_norm and r.status in ('sent', 'delivered') and r.sent_at > now() - interval '14 days'
  order by r.sent_at desc nulls last
  limit 1;

  select exists (
    select 1
    from (
      select m.direction
      from master_store_private.wa_messages m
      where m.phone = v_norm
      order by m.created_at desc
      offset 1
      limit 1
    ) prev_m
    where prev_m.direction = 'inbound'
  ) into v_unanswered;

  return jsonb_build_object(
    'displayName', coalesce(v_contact.display_name, ''),
    'subscriptions', v_subs,
    'unpaid_crm', v_unpaid_crm,
    'pending_orders', v_pending_orders,
    'total_owed_egp', round(((coalesce(v_unpaid_piasters, 0) + coalesce(v_pending_piasters, 0))::numeric) / 100.0, 2),
    'had_unanswered_before', coalesce(v_unanswered, false),
    'last_campaign', v_last_camp
  );
end;
$$;
revoke all on function master_store_private.wa_customer_dossier(text) from public, anon, authenticated;

create or replace function master_store_private.wa_get_followup_radar(
  p_stale_hours integer default 2,
  p_limit integer default 40
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_stale integer := greatest(0, least(720, coalesce(p_stale_hours, 2)));
  v_limit integer := greatest(1, least(100, coalesce(p_limit, 40)));
  v_unpaid jsonb;
  v_forgotten jsonb;
  v_pending_fulfillment jsonb;
  v_expiring jsonb;
  v_unpaid_customers bigint := 0;
  v_unpaid_items bigint := 0;
  v_total_owed_piasters bigint := 0;
  v_forgotten_count bigint := 0;
  v_stale_count bigint := 0;
  v_pending_fulfillment_count bigint := 0;
  v_expiring_count bigint := 0;
begin
  with raw_dues as (
    select
      master_store_private.wa_normalize_phone(c.phone) as norm_phone,
      coalesce(nullif(trim(c.name), ''), 'عميل CRM') as customer_name,
      coalesce(s.product, '') as product,
      coalesce(s.plan, '') as plan,
      coalesce(s.amount_piasters, 0)::bigint as amount_piasters,
      coalesce(s.created_at, now()) as item_at,
      'crm'::text as src,
      left(coalesce(s.notes, ''), 120) as note
    from public.master_crm_subscriptions s
    join public.master_crm_contacts c on c.id = s.contact_id
    where s.payment_status = 'unpaid'
      and coalesce(s.lifecycle, 'pending') <> 'cancelled'
      and master_store_private.wa_normalize_phone(c.phone) is not null
    union all
    select
      master_store_private.wa_normalize_phone(o.customer->>'phone') as norm_phone,
      coalesce(nullif(trim(o.customer->>'name'), ''), 'عميل المتجر') as customer_name,
      coalesce(o.product, '') as product,
      coalesce(o.plan, '') as plan,
      coalesce(o.amount_piasters, 0)::bigint as amount_piasters,
      coalesce(o.created_at, now()) as item_at,
      'order'::text as src,
      ''::text as note
    from public.master_store_orders o
    where o.status in ('pending_payment', 'pending')
      and master_store_private.wa_normalize_phone(o.customer->>'phone') is not null
      and not exists (
        select 1 from public.master_crm_subscriptions s2 where s2.source_order_id = o.id
      )
  ),
  grouped_dues as (
    select
      d.norm_phone as phone,
      max(d.customer_name) as customer_name,
      sum(d.amount_piasters)::bigint as total_owed_piasters,
      count(*)::integer as items_count,
      min(d.item_at) as oldest_at,
      max(d.item_at) as newest_at,
      jsonb_agg(jsonb_build_object(
        'product', d.product,
        'plan', d.plan,
        'amount_egp', round(d.amount_piasters::numeric / 100.0, 2),
        'created_at', d.item_at,
        'source', d.src,
        'note', d.note
      ) order by d.item_at desc) as items
    from raw_dues d
    group by d.norm_phone
  )
  select
    count(*),
    coalesce(sum(items_count), 0),
    coalesce(sum(total_owed_piasters), 0)
  into v_unpaid_customers, v_unpaid_items, v_total_owed_piasters
  from grouped_dues;

  with raw_dues as (
    select
      master_store_private.wa_normalize_phone(c.phone) as norm_phone,
      coalesce(nullif(trim(c.name), ''), 'عميل CRM') as customer_name,
      coalesce(s.product, '') as product,
      coalesce(s.plan, '') as plan,
      coalesce(s.amount_piasters, 0)::bigint as amount_piasters,
      coalesce(s.created_at, now()) as item_at,
      'crm'::text as src,
      left(coalesce(s.notes, ''), 120) as note
    from public.master_crm_subscriptions s
    join public.master_crm_contacts c on c.id = s.contact_id
    where s.payment_status = 'unpaid'
      and coalesce(s.lifecycle, 'pending') <> 'cancelled'
      and master_store_private.wa_normalize_phone(c.phone) is not null
    union all
    select
      master_store_private.wa_normalize_phone(o.customer->>'phone') as norm_phone,
      coalesce(nullif(trim(o.customer->>'name'), ''), 'عميل المتجر') as customer_name,
      coalesce(o.product, '') as product,
      coalesce(o.plan, '') as plan,
      coalesce(o.amount_piasters, 0)::bigint as amount_piasters,
      coalesce(o.created_at, now()) as item_at,
      'order'::text as src,
      ''::text as note
    from public.master_store_orders o
    where o.status in ('pending_payment', 'pending')
      and master_store_private.wa_normalize_phone(o.customer->>'phone') is not null
      and not exists (
        select 1 from public.master_crm_subscriptions s2 where s2.source_order_id = o.id
      )
  ),
  grouped_dues as (
    select
      d.norm_phone as phone,
      max(d.customer_name) as customer_name,
      sum(d.amount_piasters)::bigint as total_owed_piasters,
      count(*)::integer as items_count,
      min(d.item_at) as oldest_at,
      max(d.item_at) as newest_at,
      (select jsonb_agg(x) from (
        select jsonb_build_object(
          'product', d2.product,
          'plan', d2.plan,
          'amount_egp', round(d2.amount_piasters::numeric / 100.0, 2),
          'created_at', d2.item_at,
          'source', d2.src,
          'note', d2.note
        ) as x
        from raw_dues d2
        where d2.norm_phone = d.norm_phone
        order by d2.item_at desc
        limit 4
      ) sub) as items
    from raw_dues d
    group by d.norm_phone
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'phone', g.phone,
    'customer_name', coalesce(nullif(wc.display_name, ''), g.customer_name),
    'owed_egp', round(g.total_owed_piasters::numeric / 100.0, 2),
    'total_owed_piasters', g.total_owed_piasters,
    'items_count', g.items_count,
    'items', g.items,
    'oldest_at', g.oldest_at,
    'newest_at', g.newest_at,
    'days_waiting', floor(extract(epoch from (now() - g.oldest_at)) / 86400.0)::integer,
    'last_whatsapp_at', greatest(wc.last_inbound_at, wc.last_outbound_at),
    'opt_out', coalesce(wc.opt_out, false)
  ) order by g.total_owed_piasters desc, g.newest_at desc), '[]'::jsonb)
  into v_unpaid
  from (select * from grouped_dues order by total_owed_piasters desc, newest_at desc limit v_limit) g
  left join master_store_private.wa_contacts wc on wc.phone = g.phone;

  with latest_msgs as (
    select
      th.id as thread_id,
      th.phone,
      th.lead_product_id,
      th.lead_stage,
      wc.display_name,
      coalesce(wc.opt_out, false) as opt_out,
      lm.direction,
      lm.body as last_message,
      lm.created_at as last_message_at,
      round((extract(epoch from (now() - lm.created_at)) / 3600.0)::numeric, 1) as hours_waiting
    from master_store_private.wa_threads th
    join master_store_private.wa_contacts wc on wc.phone = th.phone
    cross join lateral (
      select m.direction, m.body, m.created_at
      from master_store_private.wa_messages m
      where m.thread_id = th.id
      order by m.created_at desc
      limit 1
    ) lm
    where lm.direction = 'inbound'
      and coalesce(wc.opt_out, false) = false
  )
  select
    count(*),
    count(*) filter (where hours_waiting >= v_stale)
  into v_forgotten_count, v_stale_count
  from latest_msgs;

  with latest_msgs as (
    select
      th.phone,
      th.lead_product_id,
      th.lead_stage,
      wc.display_name,
      lm.body as last_message,
      lm.created_at as last_message_at,
      round((extract(epoch from (now() - lm.created_at)) / 3600.0)::numeric, 1) as hours_waiting
    from master_store_private.wa_threads th
    join master_store_private.wa_contacts wc on wc.phone = th.phone
    cross join lateral (
      select m.direction, m.body, m.created_at
      from master_store_private.wa_messages m
      where m.thread_id = th.id
      order by m.created_at desc
      limit 1
    ) lm
    where lm.direction = 'inbound'
      and coalesce(wc.opt_out, false) = false
    order by lm.created_at asc
    limit v_limit
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'phone', l.phone,
    'customer_name', coalesce(nullif(l.display_name, ''), l.phone),
    'last_message', left(l.last_message, 220),
    'last_message_at', l.last_message_at,
    'hours_waiting', l.hours_waiting,
    'is_stale', l.hours_waiting >= v_stale,
    'lead_product_id', l.lead_product_id,
    'lead_stage', l.lead_stage,
    'owed_egp', coalesce((
      select round((coalesce(sum(s.amount_piasters), 0)::numeric) / 100.0, 2)
      from public.master_crm_subscriptions s
      join public.master_crm_contacts c on c.id = s.contact_id
      where master_store_private.wa_normalize_phone(c.phone) = l.phone
        and s.payment_status = 'unpaid'
        and coalesce(s.lifecycle, 'pending') <> 'cancelled'
    ), 0)
  ) order by l.last_message_at asc), '[]'::jsonb)
  into v_forgotten
  from latest_msgs l;

  select count(*) into v_pending_fulfillment_count
  from public.master_crm_subscriptions s
  join public.master_crm_contacts c on c.id = s.contact_id
  where s.payment_status = 'paid'
    and s.lifecycle = 'pending'
    and master_store_private.wa_normalize_phone(c.phone) is not null;

  select coalesce(jsonb_agg(jsonb_build_object(
    'phone', f.norm_phone,
    'customer_name', f.customer_name,
    'product', f.product,
    'plan', f.plan,
    'amount_egp', round(f.amount_piasters::numeric / 100.0, 2),
    'ordered_on', f.ordered_on,
    'created_at', f.created_at,
    'notes', left(coalesce(f.notes, ''), 160)
  ) order by f.created_at asc), '[]'::jsonb)
  into v_pending_fulfillment
  from (
    select
      master_store_private.wa_normalize_phone(c.phone) as norm_phone,
      coalesce(nullif(trim(c.name), ''), 'عميل مدفوع') as customer_name,
      s.product, s.plan, coalesce(s.amount_piasters, 0) as amount_piasters, s.ordered_on, s.created_at, s.notes
    from public.master_crm_subscriptions s
    join public.master_crm_contacts c on c.id = s.contact_id
    where s.payment_status = 'paid'
      and s.lifecycle = 'pending'
      and master_store_private.wa_normalize_phone(c.phone) is not null
    order by s.created_at asc
    limit v_limit
  ) f;

  select count(*) into v_expiring_count
  from public.master_crm_subscriptions s
  join public.master_crm_contacts c on c.id = s.contact_id
  where s.lifecycle = 'active'
    and s.ends_on is not null
    and s.ends_on >= v_today
    and s.ends_on <= v_today + 7
    and master_store_private.wa_normalize_phone(c.phone) is not null;

  select coalesce(jsonb_agg(jsonb_build_object(
    'phone', e.norm_phone,
    'customer_name', e.customer_name,
    'product', e.product,
    'plan', e.plan,
    'ends_on', e.ends_on
  ) order by e.ends_on asc), '[]'::jsonb)
  into v_expiring
  from (
    select
      master_store_private.wa_normalize_phone(c.phone) as norm_phone,
      coalesce(nullif(trim(c.name), ''), 'عميل') as customer_name,
      s.product, s.plan, s.ends_on
    from public.master_crm_subscriptions s
    join public.master_crm_contacts c on c.id = s.contact_id
    where s.lifecycle = 'active'
      and s.ends_on is not null
      and s.ends_on >= v_today
      and s.ends_on <= v_today + 7
      and master_store_private.wa_normalize_phone(c.phone) is not null
    order by s.ends_on asc
    limit v_limit
  ) e;

  return jsonb_build_object(
    'summary', jsonb_build_object(
      'unpaid_customers', v_unpaid_customers,
      'unpaid_items', v_unpaid_items,
      'total_owed_egp', round(v_total_owed_piasters::numeric / 100.0, 2),
      'forgotten_chats_count', v_forgotten_count,
      'stale_chats_count', v_stale_count,
      'pending_fulfillment_count', v_pending_fulfillment_count,
      'expiring_soon_count', v_expiring_count,
      'attention_total', v_unpaid_customers + v_forgotten_count + v_pending_fulfillment_count
    ),
    'unpaid_dues', v_unpaid,
    'forgotten_chats', v_forgotten,
    'pending_fulfillment', v_pending_fulfillment,
    'expiring_soon', v_expiring
  );
end;
$$;
revoke all on function master_store_private.wa_get_followup_radar(integer, integer) from public, anon, authenticated;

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

  if p_segment = 'forgotten_followup' then
    return query
    select
      th.phone,
      coalesce(nullif(wc.display_name, ''), 'عميلنا العزيز'),
      coalesce(nullif(th.lead_product_id, ''), 'خدمات MASTER STORE'),
      ''::text,
      null::date,
      'whatsapp'::text,
      coalesce(wc.opt_out, false),
      (wc.last_campaign_at is not null and wc.last_campaign_at > now() - make_interval(hours => v_cooldown))
    from master_store_private.wa_threads th
    join master_store_private.wa_contacts wc on wc.phone = th.phone
    cross join lateral (
      select m.direction, m.created_at
      from master_store_private.wa_messages m
      where m.thread_id = th.id
      order by m.created_at desc
      limit 1
    ) lm
    where lm.direction = 'inbound'
      and (v_prod = '' or strpos(lower(coalesce(th.lead_product_id, '')), v_prod) > 0)
    order by lm.created_at asc;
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
  v_idx integer := 0;
  v_rec record;
  v_msg text;
  v_var text;
  v_var_count integer;
  v_msg_id uuid;
  v_search text;
  v_filter text;
  v_radar jsonb;
begin
  if u is null or not exists (select 1 from public.master_store_admins where user_id = u) then
    raise exception 'ADMIN_REQUIRED';
  end if;

  if op = 'followup_radar' then
    return master_store_private.wa_get_followup_radar(
      coalesce((args->>'stale_hours')::integer, 2),
      coalesce((args->>'limit')::integer, 40)
    );
  end if;

  if op = 'request_relink_resync' then
    update master_store_private.wa_settings
    set pending_worker_command = 'relink_full_history', updated_at = now()
    where id = 1;
    insert into public.master_store_admin_audit(admin_id, action, target, after_data)
    values (u, 'wa_request_relink_resync', '1', jsonb_build_object('pending_worker_command', 'relink_full_history'));
    return jsonb_build_object('ok', true, 'pending_worker_command', 'relink_full_history');
  end if;

  if op = 'dashboard' then
    v_days := coalesce((args->>'days')::integer, 30);
    if v_days not in (1, 7, 30, 90) then v_days := 30; end if;
    v_cutoff := v_today - (v_days - 1);
    v_search := lower(trim(coalesce(args->>'search', '')));
    v_filter := coalesce(args->>'filter', 'all');

    select * into v_settings from master_store_private.wa_settings where id = 1;
    v_radar := master_store_private.wa_get_followup_radar(2, 10);

    return jsonb_build_object(
      'settings', to_jsonb(v_settings),
      'radar_summary', v_radar->'summary',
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
              or (v_filter = 'unanswered' and exists (
                select 1 from master_store_private.wa_messages lm
                where lm.thread_id = th.id
                  and lm.id = (select m2.id from master_store_private.wa_messages m2 where m2.thread_id = th.id order by m2.created_at desc limit 1)
                  and lm.direction = 'inbound'
              ))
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
      'dossier', master_store_private.wa_customer_dossier(v_phone),
      'messages', coalesce((
        select jsonb_agg(to_jsonb(m) order by m.created_at asc)
        from (
          select * from master_store_private.wa_messages
          where phone = v_phone
          order by created_at desc
          limit 120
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
  v_dir text;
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
  v_msg jsonb;
  v_ts timestamptz;
  v_inserted integer := 0;
  v_touched_phones text[] := '{}';
  v_p text;
  v_last_m record;
begin
  select * into v_settings from master_store_private.wa_settings where id = 1;

  if op = 'get_config' then
    return jsonb_build_object(
      'settings', to_jsonb(v_settings),
      'workers', coalesce((select jsonb_agg(to_jsonb(w)) from master_store_private.wa_worker_heartbeat w), '[]'::jsonb)
    );
  end if;

  if op = 'ack_worker_command' then
    update master_store_private.wa_settings
    set pending_worker_command = '', updated_at = now()
    where id = 1
      and (coalesce(args->>'command', '') = '' or pending_worker_command = args->>'command');
    return jsonb_build_object('ok', true);
  end if;

  if op = 'followup_radar' then
    return master_store_private.wa_get_followup_radar(
      coalesce((args->>'stale_hours')::integer, 2),
      coalesce((args->>'limit')::integer, 15)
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
    return jsonb_build_object('ok', true, 'pending_command', coalesce(v_settings.pending_worker_command, ''));
  end if;

  if op = 'import_history' then
    for v_msg in
      select value from jsonb_array_elements(coalesce(args->'messages', '[]'::jsonb)) limit 250
    loop
      v_phone := master_store_private.wa_normalize_phone(v_msg->>'phone');
      v_body := trim(coalesce(v_msg->>'body', ''));
      if v_phone is null or length(v_body) < 1 then
        continue;
      end if;
      v_channel := case when v_msg->>'channel' in ('baileys', 'meta_cloud', 'assisted') then v_msg->>'channel' else 'baileys' end;
      v_dir := case when v_msg->>'direction' = 'outbound' then 'outbound' else 'inbound' end;
      v_mode := case when v_dir = 'inbound' then null when v_msg->>'reply_mode' in ('ai', 'catalog', 'human', 'campaign', 'template', 'system') then v_msg->>'reply_mode' else 'human' end;
      v_ext := nullif(trim(coalesce(v_msg->>'external_id', '')), '');
      begin
        if (v_msg->>'message_ts') ~ '^\d{10,13}$' then
          v_ts := least(now(), to_timestamp(case when length(v_msg->>'message_ts') = 13 then (v_msg->>'message_ts')::double precision / 1000.0 else (v_msg->>'message_ts')::double precision end));
        elsif nullif(trim(coalesce(v_msg->>'message_ts', '')), '') is not null then
          v_ts := least(now(), (v_msg->>'message_ts')::timestamptz);
        else
          v_ts := now();
        end if;
      exception when others then
        v_ts := now();
      end;

      select id into v_crm_id from public.master_crm_contacts
      where master_store_private.wa_normalize_phone(phone) = v_phone
      order by updated_at desc limit 1;

      insert into master_store_private.wa_contacts(phone, display_name, crm_contact_id)
      values (v_phone, left(trim(coalesce(v_msg->>'display_name', '')), 120), v_crm_id)
      on conflict (phone) do update set
        display_name = case when length(master_store_private.wa_contacts.display_name) = 0 and length(excluded.display_name) > 0 then excluded.display_name else master_store_private.wa_contacts.display_name end,
        crm_contact_id = coalesce(master_store_private.wa_contacts.crm_contact_id, excluded.crm_contact_id);

      insert into master_store_private.wa_threads(phone, channel, last_message_at, last_preview)
      values (v_phone, v_channel, v_ts, left(v_body, 280))
      on conflict (phone) do nothing
      returning * into v_thread;
      if not found then
        select * into v_thread from master_store_private.wa_threads where phone = v_phone;
      end if;

      insert into master_store_private.wa_messages(
        thread_id, phone, direction, channel, reply_mode, provider, external_id, body, metadata, delivery_status, created_at
      ) values (
        v_thread.id,
        v_phone,
        v_dir,
        v_channel,
        v_mode,
        case when v_dir = 'outbound' then 'history_sync' else '' end,
        v_ext,
        left(v_body, 8000),
        coalesce(v_msg->'metadata', jsonb_build_object('imported', true)),
        case when v_dir = 'outbound' then 'sent' else 'received' end,
        v_ts
      ) on conflict (channel, external_id) where external_id is not null and external_id <> '' do nothing;

      if found then
        v_inserted := v_inserted + 1;
        if not (v_phone = any(v_touched_phones)) then
          v_touched_phones := array_append(v_touched_phones, v_phone);
        end if;
      end if;
    end loop;

    foreach v_p in array v_touched_phones
    loop
      select id, phone into v_thread from master_store_private.wa_threads where phone = v_p;
      if found then
        select direction, body, created_at into v_last_m
        from master_store_private.wa_messages
        where thread_id = v_thread.id
        order by created_at desc
        limit 1;
        if found then
          update master_store_private.wa_threads
          set
            last_message_at = v_last_m.created_at,
            last_preview = left(v_last_m.body, 280),
            unread_count = case when v_last_m.direction = 'inbound' then greatest(unread_count, 1) else 0 end
          where id = v_thread.id;
        end if;
        update master_store_private.wa_contacts wc
        set
          inbound_count = (select count(*) from master_store_private.wa_messages m where m.phone = v_p and m.direction = 'inbound'),
          outbound_count = (select count(*) from master_store_private.wa_messages m where m.phone = v_p and m.direction = 'outbound'),
          last_inbound_at = (select max(m.created_at) from master_store_private.wa_messages m where m.phone = v_p and m.direction = 'inbound'),
          last_outbound_at = (select max(m.created_at) from master_store_private.wa_messages m where m.phone = v_p and m.direction = 'outbound'),
          updated_at = now()
        where wc.phone = v_p;
      end if;
    end loop;

    return jsonb_build_object('ok', true, 'inserted', v_inserted, 'threads_updated', coalesce(array_length(v_touched_phones, 1), 0));
  end if;

  if op = 'inbound_context' then
    v_phone := master_store_private.wa_normalize_phone(args->>'phone');
    if v_phone is null then raise exception 'INVALID_PHONE'; end if;
    select * into v_contact from master_store_private.wa_contacts where phone = v_phone;
    select * into v_thread from master_store_private.wa_threads where phone = v_phone;

    select coalesce(jsonb_agg(jsonb_build_object('role', case when m.direction = 'inbound' then 'user' else 'assistant' end, 'content', left(m.body, 1200)) order by m.created_at asc), '[]'::jsonb)
    into v_recent
    from (
      select direction, body, created_at
      from master_store_private.wa_messages
      where phone = v_phone
      order by created_at desc
      limit 18
    ) m;

    return jsonb_build_object(
      'contact', to_jsonb(v_contact),
      'thread', to_jsonb(v_thread),
      'settings', to_jsonb(v_settings),
      'recent_messages', v_recent,
      'customer_context', master_store_private.wa_customer_dossier(v_phone)
    );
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
      limit 18
    ) m;

    return jsonb_build_object(
      'duplicate', false,
      'contact', to_jsonb(v_contact),
      'thread', to_jsonb(v_thread),
      'settings', to_jsonb(v_settings),
      'recent_messages', v_recent,
      'customer_context', master_store_private.wa_customer_dossier(v_phone)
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
      unread_count = 0,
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
        set last_message_at = now(), last_preview = left(v_rec.rendered_message, 280), unread_count = 0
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
