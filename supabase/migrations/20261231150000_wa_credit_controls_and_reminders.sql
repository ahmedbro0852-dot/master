-- Credit / no-deferred-payment controls, permanent bot reply blocks, and daily payment reminders.

create table if not exists master_store_private.wa_credit_controls (
  phone text primary key,
  display_name text not null default '',
  no_deferred boolean not null default true,
  block_bot_reply boolean not null default false,
  daily_reminder_enabled boolean not null default false,
  reminder_hour integer not null default 13 check (reminder_hour between 10 and 20),
  reminder_message text not null default '',
  reason text not null default '',
  last_reminded_day date,
  last_reminded_at timestamptz,
  last_reminder_status text not null default '' check (last_reminder_status in ('', 'claimed', 'sent', 'failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists wa_credit_controls_reminder_idx
  on master_store_private.wa_credit_controls (daily_reminder_enabled, last_reminded_day)
  where daily_reminder_enabled = true;

alter table master_store_private.wa_credit_controls enable row level security;
revoke all on master_store_private.wa_credit_controls from public, anon, authenticated;

-- Seed initial strict controls requested by owner (idempotent on existing rows unless explicitly updated).
insert into master_store_private.wa_credit_controls (
  phone, display_name, no_deferred, block_bot_reply, daily_reminder_enabled, reminder_hour, reminder_message, reason
) values
(
  '201066349784',
  'Hadf',
  true,
  true,
  false,
  13,
  '',
  'خلاف سابق — ممنوع رد البوت نهائيًا وممنوع تأخير أي فلوس أو آجل تاني مستحيل'
),
(
  '201505457807',
  'Yaz',
  true,
  false,
  true,
  13,
  E'أهلًا بيك يا غالي في *MASTER STORE* 👋\nتذكير يومي بخصوص المبلغ المستحق سداده.\nيرجى التحويل وإرسال سكرين شوت الإيصال هنا في أقرب وقت:\n• محفظة كاش: 01500950624\n• إنستا باي: 01505896364',
  'ممنوع تأخير أي فلوس أو آجل مستحيل — الدفع مقدم فقط + تذكير يومي بالسداد'
)
on conflict (phone) do nothing;

-- Sync wa_contacts & wa_threads for blocked / restricted contacts.
update master_store_private.wa_contacts
set
  ai_paused = true,
  opt_out = true,
  opt_out_at = coalesce(opt_out_at, now()),
  opt_out_reason = case when opt_out_reason = '' then 'admin_bot_block_no_deferred' else opt_out_reason end,
  tags = array(select distinct unnest(coalesce(tags, '{}'::text[]) || array['no_deferred', 'bot_blocked'])),
  notes = case
    when coalesce(notes, '') = '' then 'ممنوع رد البوت نهائيًا وممنوع تأخير أي فلوس أو آجل تاني مستحيل.'
    when strpos(notes, 'ممنوع') = 0 then notes || E'\nممنوع رد البوت نهائيًا وممنوع تأخير أي فلوس أو آجل تاني مستحيل.'
    else notes
  end,
  updated_at = now()
where phone = '201066349784';

update master_store_private.wa_threads
set status = 'handoff', unread_count = 0
where phone = '201066349784';

update master_store_private.wa_contacts
set
  tags = array(select distinct unnest(coalesce(tags, '{}'::text[]) || array['no_deferred', 'daily_payment_reminder'])),
  notes = case
    when coalesce(notes, '') = '' then 'ممنوع تأخير أي فلوس أو آجل مستحيل — الدفع مقدم فقط + تذكير يومي بالسداد.'
    when strpos(notes, 'ممنوع') = 0 then notes || E'\nممنوع تأخير أي فلوس أو آجل مستحيل — الدفع مقدم فقط + تذكير يومي بالسداد.'
    else notes
  end,
  updated_at = now()
where phone = '201505457807';

-- Prevent human operator replies from ever unpausing a contact with block_bot_reply = true.
create or replace function master_store_private.wa_operator_turn() returns trigger
language plpgsql security definer set search_path = '' as $$
declare last_handoff timestamptz;
begin
 if new.direction<>'outbound' or new.reply_mode is distinct from 'human' then return new; end if;
 if new.provider='history_sync' and new.metadata->>'manual_from_phone'='true' then
   new.created_at:=clock_timestamp();
 elsif new.provider<>'admin' then return new;
 end if;
 if exists (
   select 1 from master_store_private.wa_credit_controls cc
   where cc.phone = new.phone and cc.block_bot_reply
 ) then
   return new;
 end if;
 select max(created_at) into last_handoff from master_store_private.wa_messages
 where phone=new.phone and direction='outbound' and reply_mode='system' and model='handoff_guard';
 if last_handoff is not null and not exists(select 1 from public.master_store_admin_audit
    where action='wa_toggle_pause' and target=new.phone and created_at>=last_handoff)
 then
   update master_store_private.wa_contacts set ai_paused=false,updated_at=now()
   where phone=new.phone and ai_paused and exists(select 1 from master_store_private.wa_threads
     where id=new.thread_id and status='handoff' and lead_stage='support');
   if found then update master_store_private.wa_threads set status='open',lead_stage='inquiry' where id=new.thread_id; end if;
 end if;
 return new;
end $$;
revoke all on function master_store_private.wa_operator_turn() from public, anon, authenticated;

-- Include credit_control state inside wa_customer_dossier(p_phone).
alter function master_store_private.wa_customer_dossier(text) rename to wa_dossier_before_credit;
create function master_store_private.wa_customer_dossier(p_phone text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_norm text := master_store_private.wa_normalize_phone(p_phone);
  v_base jsonb := coalesce(master_store_private.wa_dossier_before_credit(p_phone), '{}'::jsonb);
  v_cc master_store_private.wa_credit_controls;
begin
  if v_norm is null then
    return v_base;
  end if;
  select * into v_cc from master_store_private.wa_credit_controls where phone = v_norm;
  if not found then
    return v_base;
  end if;
  return v_base || jsonb_build_object(
    'credit_control', jsonb_build_object(
      'no_deferred', v_cc.no_deferred,
      'block_bot_reply', v_cc.block_bot_reply,
      'daily_reminder_enabled', v_cc.daily_reminder_enabled,
      'reason', v_cc.reason
    )
  );
end $$;
revoke all on function master_store_private.wa_customer_dossier(text) from public, anon, authenticated;

-- Extend wa_worker to enforce block_bot_reply, exclude restricted contacts from sales promos, and run daily payment reminders.
alter function master_store_private.wa_worker(text, jsonb) rename to wa_worker_before_credit;
create function master_store_private.wa_worker(op text, args jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamp := now() at time zone 'Africa/Cairo';
  v_today date := v_now::date;
  v_hour int := extract(hour from v_now);
  v_cfg master_store_private.wa_settings;
  v_phone text;
  v_res jsonb;
  v_cc master_store_private.wa_credit_controls;
  v_thread master_store_private.wa_threads;
  v_body text;
  v_day date;
  v_status text;
begin
  if op in ('inbound', 'inbound_context') then
    v_res := master_store_private.wa_worker_before_credit(op, args);
    v_phone := master_store_private.wa_normalize_phone(coalesce(v_res#>>'{contact,phone}', args->>'phone'));
    if v_phone is not null and exists (
      select 1 from master_store_private.wa_credit_controls cc
      where cc.phone = v_phone and cc.block_bot_reply
    ) then
      update master_store_private.wa_contacts
      set ai_paused = true, updated_at = now()
      where phone = v_phone and not ai_paused;
      if v_res ? 'contact' then
        v_res := jsonb_set(v_res, '{contact,ai_paused}', 'true'::jsonb, true);
      end if;
    end if;
    return v_res;
  end if;

  if op = 'claim_proactive_target' then
    v_res := master_store_private.wa_worker_before_credit(op, args);
    if v_res->>'status' = 'claimed' then
      v_phone := master_store_private.wa_normalize_phone(v_res#>>'{target,phone}');
      if v_phone is not null and exists (
        select 1 from master_store_private.wa_credit_controls cc
        where cc.phone = v_phone and (cc.block_bot_reply or cc.no_deferred)
      ) then
        update master_store_private.wa_proactive_log
        set status = 'skipped', error_message = 'credit_control_excluded'
        where id = (v_res->>'job_id')::uuid;
        return jsonb_build_object('status', 'idle');
      end if;
    end if;
    return v_res;
  end if;

  if op = 'ops_finish' and args->>'type' = 'payment_reminder' then
    v_phone := master_store_private.wa_normalize_phone(args->>'phone');
    v_day := (args->>'day')::date;
    if coalesce(args->>'skipped', 'false') = 'true' and coalesce(args->>'ok', 'false') <> 'true' then
      update master_store_private.wa_credit_controls
      set last_reminded_day = null, last_reminder_status = '', updated_at = now()
      where phone = v_phone and last_reminded_day = v_day and last_reminder_status = 'claimed';
      return '{}'::jsonb;
    end if;
    v_status := case when args->>'ok' = 'true' then 'sent' else 'failed' end;
    update master_store_private.wa_credit_controls
    set last_reminder_status = v_status, updated_at = now()
    where phone = v_phone and last_reminded_day = v_day and last_reminder_status = 'claimed'
    returning * into v_cc;

    if found and v_status = 'sent' then
      v_body := left(coalesce(nullif(trim(coalesce(args->>'body', '')), ''), v_cc.reminder_message), 1500);
      insert into master_store_private.wa_threads(phone, channel, status, last_message_at, last_preview, unread_count)
      values (v_phone, 'baileys', 'open', now(), left(v_body, 280), 0)
      on conflict (phone) do update
        set last_message_at = now(), last_preview = left(v_body, 280)
      returning * into v_thread;

      insert into master_store_private.wa_messages(
        thread_id, phone, direction, channel, reply_mode, provider, body, delivery_status, external_id
      ) values (
        v_thread.id, v_phone, 'outbound', 'baileys', 'system', 'payment_reminder',
        v_body, 'sent', left(coalesce(args->>'ext', ''), 200)
      ) on conflict do nothing;

      update master_store_private.wa_contacts
      set outbound_count = outbound_count + 1, last_outbound_at = now(), updated_at = now()
      where phone = v_phone;
    end if;
    return '{}'::jsonb;
  end if;

  if op = 'ops_ready' and args->>'type' = 'payment_reminder' then
    v_phone := master_store_private.wa_normalize_phone(args->>'phone');
    v_day := (args->>'day')::date;
    select * into strict v_cfg from master_store_private.wa_settings where id = 1;
    if not v_cfg.bot_enabled or v_cfg.channel_mode not in ('hybrid', 'baileys') or
      (case when v_cfg.quiet_hours_start < v_cfg.quiet_hours_end then v_hour >= v_cfg.quiet_hours_start and v_hour < v_cfg.quiet_hours_end
            when v_cfg.quiet_hours_start > v_cfg.quiet_hours_end then v_hour >= v_cfg.quiet_hours_start or v_hour < v_cfg.quiet_hours_end
            else false end) then
      return '{"ready":false}'::jsonb;
    end if;
    return jsonb_build_object(
      'ready',
      exists (
        select 1
        from master_store_private.wa_credit_controls cc
        left join master_store_private.wa_contacts wc on wc.phone = cc.phone
        where cc.phone = v_phone
          and cc.daily_reminder_enabled
          and not cc.block_bot_reply
          and cc.last_reminded_day = v_day
          and cc.last_reminder_status = 'claimed'
          and not coalesce(wc.opt_out, false)
          and not coalesce(wc.ai_paused, false)
      )
    );
  end if;

  if op = 'ops_claim' then
    v_res := master_store_private.wa_worker_before_credit(op, args);
    if v_res is not null and v_res <> '{}'::jsonb then
      return v_res;
    end if;

    select * into strict v_cfg from master_store_private.wa_settings where id = 1;
    if not v_cfg.bot_enabled or v_cfg.channel_mode not in ('hybrid', 'baileys') or
      (case when v_cfg.quiet_hours_start < v_cfg.quiet_hours_end then v_hour >= v_cfg.quiet_hours_start and v_hour < v_cfg.quiet_hours_end
            when v_cfg.quiet_hours_start > v_cfg.quiet_hours_end then v_hour >= v_cfg.quiet_hours_start or v_hour < v_cfg.quiet_hours_end
            else false end) then
      return '{}'::jsonb;
    end if;

    select cc.* into v_cc
    from master_store_private.wa_credit_controls cc
    left join master_store_private.wa_contacts wc on wc.phone = cc.phone
    where cc.daily_reminder_enabled = true
      and cc.block_bot_reply = false
      and (cc.last_reminded_day is null or cc.last_reminded_day < v_today)
      and v_hour between cc.reminder_hour and 20
      and not coalesce(wc.opt_out, false)
      and not coalesce(wc.ai_paused, false)
      and not master_store_private.wa_is_blocked_proactive_phone(cc.phone, master_store_private.wa_normalize_phone(v_cfg.owner_phone))
      and not exists (
        select 1 from master_store_private.wa_messages m
        where m.phone = cc.phone and m.created_at > now() - interval '15 minutes'
      )
    order by cc.last_reminded_day nulls first, cc.updated_at asc
    limit 1
    for update of cc skip locked;

    if found then
      update master_store_private.wa_credit_controls
      set last_reminded_day = v_today, last_reminded_at = now(), last_reminder_status = 'claimed', updated_at = now()
      where phone = v_cc.phone;

      return jsonb_build_object(
        'type', 'payment_reminder',
        'phone', v_cc.phone,
        'day', v_today::text,
        'body', coalesce(nullif(trim(v_cc.reminder_message), ''),
          E'أهلًا بيك يا غالي في *MASTER STORE* 👋\nتذكير يومي بخصوص المبلغ المستحق سداده. يرجى التحويل وإرسال صورة الإيصال هنا:\n• محفظة كاش: 01500950624\n• إنستا باي: 01505896364')
      );
    end if;
    return '{}'::jsonb;
  end if;

  return master_store_private.wa_worker_before_credit(op, args);
end $$;

revoke all on function master_store_private.wa_worker(text, jsonb) from public, anon, authenticated;
grant execute on function master_store_private.wa_worker(text, jsonb) to service_role;

-- Admin RPC to inspect and manage the no-deferred-payment list & daily reminders.
create or replace function public.ms_wa_credit_controls(op text default 'list', args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := auth.uid();
  v_phone text;
  v_no_deferred boolean;
  v_block_bot boolean;
  v_daily boolean;
  v_hour int;
  v_reason text;
  v_msg text;
  v_name text;
  v_row master_store_private.wa_credit_controls;
begin
  if not exists (select 1 from public.master_store_admins where user_id = v_admin) then
    raise exception 'ADMIN_REQUIRED';
  end if;

  if op = 'list' then
    return jsonb_build_object(
      'items', coalesce((
        select jsonb_agg(jsonb_build_object(
          'phone', cc.phone,
          'display_name', coalesce(nullif(cc.display_name, ''), wc.display_name, ''),
          'no_deferred', cc.no_deferred,
          'block_bot_reply', cc.block_bot_reply,
          'daily_reminder_enabled', cc.daily_reminder_enabled,
          'reminder_hour', cc.reminder_hour,
          'reminder_message', cc.reminder_message,
          'reason', cc.reason,
          'last_reminded_day', cc.last_reminded_day,
          'last_reminded_at', cc.last_reminded_at,
          'last_reminder_status', cc.last_reminder_status,
          'ai_paused', coalesce(wc.ai_paused, false),
          'opt_out', coalesce(wc.opt_out, false),
          'updated_at', cc.updated_at
        ) order by cc.block_bot_reply desc, cc.daily_reminder_enabled desc, cc.updated_at desc)
        from master_store_private.wa_credit_controls cc
        left join master_store_private.wa_contacts wc on wc.phone = cc.phone
      ), '[]'::jsonb)
    );
  end if;

  v_phone := master_store_private.wa_normalize_phone(args->>'phone');
  if v_phone is null or length(v_phone) < 10 then
    raise exception 'INVALID_PHONE';
  end if;

  if op = 'upsert' then
    v_no_deferred := coalesce((args->>'no_deferred')::boolean, true);
    v_block_bot := coalesce((args->>'block_bot_reply')::boolean, false);
    v_daily := coalesce((args->>'daily_reminder_enabled')::boolean, false) and not v_block_bot;
    v_hour := least(20, greatest(10, coalesce((args->>'reminder_hour')::int, 13)));
    v_reason := left(trim(coalesce(args->>'reason', '')), 400);
    v_msg := left(trim(coalesce(args->>'reminder_message', '')), 1500);
    v_name := left(trim(coalesce(args->>'display_name', '')), 120);

    insert into master_store_private.wa_credit_controls (
      phone, display_name, no_deferred, block_bot_reply, daily_reminder_enabled,
      reminder_hour, reminder_message, reason, updated_at
    ) values (
      v_phone, v_name, v_no_deferred, v_block_bot, v_daily,
      v_hour, v_msg, v_reason, now()
    )
    on conflict (phone) do update set
      display_name = case when excluded.display_name <> '' then excluded.display_name else master_store_private.wa_credit_controls.display_name end,
      no_deferred = excluded.no_deferred,
      block_bot_reply = excluded.block_bot_reply,
      daily_reminder_enabled = excluded.daily_reminder_enabled,
      reminder_hour = excluded.reminder_hour,
      reminder_message = case when excluded.reminder_message <> '' then excluded.reminder_message else master_store_private.wa_credit_controls.reminder_message end,
      reason = case when excluded.reason <> '' then excluded.reason else master_store_private.wa_credit_controls.reason end,
      updated_at = now()
    returning * into v_row;

    insert into master_store_private.wa_contacts (phone, display_name, ai_paused, opt_out, tags, notes)
    values (
      v_phone,
      v_row.display_name,
      v_block_bot,
      v_block_bot,
      array_remove(array[
        case when v_no_deferred then 'no_deferred' end,
        case when v_block_bot then 'bot_blocked' end,
        case when v_daily then 'daily_payment_reminder' end
      ], null),
      v_row.reason
    )
    on conflict (phone) do update set
      ai_paused = case when v_block_bot then true else master_store_private.wa_contacts.ai_paused end,
      opt_out = case when v_block_bot then true else master_store_private.wa_contacts.opt_out end,
      tags = array(
        select distinct tag from unnest(
          array_remove(array_remove(array_remove(coalesce(master_store_private.wa_contacts.tags, '{}'::text[]), 'no_deferred'), 'bot_blocked'), 'daily_payment_reminder')
          || array_remove(array[
            case when v_no_deferred then 'no_deferred' end,
            case when v_block_bot then 'bot_blocked' end,
            case when v_daily then 'daily_payment_reminder' end
          ], null)
        ) tag
      ),
      updated_at = now();

    if v_block_bot then
      update master_store_private.wa_threads set status = 'handoff', unread_count = 0 where phone = v_phone;
    end if;

    insert into public.master_store_admin_audit (admin_id, action, target, after_data)
    values (v_admin, 'wa_credit_control_upsert', v_phone, to_jsonb(v_row));
    return to_jsonb(v_row);
  end if;

  if op = 'remove' then
    delete from master_store_private.wa_credit_controls where phone = v_phone;
    update master_store_private.wa_contacts
    set tags = array_remove(array_remove(array_remove(coalesce(tags, '{}'::text[]), 'no_deferred'), 'bot_blocked'), 'daily_payment_reminder'),
        updated_at = now()
    where phone = v_phone;
    insert into public.master_store_admin_audit (admin_id, action, target, after_data)
    values (v_admin, 'wa_credit_control_remove', v_phone, '{}'::jsonb);
    return jsonb_build_object('ok', true);
  end if;

  raise exception 'INVALID_CREDIT_OP';
end $$;

revoke all on function public.ms_wa_credit_controls(text, jsonb) from public, anon;
grant execute on function public.ms_wa_credit_controls(text, jsonb) to authenticated;
