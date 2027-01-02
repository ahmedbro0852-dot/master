-- Master Store Facebook Page, Messenger, Comments & Meta Ads Automation System
-- Isolated inside master_store_private; RLS enabled on every table; accessed only via admin-checked RPCs or authenticated worker RPCs.

create schema if not exists master_store_private;
revoke all on schema master_store_private from public, anon;
grant usage on schema master_store_private to authenticated, service_role;

-- 1. Global Facebook & Meta Ads Settings (singleton row id = 1)
create table if not exists master_store_private.fb_settings (
  id integer primary key check (id = 1),
  bot_enabled boolean not null default true,
  comment_auto_reply_enabled boolean not null default true,
  comment_private_dm_enabled boolean not null default true,
  comment_auto_like_enabled boolean not null default true,
  comment_auto_hide_spam boolean not null default true,
  messenger_auto_reply_enabled boolean not null default true,
  autopost_enabled boolean not null default false,
  autopost_daily_cap integer not null default 2 check (autopost_daily_cap between 1 and 10),
  autopost_interval_hours integer not null default 8 check (autopost_interval_hours between 1 and 168),
  autopost_tone text not null default 'egyptian_sales' check (autopost_tone in ('egyptian_sales', 'educational', 'offer_flash', 'comparison')),
  autopost_include_price boolean not null default true,
  autopost_include_link boolean not null default true,
  autopost_auto_boost boolean not null default false,
  ads_autopilot_mode text not null default 'dry_run' check (ads_autopilot_mode in ('off', 'dry_run', 'live')),
  ads_daily_spend_cap_egp numeric(12,2) not null default 500.00 check (ads_daily_spend_cap_egp >= 0 and ads_daily_spend_cap_egp <= 1000000),
  ads_max_budget_increase_pct integer not null default 20 check (ads_max_budget_increase_pct between 5 and 50),
  ads_currency text not null default 'EGP' check (length(ads_currency) between 3 and 8),
  page_id text not null default '' check (length(page_id) <= 80),
  page_name text not null default 'Master Store' check (length(page_name) <= 140),
  ad_account_id text not null default '' check (length(ad_account_id) <= 80),
  pixel_id text not null default '' check (length(pixel_id) <= 80),
  ig_account_id text not null default '' check (length(ig_account_id) <= 80),
  ai_provider text not null default 'hybrid' check (ai_provider in ('hybrid', 'gemini', 'groq', 'openrouter', 'openai_compatible', 'darkapi', 'catalog_only')),
  ai_model text not null default '' check (length(ai_model) <= 120),
  system_persona text not null default 'رد بأسلوب موظف مبيعات مصري محترف وودود لـ Master Store، استخدم الأسعار الحية والروابط الرسمية فقط بدون اختراع أي سعر أو خصم، ورد بإيجاز ووضوح يشجع العميل على إتمام الطلب.' check (length(system_persona) <= 2000),
  comment_public_fallback text not null default 'منورنا يا فندم 🌸 بعتنالك كل التفاصيل والأسعار الحالية في الرسايل 📩✨' check (length(comment_public_fallback) <= 500),
  blocked_keywords text[] not null default array['عندي ارخص', 'تواصل معايا خاص', 'نصاب', 'نصابين', 'حرامي', 'حرامية', 'اربح من البيت', 'تداول مضمون', 'فوركس', 'تواصل واتس 01'],
  quiet_hours_start integer not null default 2 check (quiet_hours_start between 0 and 23),
  quiet_hours_end integer not null default 9 check (quiet_hours_end between 0 and 23),
  max_replies_per_hour integer not null default 60 check (max_replies_per_hour between 5 and 500),
  notify_owner_whatsapp boolean not null default true,
  last_sync_at timestamptz,
  last_cron_at timestamptz,
  last_autopost_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into master_store_private.fb_settings(id) values (1) on conflict (id) do nothing;

-- 2. Facebook & Instagram Contacts (PSID / IG-ID)
create table if not exists master_store_private.fb_contacts (
  psid text primary key check (length(trim(psid)) between 2 and 120),
  platform text not null default 'facebook' check (platform in ('facebook', 'instagram')),
  display_name text not null default '' check (length(display_name) <= 140),
  profile_pic text not null default '' check (length(profile_pic) <= 500),
  ai_paused boolean not null default false,
  opt_out boolean not null default false,
  source_ad_id text not null default '' check (length(source_ad_id) <= 80),
  source_ad_name text not null default '' check (length(source_ad_name) <= 200),
  source_post_id text not null default '' check (length(source_post_id) <= 120),
  last_intent text not null default '' check (length(last_intent) <= 80),
  lead_product_id text not null default '' check (length(lead_product_id) <= 100),
  tags text[] not null default '{}',
  notes text not null default '' check (length(notes) <= 2000),
  inbound_count integer not null default 0 check (inbound_count >= 0),
  outbound_count integer not null default 0 check (outbound_count >= 0),
  comment_count integer not null default 0 check (comment_count >= 0),
  last_inbound_at timestamptz,
  last_outbound_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists fb_contacts_source_ad_idx on master_store_private.fb_contacts(source_ad_id) where source_ad_id <> '';

-- 3. Messenger / Instagram DM Threads
create table if not exists master_store_private.fb_threads (
  id uuid primary key default gen_random_uuid(),
  psid text not null unique references master_store_private.fb_contacts(psid) on delete cascade,
  platform text not null default 'facebook' check (platform in ('facebook', 'instagram')),
  status text not null default 'open' check (status in ('open', 'handoff', 'closed')),
  source_ad_id text not null default '' check (length(source_ad_id) <= 80),
  source_ad_name text not null default '' check (length(source_ad_name) <= 200),
  lead_product_id text not null default '' check (length(lead_product_id) <= 100),
  lead_stage text not null default 'inquiry' check (lead_stage in ('inquiry', 'quoted', 'checkout_link', 'ordered', 'support', 'opt_out')),
  last_message_at timestamptz not null default now(),
  last_preview text not null default '' check (length(last_preview) <= 280),
  unread_count integer not null default 0 check (unread_count >= 0),
  created_at timestamptz not null default now()
);
create index if not exists fb_threads_last_msg_idx on master_store_private.fb_threads(last_message_at desc);
create index if not exists fb_threads_status_idx on master_store_private.fb_threads(status, last_message_at desc);

-- 4. Messenger / Private Reply Messages
create table if not exists master_store_private.fb_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references master_store_private.fb_threads(id) on delete cascade,
  psid text not null,
  direction text not null check (direction in ('inbound', 'outbound')),
  source text not null default 'messenger' check (source in ('messenger', 'private_reply', 'instagram_dm', 'simulator', 'human')),
  reply_mode text check (reply_mode in ('ai', 'catalog', 'human', 'rule', 'system')),
  provider text not null default '' check (length(provider) <= 60),
  model text not null default '' check (length(model) <= 120),
  external_id text,
  body text not null check (length(body) between 1 and 8000),
  metadata jsonb not null default '{}'::jsonb,
  delivery_status text not null default 'received' check (delivery_status in ('received', 'queued', 'sent', 'delivered', 'read', 'failed')),
  latency_ms integer check (latency_ms is null or latency_ms >= 0),
  created_at timestamptz not null default now()
);
create index if not exists fb_messages_thread_created_idx on master_store_private.fb_messages(thread_id, created_at desc);
create index if not exists fb_messages_created_dir_idx on master_store_private.fb_messages(direction, created_at desc);
create unique index if not exists fb_messages_external_id_uidx on master_store_private.fb_messages(source, external_id) where external_id is not null and external_id <> '';

-- 5. Comment Automation & Moderation Rules
create table if not exists master_store_private.fb_comment_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 140),
  enabled boolean not null default true,
  priority integer not null default 50 check (priority between 1 and 999),
  post_id text not null default '' check (length(post_id) <= 120),
  match_type text not null default 'keywords' check (match_type in ('keywords', 'all', 'spam', 'complaint')),
  keywords text[] not null default '{}',
  action_public_reply boolean not null default true,
  action_private_dm boolean not null default true,
  action_like boolean not null default true,
  action_hide boolean not null default false,
  reply_mode text not null default 'ai' check (reply_mode in ('ai', 'template')),
  public_template text not null default '' check (length(public_template) <= 1000),
  private_dm_template text not null default '' check (length(private_dm_template) <= 2000),
  product_id text not null default '' check (length(product_id) <= 100),
  hits_count bigint not null default 0 check (hits_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists fb_comment_rules_priority_idx on master_store_private.fb_comment_rules(enabled, priority asc);

-- 6. Facebook & Instagram Comments Log
create table if not exists master_store_private.fb_comments (
  id uuid primary key default gen_random_uuid(),
  comment_id text not null unique check (length(trim(comment_id)) between 2 and 160),
  platform text not null default 'facebook' check (platform in ('facebook', 'instagram')),
  post_id text not null check (length(trim(post_id)) between 1 and 160),
  post_message text not null default '' check (length(post_message) <= 1500),
  ad_id text not null default '' check (length(ad_id) <= 80),
  parent_comment_id text not null default '' check (length(parent_comment_id) <= 160),
  author_id text not null default '' check (length(author_id) <= 120),
  author_name text not null default '' check (length(author_name) <= 140),
  message text not null check (length(message) between 1 and 4000),
  status text not null default 'pending' check (status in ('pending', 'replied', 'hidden', 'ignored', 'handoff', 'failed')),
  is_hidden boolean not null default false,
  is_liked boolean not null default false,
  matched_rule_id uuid references master_store_private.fb_comment_rules(id) on delete set null,
  public_reply_text text not null default '' check (length(public_reply_text) <= 2000),
  public_reply_id text not null default '' check (length(public_reply_id) <= 160),
  private_dm_text text not null default '' check (length(private_dm_text) <= 4000),
  private_dm_status text not null default 'none' check (private_dm_status in ('none', 'sent', 'failed', 'skipped')),
  intent text not null default '' check (length(intent) <= 80),
  lead_product_id text not null default '' check (length(lead_product_id) <= 100),
  error_message text not null default '' check (length(error_message) <= 500),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  replied_at timestamptz
);
create index if not exists fb_comments_created_idx on master_store_private.fb_comments(created_at desc);
create index if not exists fb_comments_status_idx on master_store_private.fb_comments(status, created_at desc);
create index if not exists fb_comments_post_idx on master_store_private.fb_comments(post_id, created_at desc);
create index if not exists fb_comments_matched_rule_idx on master_store_private.fb_comments(matched_rule_id) where matched_rule_id is not null;

-- 7. Facebook Page Posts & Scheduled / Autopilot Queue
create table if not exists master_store_private.fb_posts (
  id uuid primary key default gen_random_uuid(),
  fb_post_id text unique,
  platform text not null default 'facebook' check (platform in ('facebook', 'instagram')),
  source text not null default 'manual' check (source in ('manual', 'scheduled', 'autopilot', 'synced')),
  product_id text not null default '' check (length(product_id) <= 100),
  title text not null default '' check (length(title) <= 200),
  message text not null check (length(message) between 1 and 8000),
  link_url text not null default '' check (length(link_url) <= 600),
  image_url text not null default '' check (length(image_url) <= 600),
  cta_type text not null default '' check (length(cta_type) <= 60),
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'publishing', 'published', 'failed', 'deleted')),
  scheduled_for timestamptz,
  published_at timestamptz,
  likes_count bigint not null default 0 check (likes_count >= 0),
  comments_count bigint not null default 0 check (comments_count >= 0),
  shares_count bigint not null default 0 check (shares_count >= 0),
  reach_count bigint not null default 0 check (reach_count >= 0),
  auto_reply_enabled boolean not null default true,
  error_message text not null default '' check (length(error_message) <= 500),
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists fb_posts_created_idx on master_store_private.fb_posts(created_at desc);
create index if not exists fb_posts_due_idx on master_store_private.fb_posts(scheduled_for asc) where status = 'scheduled';
create index if not exists fb_posts_created_by_idx on master_store_private.fb_posts(created_by) where created_by is not null;

-- 8. Synced Meta Ads Entities (Campaigns, Ad Sets, Ads + Insights)
create table if not exists master_store_private.fb_ad_entities (
  entity_id text primary key check (length(trim(entity_id)) between 2 and 100),
  entity_type text not null check (entity_type in ('campaign', 'adset', 'ad')),
  parent_id text not null default '' check (length(parent_id) <= 100),
  ad_account_id text not null default '' check (length(ad_account_id) <= 80),
  name text not null check (length(name) between 1 and 250),
  status text not null default 'PAUSED' check (length(status) <= 40),
  effective_status text not null default '' check (length(effective_status) <= 60),
  objective text not null default '' check (length(objective) <= 80),
  daily_budget_minor bigint not null default 0 check (daily_budget_minor >= 0),
  lifetime_budget_minor bigint not null default 0 check (lifetime_budget_minor >= 0),
  spend_today numeric(12,2) not null default 0,
  spend_7d numeric(12,2) not null default 0,
  impressions_7d bigint not null default 0,
  reach_7d bigint not null default 0,
  clicks_7d bigint not null default 0,
  ctr_7d numeric(8,4) not null default 0,
  cpc_7d numeric(12,4) not null default 0,
  cpm_7d numeric(12,4) not null default 0,
  messages_7d bigint not null default 0,
  leads_7d bigint not null default 0,
  purchases_7d bigint not null default 0,
  cost_per_result_7d numeric(12,4) not null default 0,
  frequency_7d numeric(8,4) not null default 0,
  product_id text not null default '' check (length(product_id) <= 100),
  raw_data jsonb not null default '{}'::jsonb,
  last_rule_action_at timestamptz,
  synced_at timestamptz not null default now()
);
create index if not exists fb_ad_entities_type_status_idx on master_store_private.fb_ad_entities(entity_type, status);
create index if not exists fb_ad_entities_parent_idx on master_store_private.fb_ad_entities(parent_id) where parent_id <> '';

-- 9. Automated Ads Optimization Rules
create table if not exists master_store_private.fb_ad_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 160),
  enabled boolean not null default true,
  target_type text not null default 'adset' check (target_type in ('campaign', 'adset', 'ad')),
  metric text not null check (metric in ('spend_today', 'spend_7d', 'cost_per_result_7d', 'ctr_7d', 'cpc_7d', 'cpm_7d', 'frequency_7d', 'messages_7d', 'spend_no_results')),
  operator text not null check (operator in ('gt', 'gte', 'lt', 'lte')),
  threshold numeric(12,4) not null,
  min_spend_egp numeric(12,2) not null default 50.00 check (min_spend_egp >= 0),
  min_impressions bigint not null default 500 check (min_impressions >= 0),
  action text not null check (action in ('pause', 'scale_up_pct', 'scale_down_pct', 'alert_only')),
  action_value numeric(10,2) not null default 0 check (action_value >= 0 and action_value <= 100),
  max_daily_budget_egp numeric(12,2) not null default 1000.00 check (max_daily_budget_egp >= 0),
  cooldown_hours integer not null default 24 check (cooldown_hours between 1 and 168),
  times_triggered bigint not null default 0 check (times_triggered >= 0),
  last_triggered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 10. Ads Rule Execution & Audit Log
create table if not exists master_store_private.fb_ad_rule_logs (
  id uuid primary key default gen_random_uuid(),
  rule_id uuid references master_store_private.fb_ad_rules(id) on delete set null,
  rule_name text not null default '',
  entity_id text not null default '',
  entity_name text not null default '',
  entity_type text not null default '',
  action text not null default '',
  dry_run boolean not null default true,
  status text not null default 'simulated' check (status in ('executed', 'simulated', 'skipped', 'failed')),
  before_state jsonb not null default '{}'::jsonb,
  after_state jsonb not null default '{}'::jsonb,
  reason text not null default '' check (length(reason) <= 600),
  created_at timestamptz not null default now()
);
create index if not exists fb_ad_rule_logs_created_idx on master_store_private.fb_ad_rule_logs(created_at desc);
create index if not exists fb_ad_rule_logs_rule_id_idx on master_store_private.fb_ad_rule_logs(rule_id) where rule_id is not null;

-- 11. Daily Facebook & Ads Analytics Rollup
create table if not exists master_store_private.fb_daily_stats (
  day date primary key,
  comments_received bigint not null default 0,
  comments_replied bigint not null default 0,
  comments_hidden bigint not null default 0,
  private_dms_sent bigint not null default 0,
  messages_inbound bigint not null default 0,
  messages_ai bigint not null default 0,
  messages_human bigint not null default 0,
  checkout_links_sent bigint not null default 0,
  handoffs bigint not null default 0,
  posts_published bigint not null default 0,
  ad_rules_executed bigint not null default 0,
  ad_spend_egp numeric(12,2) not null default 0,
  ad_messages bigint not null default 0,
  ad_clicks bigint not null default 0,
  product_hits jsonb not null default '{}'::jsonb
);

-- Enable RLS and lock down all tables (service_role / SECURITY DEFINER RPCs only)
alter table master_store_private.fb_settings enable row level security;
alter table master_store_private.fb_contacts enable row level security;
alter table master_store_private.fb_threads enable row level security;
alter table master_store_private.fb_messages enable row level security;
alter table master_store_private.fb_comment_rules enable row level security;
alter table master_store_private.fb_comments enable row level security;
alter table master_store_private.fb_posts enable row level security;
alter table master_store_private.fb_ad_entities enable row level security;
alter table master_store_private.fb_ad_rules enable row level security;
alter table master_store_private.fb_ad_rule_logs enable row level security;
alter table master_store_private.fb_daily_stats enable row level security;

revoke all on
  master_store_private.fb_settings,
  master_store_private.fb_contacts,
  master_store_private.fb_threads,
  master_store_private.fb_messages,
  master_store_private.fb_comment_rules,
  master_store_private.fb_comments,
  master_store_private.fb_posts,
  master_store_private.fb_ad_entities,
  master_store_private.fb_ad_rules,
  master_store_private.fb_ad_rule_logs,
  master_store_private.fb_daily_stats
from public, anon, authenticated;

grant all on
  master_store_private.fb_settings,
  master_store_private.fb_contacts,
  master_store_private.fb_threads,
  master_store_private.fb_messages,
  master_store_private.fb_comment_rules,
  master_store_private.fb_comments,
  master_store_private.fb_posts,
  master_store_private.fb_ad_entities,
  master_store_private.fb_ad_rules,
  master_store_private.fb_ad_rule_logs,
  master_store_private.fb_daily_stats
to service_role;

-- Seed default Egyptian Comment Rules (idempotent)
do $$
begin
  if not exists (select 1 from master_store_private.fb_comment_rules limit 1) then
    insert into master_store_private.fb_comment_rules(
      name, enabled, priority, match_type, keywords,
      action_public_reply, action_private_dm, action_like, action_hide,
      reply_mode, public_template, private_dm_template
    ) values
    (
      'حماية ضد السبام والمنافسين وخطف العملاء',
      true, 10, 'spam',
      array['عندي ارخص', 'تواصل معايا', 'كلمني خاص', 'اربح من البيت', 'تداول مضمون', 'نصاب', 'نصابين'],
      false, false, false, true,
      'template', '', ''
    ),
    (
      'استفسار السعر والتفاصيل (بكام / تفاصيل / مهتم / عايز)',
      true, 20, 'keywords',
      array['بكام', 'بكم', 'السعر', 'سعر', 'تفاصيل', 'التفاصيل', 'مهتم', 'عايز', 'عاوز', 'محتاج', 'متاح', 'ازاي اشترك', 'how much', 'price', 'details'],
      true, true, true, false,
      'ai', '', ''
    ),
    (
      'شكوى أو مشكلة دفع أو تفعيل (تحويل للدعم)',
      true, 30, 'complaint',
      array['مشكلة', 'مشكله', 'محولت', 'دفعت', 'الدفع', 'تفعيل', 'مش شغال', 'واقف', 'اتوقف', 'استرداد', 'شكوى', 'ردوا'],
      true, true, false, false,
      'template',
      'نأسف لأي تأخير يا فندم 🙏 بعتنالك رسالة على الخاص دلوقتي وفريق الدعم هيتابع معاك فورًا لحل الموضوع.',
      'أهلًا بك في MASTER STORE 🙏 تم تحويل رسالتك لفريق الدعم البشري فورًا. ابعتلنا رقم الطلب أو تفاصيل المشكلة هنا وهنتابع معاك حالًا، أو على واتساب الدعم المباشر: https://wa.me/201500950624'
    ),
    (
      'الرد الذكي الشامل على باقي الكومنتات',
      true, 90, 'all',
      '{}',
      true, true, true, false,
      'ai', '', ''
    );
  end if;
end $$;

-- Seed default Automated Ads Optimization Rules (idempotent)
do $$
begin
  if not exists (select 1 from master_store_private.fb_ad_rules limit 1) then
    insert into master_store_private.fb_ad_rules(
      name, enabled, target_type, metric, operator, threshold,
      min_spend_egp, min_impressions, action, action_value, max_daily_budget_egp, cooldown_hours
    ) values
    (
      'إيقاف تلقائي: صرف 120 ج بدون أي رسالة أو نتيجة',
      true, 'adset', 'spend_no_results', 'gte', 120,
      120, 600, 'pause', 0, 1000, 24
    ),
    (
      'إيقاف تلقائي: تكلفة الرسالة تجاوزت 35 ج',
      true, 'adset', 'cost_per_result_7d', 'gt', 35,
      100, 800, 'pause', 0, 1000, 24
    ),
    (
      'تكبير الميزانية +20% للإعلان الرابح (سعر الرسالة <= 12 ج)',
      true, 'adset', 'cost_per_result_7d', 'lte', 12,
      80, 1000, 'scale_up_pct', 20, 1000, 24
    ),
    (
      'تنبيه إرهاق الإعلان: نسبة النقر CTR أقل من 0.7%',
      true, 'ad', 'ctr_7d', 'lt', 0.7,
      60, 1500, 'alert_only', 0, 1000, 24
    );
  end if;
end $$;

-- Daily stats bumper helper
create or replace function master_store_private.fb_bump_stat(
  p_comments_received bigint default 0,
  p_comments_replied bigint default 0,
  p_comments_hidden bigint default 0,
  p_private_dms_sent bigint default 0,
  p_messages_inbound bigint default 0,
  p_messages_ai bigint default 0,
  p_messages_human bigint default 0,
  p_checkout_links bigint default 0,
  p_handoffs bigint default 0,
  p_posts_published bigint default 0,
  p_ad_rules_executed bigint default 0,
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
begin
  insert into master_store_private.fb_daily_stats(day) values (v_day) on conflict (day) do nothing;
  select product_hits into v_hits from master_store_private.fb_daily_stats where day = v_day for update;

  if v_pid is not null then
    v_hits := jsonb_set(
      coalesce(v_hits, '{}'::jsonb),
      array[v_pid],
      to_jsonb(coalesce((v_hits->>v_pid)::bigint, 0) + 1),
      true
    );
  end if;

  update master_store_private.fb_daily_stats
  set
    comments_received = comments_received + greatest(0, coalesce(p_comments_received, 0)),
    comments_replied = comments_replied + greatest(0, coalesce(p_comments_replied, 0)),
    comments_hidden = comments_hidden + greatest(0, coalesce(p_comments_hidden, 0)),
    private_dms_sent = private_dms_sent + greatest(0, coalesce(p_private_dms_sent, 0)),
    messages_inbound = messages_inbound + greatest(0, coalesce(p_messages_inbound, 0)),
    messages_ai = messages_ai + greatest(0, coalesce(p_messages_ai, 0)),
    messages_human = messages_human + greatest(0, coalesce(p_messages_human, 0)),
    checkout_links_sent = checkout_links_sent + greatest(0, coalesce(p_checkout_links, 0)),
    handoffs = handoffs + greatest(0, coalesce(p_handoffs, 0)),
    posts_published = posts_published + greatest(0, coalesce(p_posts_published, 0)),
    ad_rules_executed = ad_rules_executed + greatest(0, coalesce(p_ad_rules_executed, 0)),
    product_hits = coalesce(v_hits, product_hits)
  where day = v_day;
end;
$$;
revoke all on function master_store_private.fb_bump_stat(bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint, text) from public, anon, authenticated;

-- Internal helper: upsert synced ad entities + refresh today's ad spend summary
create or replace function master_store_private.fb_upsert_ad_entities(p_entities jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_count integer := 0;
  v_day date := (now() at time zone 'Africa/Cairo')::date;
  v_spend_today numeric(12,2) := 0;
  v_ad_msgs bigint := 0;
  v_ad_clicks bigint := 0;
begin
  if jsonb_typeof(coalesce(p_entities, '[]'::jsonb)) <> 'array' then
    return jsonb_build_object('ok', true, 'synced', 0);
  end if;

  for v_item in select * from jsonb_array_elements(p_entities)
  loop
    if coalesce(trim(v_item->>'entity_id'), '') = '' or coalesce(trim(v_item->>'entity_type'), '') not in ('campaign', 'adset', 'ad') then
      continue;
    end if;

    insert into master_store_private.fb_ad_entities(
      entity_id, entity_type, parent_id, ad_account_id, name, status, effective_status, objective,
      daily_budget_minor, lifetime_budget_minor, spend_today, spend_7d,
      impressions_7d, reach_7d, clicks_7d, ctr_7d, cpc_7d, cpm_7d,
      messages_7d, leads_7d, purchases_7d, cost_per_result_7d, frequency_7d,
      raw_data, synced_at
    ) values (
      left(trim(v_item->>'entity_id'), 100),
      trim(v_item->>'entity_type'),
      left(coalesce(v_item->>'parent_id', ''), 100),
      left(coalesce(v_item->>'ad_account_id', ''), 80),
      left(coalesce(nullif(trim(v_item->>'name'), ''), trim(v_item->>'entity_id')), 250),
      left(coalesce(nullif(trim(v_item->>'status'), ''), 'PAUSED'), 40),
      left(coalesce(v_item->>'effective_status', ''), 60),
      left(coalesce(v_item->>'objective', ''), 80),
      greatest(0, coalesce((v_item->>'daily_budget_minor')::bigint, 0)),
      greatest(0, coalesce((v_item->>'lifetime_budget_minor')::bigint, 0)),
      greatest(0, coalesce((v_item->>'spend_today')::numeric, 0)),
      greatest(0, coalesce((v_item->>'spend_7d')::numeric, 0)),
      greatest(0, coalesce((v_item->>'impressions_7d')::bigint, 0)),
      greatest(0, coalesce((v_item->>'reach_7d')::bigint, 0)),
      greatest(0, coalesce((v_item->>'clicks_7d')::bigint, 0)),
      greatest(0, coalesce((v_item->>'ctr_7d')::numeric, 0)),
      greatest(0, coalesce((v_item->>'cpc_7d')::numeric, 0)),
      greatest(0, coalesce((v_item->>'cpm_7d')::numeric, 0)),
      greatest(0, coalesce((v_item->>'messages_7d')::bigint, 0)),
      greatest(0, coalesce((v_item->>'leads_7d')::bigint, 0)),
      greatest(0, coalesce((v_item->>'purchases_7d')::bigint, 0)),
      greatest(0, coalesce((v_item->>'cost_per_result_7d')::numeric, 0)),
      greatest(0, coalesce((v_item->>'frequency_7d')::numeric, 0)),
      coalesce(v_item->'raw_data', '{}'::jsonb),
      now()
    )
    on conflict (entity_id) do update set
      parent_id = excluded.parent_id,
      ad_account_id = case when excluded.ad_account_id <> '' then excluded.ad_account_id else fb_ad_entities.ad_account_id end,
      name = excluded.name,
      status = excluded.status,
      effective_status = excluded.effective_status,
      objective = case when excluded.objective <> '' then excluded.objective else fb_ad_entities.objective end,
      daily_budget_minor = excluded.daily_budget_minor,
      lifetime_budget_minor = excluded.lifetime_budget_minor,
      spend_today = excluded.spend_today,
      spend_7d = excluded.spend_7d,
      impressions_7d = excluded.impressions_7d,
      reach_7d = excluded.reach_7d,
      clicks_7d = excluded.clicks_7d,
      ctr_7d = excluded.ctr_7d,
      cpc_7d = excluded.cpc_7d,
      cpm_7d = excluded.cpm_7d,
      messages_7d = excluded.messages_7d,
      leads_7d = excluded.leads_7d,
      purchases_7d = excluded.purchases_7d,
      cost_per_result_7d = excluded.cost_per_result_7d,
      frequency_7d = excluded.frequency_7d,
      raw_data = excluded.raw_data,
      synced_at = now();
    v_count := v_count + 1;
  end loop;

  select
    coalesce(sum(spend_today), 0),
    coalesce(sum(messages_7d), 0),
    coalesce(sum(clicks_7d), 0)
  into v_spend_today, v_ad_msgs, v_ad_clicks
  from master_store_private.fb_ad_entities
  where entity_type = 'campaign';

  insert into master_store_private.fb_daily_stats(day, ad_spend_egp, ad_messages, ad_clicks)
  values (v_day, v_spend_today, v_ad_msgs, v_ad_clicks)
  on conflict (day) do update set
    ad_spend_egp = excluded.ad_spend_egp,
    ad_messages = excluded.ad_messages,
    ad_clicks = excluded.ad_clicks;

  update master_store_private.fb_settings set last_sync_at = now(), updated_at = now() where id = 1;

  return jsonb_build_object('ok', true, 'synced', v_count, 'spend_today', v_spend_today);
end;
$$;
revoke all on function master_store_private.fb_upsert_ad_entities(jsonb) from public, anon, authenticated;

-- Admin RPC (only verified master_store_admins)
create or replace function master_store_private.fb_admin(op text, args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid := auth.uid();
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_days integer;
  v_cutoff date;
  v_search text;
  v_filter text;
  v_comment_filter text;
  v_ad_type text;
  v_settings master_store_private.fb_settings;
  v_rule master_store_private.fb_comment_rules;
  v_ad_rule master_store_private.fb_ad_rules;
  v_post master_store_private.fb_posts;
  v_thread master_store_private.fb_threads;
  v_contact master_store_private.fb_contacts;
  v_psid text;
  v_item jsonb;
  v_count integer := 0;
  v_rule_id uuid;
  v_post_id uuid;
  v_body text;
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
    v_comment_filter := coalesce(args->>'comment_filter', 'all');
    v_ad_type := coalesce(args->>'ad_type', 'all');

    select * into v_settings from master_store_private.fb_settings where id = 1;

    return jsonb_build_object(
      'settings', to_jsonb(v_settings),
      'today', coalesce(
        (select to_jsonb(d) from master_store_private.fb_daily_stats d where d.day = v_today),
        jsonb_build_object(
          'day', v_today, 'comments_received', 0, 'comments_replied', 0, 'comments_hidden', 0,
          'private_dms_sent', 0, 'messages_inbound', 0, 'messages_ai', 0, 'messages_human', 0,
          'checkout_links_sent', 0, 'handoffs', 0, 'posts_published', 0, 'ad_rules_executed', 0,
          'ad_spend_egp', 0, 'ad_messages', 0, 'ad_clicks', 0
        )
      ),
      'summary', jsonb_build_object(
        'days', v_days,
        'comments_received', coalesce((select sum(comments_received) from master_store_private.fb_daily_stats where day >= v_cutoff), 0),
        'comments_replied', coalesce((select sum(comments_replied) from master_store_private.fb_daily_stats where day >= v_cutoff), 0),
        'comments_hidden', coalesce((select sum(comments_hidden) from master_store_private.fb_daily_stats where day >= v_cutoff), 0),
        'private_dms_sent', coalesce((select sum(private_dms_sent) from master_store_private.fb_daily_stats where day >= v_cutoff), 0),
        'messages_inbound', coalesce((select sum(messages_inbound) from master_store_private.fb_daily_stats where day >= v_cutoff), 0),
        'messages_ai', coalesce((select sum(messages_ai) from master_store_private.fb_daily_stats where day >= v_cutoff), 0),
        'messages_human', coalesce((select sum(messages_human) from master_store_private.fb_daily_stats where day >= v_cutoff), 0),
        'checkout_links_sent', coalesce((select sum(checkout_links_sent) from master_store_private.fb_daily_stats where day >= v_cutoff), 0),
        'handoffs', coalesce((select sum(handoffs) from master_store_private.fb_daily_stats where day >= v_cutoff), 0),
        'posts_published', coalesce((select sum(posts_published) from master_store_private.fb_daily_stats where day >= v_cutoff), 0),
        'ad_rules_executed', coalesce((select sum(ad_rules_executed) from master_store_private.fb_daily_stats where day >= v_cutoff), 0),
        'total_contacts', (select count(*) from master_store_private.fb_contacts),
        'ad_attributed_contacts', (select count(*) from master_store_private.fb_contacts where source_ad_id <> ''),
        'handoff_threads', (select count(*) from master_store_private.fb_threads where status = 'handoff'),
        'pending_comments', (select count(*) from master_store_private.fb_comments where status = 'pending'),
        'scheduled_posts', (select count(*) from master_store_private.fb_posts where status = 'scheduled'),
        'active_campaigns', (select count(*) from master_store_private.fb_ad_entities where entity_type = 'campaign' and status = 'ACTIVE'),
        'active_adsets', (select count(*) from master_store_private.fb_ad_entities where entity_type = 'adset' and status = 'ACTIVE'),
        'spend_today_egp', coalesce((select sum(spend_today) from master_store_private.fb_ad_entities where entity_type = 'campaign'), 0),
        'spend_7d_egp', coalesce((select sum(spend_7d) from master_store_private.fb_ad_entities where entity_type = 'campaign'), 0),
        'ad_messages_7d', coalesce((select sum(messages_7d) from master_store_private.fb_ad_entities where entity_type = 'campaign'), 0),
        'ad_clicks_7d', coalesce((select sum(clicks_7d) from master_store_private.fb_ad_entities where entity_type = 'campaign'), 0)
      ),
      'series', coalesce((
        select jsonb_agg(jsonb_build_object(
          'day', d.day,
          'comments', d.comments_received,
          'replied', d.comments_replied,
          'private_dms', d.private_dms_sent,
          'inbound', d.messages_inbound,
          'ai', d.messages_ai,
          'posts', d.posts_published,
          'spend', d.ad_spend_egp
        ) order by d.day)
        from master_store_private.fb_daily_stats d
        where d.day >= v_cutoff
      ), '[]'::jsonb),
      'top_products', coalesce((
        select jsonb_agg(t) from (
          select kv.key as product_id, sum((kv.value)::bigint) as hits
          from master_store_private.fb_daily_stats d,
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
            th.id, th.psid, th.platform, th.status, th.source_ad_id, th.source_ad_name,
            th.lead_product_id, th.lead_stage, th.last_message_at, th.last_preview, th.unread_count,
            c.display_name, c.ai_paused, c.opt_out, c.inbound_count, c.outbound_count, c.comment_count, c.last_intent
          from master_store_private.fb_threads th
          join master_store_private.fb_contacts c on c.psid = th.psid
          where (v_search = '' or strpos(lower(th.psid || ' ' || c.display_name || ' ' || th.last_preview || ' ' || th.lead_product_id || ' ' || th.source_ad_name), v_search) > 0)
            and (
              v_filter = 'all'
              or (v_filter = 'handoff' and (th.status = 'handoff' or c.ai_paused))
              or (v_filter = 'ad' and th.source_ad_id <> '')
              or (v_filter = 'checkout' and th.lead_stage in ('quoted', 'checkout_link', 'ordered'))
            )
          order by th.last_message_at desc
          limit 80
        ) t
      ), '[]'::jsonb),
      'comments', coalesce((
        select jsonb_agg(to_jsonb(cm) order by cm.created_at desc) from (
          select * from master_store_private.fb_comments
          where (
            v_comment_filter = 'all'
            or (v_comment_filter = 'pending' and status = 'pending')
            or (v_comment_filter = 'replied' and status = 'replied')
            or (v_comment_filter = 'hidden' and (is_hidden or status = 'hidden'))
            or (v_comment_filter = 'handoff' and status = 'handoff')
          )
          order by created_at desc
          limit 100
        ) cm
      ), '[]'::jsonb),
      'comment_rules', coalesce((
        select jsonb_agg(to_jsonb(r) order by r.priority asc, r.created_at asc)
        from master_store_private.fb_comment_rules r
      ), '[]'::jsonb),
      'posts', coalesce((
        select jsonb_agg(to_jsonb(p) order by coalesce(p.published_at, p.scheduled_for, p.created_at) desc) from (
          select * from master_store_private.fb_posts
          where status <> 'deleted'
          order by coalesce(published_at, scheduled_for, created_at) desc
          limit 60
        ) p
      ), '[]'::jsonb),
      'ad_entities', coalesce((
        select jsonb_agg(to_jsonb(ae) order by case ae.entity_type when 'campaign' then 1 when 'adset' then 2 else 3 end, ae.spend_7d desc, ae.name asc) from (
          select * from master_store_private.fb_ad_entities
          where v_ad_type = 'all' or entity_type = v_ad_type
          limit 200
        ) ae
      ), '[]'::jsonb),
      'ad_rules', coalesce((
        select jsonb_agg(to_jsonb(ar) order by ar.created_at asc)
        from master_store_private.fb_ad_rules ar
      ), '[]'::jsonb),
      'ad_rule_logs', coalesce((
        select jsonb_agg(to_jsonb(al) order by al.created_at desc) from (
          select * from master_store_private.fb_ad_rule_logs
          order by created_at desc
          limit 60
        ) al
      ), '[]'::jsonb)
    );
  end if;

  if op = 'update_settings' then
    update master_store_private.fb_settings
    set
      bot_enabled = coalesce((args->>'bot_enabled')::boolean, bot_enabled),
      comment_auto_reply_enabled = coalesce((args->>'comment_auto_reply_enabled')::boolean, comment_auto_reply_enabled),
      comment_private_dm_enabled = coalesce((args->>'comment_private_dm_enabled')::boolean, comment_private_dm_enabled),
      comment_auto_like_enabled = coalesce((args->>'comment_auto_like_enabled')::boolean, comment_auto_like_enabled),
      comment_auto_hide_spam = coalesce((args->>'comment_auto_hide_spam')::boolean, comment_auto_hide_spam),
      messenger_auto_reply_enabled = coalesce((args->>'messenger_auto_reply_enabled')::boolean, messenger_auto_reply_enabled),
      autopost_enabled = coalesce((args->>'autopost_enabled')::boolean, autopost_enabled),
      autopost_daily_cap = least(10, greatest(1, coalesce((args->>'autopost_daily_cap')::integer, autopost_daily_cap))),
      autopost_interval_hours = least(168, greatest(1, coalesce((args->>'autopost_interval_hours')::integer, autopost_interval_hours))),
      autopost_tone = case when args->>'autopost_tone' in ('egyptian_sales', 'educational', 'offer_flash', 'comparison') then args->>'autopost_tone' else autopost_tone end,
      autopost_include_price = coalesce((args->>'autopost_include_price')::boolean, autopost_include_price),
      autopost_include_link = coalesce((args->>'autopost_include_link')::boolean, autopost_include_link),
      autopost_auto_boost = coalesce((args->>'autopost_auto_boost')::boolean, autopost_auto_boost),
      ads_autopilot_mode = case when args->>'ads_autopilot_mode' in ('off', 'dry_run', 'live') then args->>'ads_autopilot_mode' else ads_autopilot_mode end,
      ads_daily_spend_cap_egp = least(1000000, greatest(0, coalesce((args->>'ads_daily_spend_cap_egp')::numeric, ads_daily_spend_cap_egp))),
      ads_max_budget_increase_pct = least(50, greatest(5, coalesce((args->>'ads_max_budget_increase_pct')::integer, ads_max_budget_increase_pct))),
      ads_currency = left(coalesce(nullif(trim(args->>'ads_currency'), ''), ads_currency), 8),
      page_id = case when args ? 'page_id' then left(trim(coalesce(args->>'page_id', '')), 80) else page_id end,
      page_name = case when args ? 'page_name' then left(trim(coalesce(args->>'page_name', '')), 140) else page_name end,
      ad_account_id = case when args ? 'ad_account_id' then left(trim(coalesce(args->>'ad_account_id', '')), 80) else ad_account_id end,
      pixel_id = case when args ? 'pixel_id' then left(trim(coalesce(args->>'pixel_id', '')), 80) else pixel_id end,
      ig_account_id = case when args ? 'ig_account_id' then left(trim(coalesce(args->>'ig_account_id', '')), 80) else ig_account_id end,
      ai_provider = case when args->>'ai_provider' in ('hybrid', 'gemini', 'groq', 'openrouter', 'openai_compatible', 'darkapi', 'catalog_only') then args->>'ai_provider' else ai_provider end,
      ai_model = case when args ? 'ai_model' then left(trim(coalesce(args->>'ai_model', '')), 120) else ai_model end,
      system_persona = case when args ? 'system_persona' then left(trim(coalesce(args->>'system_persona', '')), 2000) else system_persona end,
      comment_public_fallback = case when args ? 'comment_public_fallback' then left(trim(coalesce(args->>'comment_public_fallback', '')), 500) else comment_public_fallback end,
      blocked_keywords = case when jsonb_typeof(args->'blocked_keywords') = 'array' then array(select left(trim(x), 80) from jsonb_array_elements_text(args->'blocked_keywords') x where trim(x) <> '') else blocked_keywords end,
      quiet_hours_start = least(23, greatest(0, coalesce((args->>'quiet_hours_start')::integer, quiet_hours_start))),
      quiet_hours_end = least(23, greatest(0, coalesce((args->>'quiet_hours_end')::integer, quiet_hours_end))),
      max_replies_per_hour = least(500, greatest(5, coalesce((args->>'max_replies_per_hour')::integer, max_replies_per_hour))),
      notify_owner_whatsapp = coalesce((args->>'notify_owner_whatsapp')::boolean, notify_owner_whatsapp),
      updated_at = now()
    where id = 1
    returning * into v_settings;

    insert into public.master_store_admin_audit(admin_id, action, target, after_data)
    values (u, 'fb_settings_update', 'fb_settings', jsonb_build_object(
      'bot_enabled', v_settings.bot_enabled,
      'autopost_enabled', v_settings.autopost_enabled,
      'ads_autopilot_mode', v_settings.ads_autopilot_mode,
      'ads_daily_spend_cap_egp', v_settings.ads_daily_spend_cap_egp
    ));
    return to_jsonb(v_settings);
  end if;

  if op = 'thread_messages' then
    v_psid := trim(coalesce(args->>'psid', ''));
    if v_psid = '' then raise exception 'PSID_REQUIRED'; end if;
    select * into v_contact from master_store_private.fb_contacts where psid = v_psid;
    select * into v_thread from master_store_private.fb_threads where psid = v_psid;
    if v_thread.id is not null then
      update master_store_private.fb_threads set unread_count = 0 where id = v_thread.id;
    end if;
    return jsonb_build_object(
      'contact', coalesce(to_jsonb(v_contact), '{}'::jsonb),
      'thread', coalesce(to_jsonb(v_thread), '{}'::jsonb),
      'messages', coalesce((
        select jsonb_agg(to_jsonb(m) order by m.created_at asc) from (
          select * from master_store_private.fb_messages
          where psid = v_psid
          order by created_at desc
          limit 60
        ) m
      ), '[]'::jsonb)
    );
  end if;

  if op = 'update_contact' then
    v_psid := trim(coalesce(args->>'psid', ''));
    if v_psid = '' then raise exception 'PSID_REQUIRED'; end if;
    update master_store_private.fb_contacts
    set
      ai_paused = coalesce((args->>'ai_paused')::boolean, ai_paused),
      opt_out = coalesce((args->>'opt_out')::boolean, opt_out),
      notes = case when args ? 'notes' then left(coalesce(args->>'notes', ''), 2000) else notes end,
      lead_product_id = case when args ? 'lead_product_id' then left(trim(coalesce(args->>'lead_product_id', '')), 100) else lead_product_id end,
      updated_at = now()
    where psid = v_psid
    returning * into v_contact;

    update master_store_private.fb_threads
    set
      status = case when args->>'status' in ('open', 'handoff', 'closed') then args->>'status' else status end,
      lead_stage = case when args->>'lead_stage' in ('inquiry', 'quoted', 'checkout_link', 'ordered', 'support', 'opt_out') then args->>'lead_stage' else lead_stage end
    where psid = v_psid;

    return jsonb_build_object('ok', true, 'contact', coalesce(to_jsonb(v_contact), '{}'::jsonb));
  end if;

  if op = 'record_human_reply' then
    v_psid := trim(coalesce(args->>'psid', ''));
    v_body := trim(coalesce(args->>'body', ''));
    if v_psid = '' or v_body = '' then raise exception 'INVALID_INPUT'; end if;

    insert into master_store_private.fb_contacts(psid, display_name, outbound_count, last_outbound_at)
    values (v_psid, left(coalesce(args->>'display_name', ''), 140), 1, now())
    on conflict (psid) do update set
      outbound_count = fb_contacts.outbound_count + 1,
      last_outbound_at = now(),
      ai_paused = coalesce((args->>'pause_ai')::boolean, fb_contacts.ai_paused),
      updated_at = now();

    insert into master_store_private.fb_threads(psid, last_message_at, last_preview, status)
    values (v_psid, now(), left(v_body, 280), 'open')
    on conflict (psid) do update set
      last_message_at = now(),
      last_preview = left(v_body, 280),
      unread_count = 0
    returning * into v_thread;

    insert into master_store_private.fb_messages(
      thread_id, psid, direction, source, reply_mode, provider, external_id, body, delivery_status
    ) values (
      v_thread.id, v_psid, 'outbound', 'human', 'human', 'admin',
      nullif(trim(coalesce(args->>'external_id', '')), ''),
      left(v_body, 4000),
      case when args->>'delivery_status' in ('queued', 'sent', 'delivered', 'read', 'failed') then args->>'delivery_status' else 'sent' end
    );

    perform master_store_private.fb_bump_stat(p_messages_human => 1);
    return jsonb_build_object('ok', true);
  end if;

  if op = 'upsert_comment_rule' then
    v_rule_id := nullif(trim(coalesce(args->>'id', '')), '')::uuid;
    if v_rule_id is not null then
      update master_store_private.fb_comment_rules
      set
        name = left(trim(coalesce(nullif(args->>'name', ''), name)), 140),
        enabled = coalesce((args->>'enabled')::boolean, enabled),
        priority = least(999, greatest(1, coalesce((args->>'priority')::integer, priority))),
        post_id = case when args ? 'post_id' then left(trim(coalesce(args->>'post_id', '')), 120) else post_id end,
        match_type = case when args->>'match_type' in ('keywords', 'all', 'spam', 'complaint') then args->>'match_type' else match_type end,
        keywords = case when jsonb_typeof(args->'keywords') = 'array' then array(select left(trim(x), 80) from jsonb_array_elements_text(args->'keywords') x where trim(x) <> '') else keywords end,
        action_public_reply = coalesce((args->>'action_public_reply')::boolean, action_public_reply),
        action_private_dm = coalesce((args->>'action_private_dm')::boolean, action_private_dm),
        action_like = coalesce((args->>'action_like')::boolean, action_like),
        action_hide = coalesce((args->>'action_hide')::boolean, action_hide),
        reply_mode = case when args->>'reply_mode' in ('ai', 'template') then args->>'reply_mode' else reply_mode end,
        public_template = case when args ? 'public_template' then left(coalesce(args->>'public_template', ''), 1000) else public_template end,
        private_dm_template = case when args ? 'private_dm_template' then left(coalesce(args->>'private_dm_template', ''), 2000) else private_dm_template end,
        product_id = case when args ? 'product_id' then left(trim(coalesce(args->>'product_id', '')), 100) else product_id end,
        updated_at = now()
      where id = v_rule_id
      returning * into v_rule;
    else
      insert into master_store_private.fb_comment_rules(
        name, enabled, priority, post_id, match_type, keywords,
        action_public_reply, action_private_dm, action_like, action_hide,
        reply_mode, public_template, private_dm_template, product_id
      ) values (
        left(trim(coalesce(args->>'name', 'قاعدة جديدة')), 140),
        coalesce((args->>'enabled')::boolean, true),
        least(999, greatest(1, coalesce((args->>'priority')::integer, 50))),
        left(trim(coalesce(args->>'post_id', '')), 120),
        case when args->>'match_type' in ('keywords', 'all', 'spam', 'complaint') then args->>'match_type' else 'keywords' end,
        case when jsonb_typeof(args->'keywords') = 'array' then array(select left(trim(x), 80) from jsonb_array_elements_text(args->'keywords') x where trim(x) <> '') else '{}' end,
        coalesce((args->>'action_public_reply')::boolean, true),
        coalesce((args->>'action_private_dm')::boolean, true),
        coalesce((args->>'action_like')::boolean, true),
        coalesce((args->>'action_hide')::boolean, false),
        case when args->>'reply_mode' in ('ai', 'template') then args->>'reply_mode' else 'ai' end,
        left(coalesce(args->>'public_template', ''), 1000),
        left(coalesce(args->>'private_dm_template', ''), 2000),
        left(trim(coalesce(args->>'product_id', '')), 100)
      ) returning * into v_rule;
    end if;
    return to_jsonb(v_rule);
  end if;

  if op = 'delete_comment_rule' then
    delete from master_store_private.fb_comment_rules where id = (args->>'id')::uuid;
    return jsonb_build_object('ok', true);
  end if;

  if op = 'update_comment_manual' then
    update master_store_private.fb_comments
    set
      public_reply_text = case when args ? 'public_reply_text' then left(coalesce(args->>'public_reply_text', ''), 2000) else public_reply_text end,
      public_reply_id = case when args ? 'public_reply_id' then left(coalesce(args->>'public_reply_id', ''), 160) else public_reply_id end,
      private_dm_text = case when args ? 'private_dm_text' then left(coalesce(args->>'private_dm_text', ''), 4000) else private_dm_text end,
      private_dm_status = case when args->>'private_dm_status' in ('none', 'sent', 'failed', 'skipped') then args->>'private_dm_status' else private_dm_status end,
      is_hidden = coalesce((args->>'is_hidden')::boolean, is_hidden),
      is_liked = coalesce((args->>'is_liked')::boolean, is_liked),
      status = case when args->>'status' in ('pending', 'replied', 'hidden', 'ignored', 'handoff', 'failed') then args->>'status' else status end,
      replied_at = case when args->>'status' = 'replied' then now() else replied_at end
    where comment_id = trim(coalesce(args->>'comment_id', ''));
    return jsonb_build_object('ok', true);
  end if;

  if op = 'upsert_post' then
    v_post_id := nullif(trim(coalesce(args->>'id', '')), '')::uuid;
    if v_post_id is not null then
      update master_store_private.fb_posts
      set
        fb_post_id = coalesce(nullif(trim(args->>'fb_post_id'), ''), fb_post_id),
        product_id = case when args ? 'product_id' then left(trim(coalesce(args->>'product_id', '')), 100) else product_id end,
        title = case when args ? 'title' then left(trim(coalesce(args->>'title', '')), 200) else title end,
        message = case when args ? 'message' then left(trim(coalesce(args->>'message', '')), 8000) else message end,
        link_url = case when args ? 'link_url' then left(trim(coalesce(args->>'link_url', '')), 600) else link_url end,
        image_url = case when args ? 'image_url' then left(trim(coalesce(args->>'image_url', '')), 600) else image_url end,
        cta_type = case when args ? 'cta_type' then left(trim(coalesce(args->>'cta_type', '')), 60) else cta_type end,
        status = case when args->>'status' in ('draft', 'scheduled', 'publishing', 'published', 'failed', 'deleted') then args->>'status' else status end,
        scheduled_for = case when args ? 'scheduled_for' then nullif(trim(coalesce(args->>'scheduled_for', '')), '')::timestamptz else scheduled_for end,
        published_at = case when args ? 'published_at' then nullif(trim(coalesce(args->>'published_at', '')), '')::timestamptz else published_at end,
        auto_reply_enabled = coalesce((args->>'auto_reply_enabled')::boolean, auto_reply_enabled),
        error_message = case when args ? 'error_message' then left(coalesce(args->>'error_message', ''), 500) else error_message end,
        updated_at = now()
      where id = v_post_id
      returning * into v_post;
    else
      insert into master_store_private.fb_posts(
        fb_post_id, source, product_id, title, message, link_url, image_url, cta_type,
        status, scheduled_for, published_at, auto_reply_enabled, error_message, metadata, created_by
      ) values (
        nullif(trim(coalesce(args->>'fb_post_id', '')), ''),
        case when args->>'source' in ('manual', 'scheduled', 'autopilot', 'synced') then args->>'source' else 'manual' end,
        left(trim(coalesce(args->>'product_id', '')), 100),
        left(trim(coalesce(args->>'title', '')), 200),
        left(trim(coalesce(args->>'message', '')), 8000),
        left(trim(coalesce(args->>'link_url', '')), 600),
        left(trim(coalesce(args->>'image_url', '')), 600),
        left(trim(coalesce(args->>'cta_type', '')), 60),
        case when args->>'status' in ('draft', 'scheduled', 'publishing', 'published', 'failed', 'deleted') then args->>'status' else 'draft' end,
        nullif(trim(coalesce(args->>'scheduled_for', '')), '')::timestamptz,
        nullif(trim(coalesce(args->>'published_at', '')), '')::timestamptz,
        coalesce((args->>'auto_reply_enabled')::boolean, true),
        left(coalesce(args->>'error_message', ''), 500),
        coalesce(args->'metadata', '{}'::jsonb),
        u
      ) returning * into v_post;
    end if;
    if v_post.status = 'published' and coalesce((args->>'bump_stat')::boolean, false) then
      perform master_store_private.fb_bump_stat(p_posts_published => 1, p_product_id => v_post.product_id);
    end if;
    return to_jsonb(v_post);
  end if;

  if op = 'delete_post' then
    update master_store_private.fb_posts set status = 'deleted', updated_at = now() where id = (args->>'id')::uuid;
    return jsonb_build_object('ok', true);
  end if;

  if op = 'upsert_ad_rule' then
    v_rule_id := nullif(trim(coalesce(args->>'id', '')), '')::uuid;
    if v_rule_id is not null then
      update master_store_private.fb_ad_rules
      set
        name = left(trim(coalesce(nullif(args->>'name', ''), name)), 160),
        enabled = coalesce((args->>'enabled')::boolean, enabled),
        target_type = case when args->>'target_type' in ('campaign', 'adset', 'ad') then args->>'target_type' else target_type end,
        metric = case when args->>'metric' in ('spend_today', 'spend_7d', 'cost_per_result_7d', 'ctr_7d', 'cpc_7d', 'cpm_7d', 'frequency_7d', 'messages_7d', 'spend_no_results') then args->>'metric' else metric end,
        operator = case when args->>'operator' in ('gt', 'gte', 'lt', 'lte') then args->>'operator' else operator end,
        threshold = coalesce((args->>'threshold')::numeric, threshold),
        min_spend_egp = greatest(0, coalesce((args->>'min_spend_egp')::numeric, min_spend_egp)),
        min_impressions = greatest(0, coalesce((args->>'min_impressions')::bigint, min_impressions)),
        action = case when args->>'action' in ('pause', 'scale_up_pct', 'scale_down_pct', 'alert_only') then args->>'action' else action end,
        action_value = least(100, greatest(0, coalesce((args->>'action_value')::numeric, action_value))),
        max_daily_budget_egp = greatest(0, coalesce((args->>'max_daily_budget_egp')::numeric, max_daily_budget_egp)),
        cooldown_hours = least(168, greatest(1, coalesce((args->>'cooldown_hours')::integer, cooldown_hours))),
        updated_at = now()
      where id = v_rule_id
      returning * into v_ad_rule;
    else
      insert into master_store_private.fb_ad_rules(
        name, enabled, target_type, metric, operator, threshold,
        min_spend_egp, min_impressions, action, action_value, max_daily_budget_egp, cooldown_hours
      ) values (
        left(trim(coalesce(args->>'name', 'قاعدة إعلان جديدة')), 160),
        coalesce((args->>'enabled')::boolean, true),
        case when args->>'target_type' in ('campaign', 'adset', 'ad') then args->>'target_type' else 'adset' end,
        case when args->>'metric' in ('spend_today', 'spend_7d', 'cost_per_result_7d', 'ctr_7d', 'cpc_7d', 'cpm_7d', 'frequency_7d', 'messages_7d', 'spend_no_results') then args->>'metric' else 'cost_per_result_7d' end,
        case when args->>'operator' in ('gt', 'gte', 'lt', 'lte') then args->>'operator' else 'gt' end,
        coalesce((args->>'threshold')::numeric, 35),
        greatest(0, coalesce((args->>'min_spend_egp')::numeric, 50)),
        greatest(0, coalesce((args->>'min_impressions')::bigint, 500)),
        case when args->>'action' in ('pause', 'scale_up_pct', 'scale_down_pct', 'alert_only') then args->>'action' else 'pause' end,
        least(100, greatest(0, coalesce((args->>'action_value')::numeric, 0))),
        greatest(0, coalesce((args->>'max_daily_budget_egp')::numeric, 1000)),
        least(168, greatest(1, coalesce((args->>'cooldown_hours')::integer, 24)))
      ) returning * into v_ad_rule;
    end if;
    return to_jsonb(v_ad_rule);
  end if;

  if op = 'delete_ad_rule' then
    delete from master_store_private.fb_ad_rules where id = (args->>'id')::uuid;
    return jsonb_build_object('ok', true);
  end if;

  if op = 'update_ad_entity_local' then
    update master_store_private.fb_ad_entities
    set
      status = case when args ? 'status' then left(trim(args->>'status'), 40) else status end,
      daily_budget_minor = case when args ? 'daily_budget_minor' then greatest(0, (args->>'daily_budget_minor')::bigint) else daily_budget_minor end,
      product_id = case when args ? 'product_id' then left(trim(coalesce(args->>'product_id', '')), 100) else product_id end,
      synced_at = now()
    where entity_id = trim(coalesce(args->>'entity_id', ''));

    insert into public.master_store_admin_audit(admin_id, action, target, after_data)
    values (u, 'fb_ad_entity_update', left(coalesce(args->>'entity_id', ''), 100), args);
    return jsonb_build_object('ok', true);
  end if;

  if op = 'sync_ad_entities' then
    return master_store_private.fb_upsert_ad_entities(args->'entities');
  end if;

  if op = 'sync_posts' then
    if jsonb_typeof(coalesce(args->'posts', '[]'::jsonb)) = 'array' then
      for v_item in select * from jsonb_array_elements(args->'posts')
      loop
        if coalesce(trim(v_item->>'fb_post_id'), '') = '' then continue; end if;
        insert into master_store_private.fb_posts(
          fb_post_id, source, message, link_url, image_url, status, published_at,
          likes_count, comments_count, shares_count, reach_count
        ) values (
          left(trim(v_item->>'fb_post_id'), 160),
          'synced',
          left(coalesce(nullif(trim(v_item->>'message'), ''), '[منشور على الصفحة]'), 8000),
          left(coalesce(v_item->>'link_url', ''), 600),
          left(coalesce(v_item->>'image_url', ''), 600),
          'published',
          coalesce(nullif(v_item->>'published_at', '')::timestamptz, now()),
          greatest(0, coalesce((v_item->>'likes_count')::bigint, 0)),
          greatest(0, coalesce((v_item->>'comments_count')::bigint, 0)),
          greatest(0, coalesce((v_item->>'shares_count')::bigint, 0)),
          greatest(0, coalesce((v_item->>'reach_count')::bigint, 0))
        )
        on conflict (fb_post_id) do update set
          likes_count = excluded.likes_count,
          comments_count = excluded.comments_count,
          shares_count = excluded.shares_count,
          reach_count = greatest(fb_posts.reach_count, excluded.reach_count),
          status = case when fb_posts.status = 'deleted' then 'deleted' else 'published' end,
          updated_at = now();
        v_count := v_count + 1;
      end loop;
    end if;
    return jsonb_build_object('ok', true, 'synced', v_count);
  end if;

  if op = 'log_ad_rule_execution' then
    v_rule_id := nullif(trim(coalesce(args->>'rule_id', '')), '')::uuid;
    insert into master_store_private.fb_ad_rule_logs(
      rule_id, rule_name, entity_id, entity_name, entity_type, action, dry_run, status, before_state, after_state, reason
    ) values (
      v_rule_id,
      left(coalesce(args->>'rule_name', ''), 160),
      left(coalesce(args->>'entity_id', ''), 100),
      left(coalesce(args->>'entity_name', ''), 250),
      left(coalesce(args->>'entity_type', ''), 40),
      left(coalesce(args->>'action', ''), 40),
      coalesce((args->>'dry_run')::boolean, true),
      case when args->>'status' in ('executed', 'simulated', 'skipped', 'failed') then args->>'status' else 'simulated' end,
      coalesce(args->'before_state', '{}'::jsonb),
      coalesce(args->'after_state', '{}'::jsonb),
      left(coalesce(args->>'reason', ''), 600)
    );
    if v_rule_id is not null and coalesce(args->>'status', '') = 'executed' then
      update master_store_private.fb_ad_rules
      set times_triggered = times_triggered + 1, last_triggered_at = now(), updated_at = now()
      where id = v_rule_id;
    end if;
    if coalesce(args->>'status', '') = 'executed' then
      update master_store_private.fb_ad_entities
      set last_rule_action_at = now()
      where entity_id = trim(coalesce(args->>'entity_id', ''));
      perform master_store_private.fb_bump_stat(p_ad_rules_executed => 1);
    end if;
    return jsonb_build_object('ok', true);
  end if;

  raise exception 'INVALID_ACTION';
end;
$$;

-- Worker RPC (Webhooks + Cron Autopilot; called by service_role or verified worker bridge)
create or replace function master_store_private.fb_worker(op text, args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings master_store_private.fb_settings;
  v_psid text;
  v_platform text;
  v_ext_id text;
  v_body text;
  v_ad_id text;
  v_ad_name text;
  v_post_id text;
  v_contact master_store_private.fb_contacts;
  v_thread master_store_private.fb_threads;
  v_ad_entity master_store_private.fb_ad_entities;
  v_post master_store_private.fb_posts;
  v_comment master_store_private.fb_comments;
  v_hourly bigint := 0;
  v_rule_id uuid;
  v_post_uuid uuid;
  v_item jsonb;
  v_count integer := 0;
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_posts_today bigint := 0;
begin
  select * into v_settings from master_store_private.fb_settings where id = 1;

  if op = 'inbound_message' then
    v_psid := trim(coalesce(args->>'psid', ''));
    v_body := trim(coalesce(args->>'body', ''));
    v_platform := case when args->>'platform' = 'instagram' then 'instagram' else 'facebook' end;
    v_ext_id := nullif(trim(coalesce(args->>'external_id', '')), '');
    v_ad_id := left(trim(coalesce(args->>'ad_id', '')), 80);
    v_ad_name := left(trim(coalesce(args->>'ad_name', '')), 200);
    v_post_id := left(trim(coalesce(args->>'post_id', '')), 120);

    if v_psid = '' or v_body = '' then
      raise exception 'INVALID_INBOUND';
    end if;

    if v_ext_id is not null and exists (
      select 1 from master_store_private.fb_messages
      where source = case when v_platform = 'instagram' then 'instagram_dm' else 'messenger' end
        and external_id = v_ext_id
    ) then
      return jsonb_build_object('duplicate', true);
    end if;

    if v_ad_id <> '' then
      select * into v_ad_entity from master_store_private.fb_ad_entities where entity_id = v_ad_id;
      if v_ad_entity.entity_id is not null and v_ad_name = '' then
        v_ad_name := v_ad_entity.name;
      end if;
    end if;

    insert into master_store_private.fb_contacts(
      psid, platform, display_name, profile_pic, source_ad_id, source_ad_name, source_post_id,
      inbound_count, last_inbound_at
    ) values (
      v_psid, v_platform,
      left(coalesce(args->>'display_name', ''), 140),
      left(coalesce(args->>'profile_pic', ''), 500),
      v_ad_id, v_ad_name, v_post_id, 1, now()
    )
    on conflict (psid) do update set
      display_name = case when excluded.display_name <> '' then excluded.display_name else fb_contacts.display_name end,
      profile_pic = case when excluded.profile_pic <> '' then excluded.profile_pic else fb_contacts.profile_pic end,
      source_ad_id = case when excluded.source_ad_id <> '' then excluded.source_ad_id else fb_contacts.source_ad_id end,
      source_ad_name = case when excluded.source_ad_name <> '' then excluded.source_ad_name else fb_contacts.source_ad_name end,
      source_post_id = case when excluded.source_post_id <> '' then excluded.source_post_id else fb_contacts.source_post_id end,
      inbound_count = fb_contacts.inbound_count + 1,
      last_inbound_at = now(),
      updated_at = now()
    returning * into v_contact;

    insert into master_store_private.fb_threads(
      psid, platform, source_ad_id, source_ad_name, lead_product_id, last_message_at, last_preview, unread_count
    ) values (
      v_psid, v_platform,
      coalesce(nullif(v_ad_id, ''), v_contact.source_ad_id),
      coalesce(nullif(v_ad_name, ''), v_contact.source_ad_name),
      coalesce(nullif(v_ad_entity.product_id, ''), v_contact.lead_product_id),
      now(), left(v_body, 280), 1
    )
    on conflict (psid) do update set
      source_ad_id = case when excluded.source_ad_id <> '' then excluded.source_ad_id else fb_threads.source_ad_id end,
      source_ad_name = case when excluded.source_ad_name <> '' then excluded.source_ad_name else fb_threads.source_ad_name end,
      lead_product_id = case when excluded.lead_product_id <> '' then excluded.lead_product_id else fb_threads.lead_product_id end,
      last_message_at = now(),
      last_preview = left(v_body, 280),
      unread_count = fb_threads.unread_count + 1
    returning * into v_thread;

    insert into master_store_private.fb_messages(
      thread_id, psid, direction, source, external_id, body, metadata, delivery_status
    ) values (
      v_thread.id, v_psid, 'inbound',
      case when v_platform = 'instagram' then 'instagram_dm' else 'messenger' end,
      v_ext_id, left(v_body, 8000), coalesce(args->'metadata', '{}'::jsonb), 'received'
    );

    perform master_store_private.fb_bump_stat(p_messages_inbound => 1);

    select count(*) into v_hourly
    from master_store_private.fb_messages
    where direction = 'outbound' and created_at >= now() - interval '1 hour';

    if v_ad_entity.entity_id is null and v_thread.source_ad_id <> '' then
      select * into v_ad_entity from master_store_private.fb_ad_entities where entity_id = v_thread.source_ad_id;
    end if;

    return jsonb_build_object(
      'duplicate', false,
      'settings', to_jsonb(v_settings),
      'contact', to_jsonb(v_contact),
      'thread', to_jsonb(v_thread),
      'ad_entity', coalesce(to_jsonb(v_ad_entity), 'null'::jsonb),
      'hourly_replies', v_hourly,
      'recent_messages', coalesce((
        select jsonb_agg(jsonb_build_object(
          'role', case when m.direction = 'inbound' then 'user' else 'assistant' end,
          'content', m.body,
          'at', m.created_at,
          'speaker', case when m.reply_mode = 'human' then 'owner_human' else 'ai' end
        ) order by m.created_at asc)
        from (
          select direction, body, created_at, reply_mode
          from master_store_private.fb_messages
          where thread_id = v_thread.id
          order by created_at desc
          limit 20
        ) m
      ), '[]'::jsonb)
    );
  end if;

  if op = 'outbound_message' then
    v_psid := trim(coalesce(args->>'psid', ''));
    v_body := trim(coalesce(args->>'body', ''));
    v_platform := case when args->>'platform' = 'instagram' then 'instagram' else 'facebook' end;
    if v_psid = '' or v_body = '' then raise exception 'INVALID_OUTBOUND'; end if;

    insert into master_store_private.fb_contacts(psid, platform, outbound_count, last_outbound_at)
    values (v_psid, v_platform, 1, now())
    on conflict (psid) do update set
      outbound_count = fb_contacts.outbound_count + 1,
      last_outbound_at = now(),
      opt_out = case when coalesce((args->>'set_opt_out')::boolean, false) then true else fb_contacts.opt_out end,
      ai_paused = case when coalesce((args->>'set_handoff')::boolean, false) then true else fb_contacts.ai_paused end,
      last_intent = case when coalesce(args->>'intent', '') <> '' then left(args->>'intent', 80) else fb_contacts.last_intent end,
      lead_product_id = case when coalesce(args->>'lead_product_id', '') <> '' then left(args->>'lead_product_id', 100) else fb_contacts.lead_product_id end,
      updated_at = now();

    insert into master_store_private.fb_threads(psid, platform, last_message_at, last_preview, status, lead_product_id, lead_stage)
    values (
      v_psid, v_platform, now(), left(v_body, 280),
      case when coalesce((args->>'set_handoff')::boolean, false) then 'handoff' else 'open' end,
      left(coalesce(args->>'lead_product_id', ''), 100),
      case
        when coalesce((args->>'set_opt_out')::boolean, false) then 'opt_out'
        when coalesce((args->>'set_handoff')::boolean, false) then 'support'
        when coalesce((args->>'has_checkout_link')::boolean, false) then 'checkout_link'
        else 'inquiry'
      end
    )
    on conflict (psid) do update set
      last_message_at = now(),
      last_preview = left(v_body, 280),
      status = case when coalesce((args->>'set_handoff')::boolean, false) then 'handoff' else fb_threads.status end,
      lead_product_id = case when coalesce(args->>'lead_product_id', '') <> '' then left(args->>'lead_product_id', 100) else fb_threads.lead_product_id end,
      lead_stage = case
        when coalesce((args->>'set_opt_out')::boolean, false) then 'opt_out'
        when coalesce((args->>'set_handoff')::boolean, false) then 'support'
        when coalesce((args->>'has_checkout_link')::boolean, false) then 'checkout_link'
        else fb_threads.lead_stage
      end
    returning * into v_thread;

    insert into master_store_private.fb_messages(
      thread_id, psid, direction, source, reply_mode, provider, model, external_id, body, metadata, delivery_status, latency_ms
    ) values (
      v_thread.id, v_psid, 'outbound',
      case when args->>'source' in ('messenger', 'private_reply', 'instagram_dm', 'simulator', 'human') then args->>'source' else 'messenger' end,
      case when args->>'reply_mode' in ('ai', 'catalog', 'human', 'rule', 'system') then args->>'reply_mode' else 'ai' end,
      left(coalesce(args->>'provider', ''), 60),
      left(coalesce(args->>'model', ''), 120),
      nullif(trim(coalesce(args->>'external_id', '')), ''),
      left(v_body, 8000),
      coalesce(args->'metadata', '{}'::jsonb),
      case when args->>'delivery_status' in ('queued', 'sent', 'delivered', 'read', 'failed') then args->>'delivery_status' else 'sent' end,
      case when (args->>'latency_ms') is not null then greatest(0, (args->>'latency_ms')::integer) else null end
    );

    perform master_store_private.fb_bump_stat(
      p_messages_ai => case when coalesce(args->>'reply_mode', 'ai') <> 'human' then 1 else 0 end,
      p_messages_human => case when coalesce(args->>'reply_mode', '') = 'human' then 1 else 0 end,
      p_checkout_links => case when coalesce((args->>'has_checkout_link')::boolean, false) then 1 else 0 end,
      p_handoffs => case when coalesce((args->>'set_handoff')::boolean, false) then 1 else 0 end,
      p_product_id => nullif(trim(coalesce(args->>'lead_product_id', '')), '')
    );

    return jsonb_build_object('ok', true);
  end if;

  if op = 'record_comment' then
    v_ext_id := trim(coalesce(args->>'comment_id', ''));
    v_post_id := trim(coalesce(args->>'post_id', ''));
    v_body := trim(coalesce(args->>'message', ''));
    v_platform := case when args->>'platform' = 'instagram' then 'instagram' else 'facebook' end;

    if v_ext_id = '' or v_post_id = '' or v_body = '' then
      raise exception 'INVALID_COMMENT';
    end if;

    insert into master_store_private.fb_comments(
      comment_id, platform, post_id, post_message, ad_id, parent_comment_id, author_id, author_name, message, metadata
    ) values (
      left(v_ext_id, 160),
      v_platform,
      left(v_post_id, 160),
      left(coalesce(args->>'post_message', ''), 1500),
      left(coalesce(args->>'ad_id', ''), 80),
      left(coalesce(args->>'parent_comment_id', ''), 160),
      left(coalesce(args->>'author_id', ''), 120),
      left(coalesce(args->>'author_name', ''), 140),
      left(v_body, 4000),
      coalesce(args->'metadata', '{}'::jsonb)
    )
    on conflict (comment_id) do nothing
    returning * into v_comment;

    if v_comment.id is null then
      return jsonb_build_object('duplicate', true);
    end if;

    perform master_store_private.fb_bump_stat(p_comments_received => 1);

    select * into v_post from master_store_private.fb_posts where fb_post_id = v_post_id;
    select count(*) into v_hourly
    from master_store_private.fb_comments
    where status = 'replied' and replied_at >= now() - interval '1 hour';

    return jsonb_build_object(
      'duplicate', false,
      'comment', to_jsonb(v_comment),
      'settings', to_jsonb(v_settings),
      'post', coalesce(to_jsonb(v_post), 'null'::jsonb),
      'hourly_replies', v_hourly,
      'rules', coalesce((
        select jsonb_agg(to_jsonb(r) order by case when r.post_id = v_post_id then 0 else 1 end, r.priority asc)
        from master_store_private.fb_comment_rules r
        where r.enabled = true and (r.post_id = '' or r.post_id = v_post_id)
      ), '[]'::jsonb)
    );
  end if;

  if op = 'complete_comment' then
    v_ext_id := trim(coalesce(args->>'comment_id', ''));
    v_rule_id := nullif(trim(coalesce(args->>'matched_rule_id', '')), '')::uuid;

    update master_store_private.fb_comments
    set
      status = case when args->>'status' in ('pending', 'replied', 'hidden', 'ignored', 'handoff', 'failed') then args->>'status' else status end,
      is_hidden = coalesce((args->>'is_hidden')::boolean, is_hidden),
      is_liked = coalesce((args->>'is_liked')::boolean, is_liked),
      matched_rule_id = coalesce(v_rule_id, matched_rule_id),
      public_reply_text = left(coalesce(args->>'public_reply_text', public_reply_text), 2000),
      public_reply_id = left(coalesce(args->>'public_reply_id', public_reply_id), 160),
      private_dm_text = left(coalesce(args->>'private_dm_text', private_dm_text), 4000),
      private_dm_status = case when args->>'private_dm_status' in ('none', 'sent', 'failed', 'skipped') then args->>'private_dm_status' else private_dm_status end,
      intent = left(coalesce(args->>'intent', intent), 80),
      lead_product_id = left(coalesce(args->>'lead_product_id', lead_product_id), 100),
      error_message = left(coalesce(args->>'error_message', ''), 500),
      replied_at = case when args->>'status' in ('replied', 'handoff') then now() else replied_at end
    where comment_id = v_ext_id;

    if v_rule_id is not null then
      update master_store_private.fb_comment_rules set hits_count = hits_count + 1 where id = v_rule_id;
    end if;

    perform master_store_private.fb_bump_stat(
      p_comments_replied => case when args->>'status' in ('replied', 'handoff') and coalesce(args->>'public_reply_text', '') <> '' then 1 else 0 end,
      p_comments_hidden => case when coalesce((args->>'is_hidden')::boolean, false) then 1 else 0 end,
      p_private_dms_sent => case when args->>'private_dm_status' = 'sent' then 1 else 0 end,
      p_handoffs => case when args->>'status' = 'handoff' then 1 else 0 end,
      p_product_id => nullif(trim(coalesce(args->>'lead_product_id', '')), '')
    );

    return jsonb_build_object('ok', true);
  end if;

  if op = 'due_posts' then
    select count(*) into v_posts_today
    from master_store_private.fb_posts
    where status = 'published'
      and source in ('autopilot', 'scheduled', 'manual')
      and published_at >= (v_today::timestamp at time zone 'Africa/Cairo');

    return jsonb_build_object(
      'settings', to_jsonb(v_settings),
      'posts_today', v_posts_today,
      'due', coalesce((
        select jsonb_agg(to_jsonb(p) order by p.scheduled_for asc) from (
          select * from master_store_private.fb_posts
          where status = 'scheduled' and scheduled_for <= now()
          order by scheduled_for asc
          limit 5
        ) p
      ), '[]'::jsonb),
      'recent_product_ids', coalesce((
        select jsonb_agg(p.product_id) from (
          select product_id from master_store_private.fb_posts
          where product_id <> '' and status in ('published', 'scheduled')
          order by coalesce(published_at, created_at) desc
          limit 12
        ) p
      ), '[]'::jsonb)
    );
  end if;

  if op = 'mark_post_result' then
    v_post_uuid := nullif(trim(coalesce(args->>'id', '')), '')::uuid;
    if v_post_uuid is not null then
      update master_store_private.fb_posts
      set
        fb_post_id = coalesce(nullif(trim(args->>'fb_post_id'), ''), fb_post_id),
        status = case when args->>'status' in ('published', 'failed', 'scheduled') then args->>'status' else status end,
        published_at = case when args->>'status' = 'published' then coalesce(published_at, now()) else published_at end,
        error_message = left(coalesce(args->>'error_message', ''), 500),
        updated_at = now()
      where id = v_post_uuid
      returning * into v_post;
    else
      insert into master_store_private.fb_posts(
        fb_post_id, source, product_id, title, message, link_url, image_url, cta_type,
        status, published_at, error_message, metadata
      ) values (
        nullif(trim(coalesce(args->>'fb_post_id', '')), ''),
        case when args->>'source' in ('manual', 'scheduled', 'autopilot', 'synced') then args->>'source' else 'autopilot' end,
        left(trim(coalesce(args->>'product_id', '')), 100),
        left(trim(coalesce(args->>'title', '')), 200),
        left(trim(coalesce(args->>'message', '')), 8000),
        left(trim(coalesce(args->>'link_url', '')), 600),
        left(trim(coalesce(args->>'image_url', '')), 600),
        left(trim(coalesce(args->>'cta_type', '')), 60),
        case when args->>'status' in ('published', 'failed', 'draft') then args->>'status' else 'published' end,
        case when coalesce(args->>'status', 'published') = 'published' then now() else null end,
        left(coalesce(args->>'error_message', ''), 500),
        coalesce(args->'metadata', '{}'::jsonb)
      ) returning * into v_post;
    end if;

    if v_post.status = 'published' then
      perform master_store_private.fb_bump_stat(p_posts_published => 1, p_product_id => v_post.product_id);
      if v_post.source = 'autopilot' then
        update master_store_private.fb_settings set last_autopost_at = now(), updated_at = now() where id = 1;
      end if;
    end if;
    return to_jsonb(v_post);
  end if;

  if op = 'sync_ad_entities' then
    return master_store_private.fb_upsert_ad_entities(args->'entities');
  end if;

  if op = 'sync_posts' then
    if jsonb_typeof(coalesce(args->'posts', '[]'::jsonb)) = 'array' then
      for v_item in select * from jsonb_array_elements(args->'posts')
      loop
        if coalesce(trim(v_item->>'fb_post_id'), '') = '' then continue; end if;
        insert into master_store_private.fb_posts(
          fb_post_id, source, message, link_url, image_url, status, published_at,
          likes_count, comments_count, shares_count
        ) values (
          left(trim(v_item->>'fb_post_id'), 160),
          'synced',
          left(coalesce(nullif(trim(v_item->>'message'), ''), '[منشور على الصفحة]'), 8000),
          left(coalesce(v_item->>'link_url', ''), 600),
          left(coalesce(v_item->>'image_url', ''), 600),
          'published',
          coalesce(nullif(v_item->>'published_at', '')::timestamptz, now()),
          greatest(0, coalesce((v_item->>'likes_count')::bigint, 0)),
          greatest(0, coalesce((v_item->>'comments_count')::bigint, 0)),
          greatest(0, coalesce((v_item->>'shares_count')::bigint, 0))
        )
        on conflict (fb_post_id) do update set
          likes_count = excluded.likes_count,
          comments_count = excluded.comments_count,
          shares_count = excluded.shares_count,
          updated_at = now();
        v_count := v_count + 1;
      end loop;
    end if;
    return jsonb_build_object('ok', true, 'synced', v_count);
  end if;

  if op = 'get_ads_automation_state' then
    return jsonb_build_object(
      'settings', to_jsonb(v_settings),
      'ad_entities', coalesce((select jsonb_agg(to_jsonb(e)) from master_store_private.fb_ad_entities e), '[]'::jsonb),
      'ad_rules', coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at asc) from master_store_private.fb_ad_rules r where r.enabled = true), '[]'::jsonb),
      'recent_posts', coalesce((
        select jsonb_agg(jsonb_build_object('fb_post_id', p.fb_post_id, 'product_id', p.product_id, 'message', left(p.message, 500)))
        from (
          select fb_post_id, product_id, message
          from master_store_private.fb_posts
          where fb_post_id is not null and fb_post_id <> '' and status = 'published' and auto_reply_enabled = true
          order by coalesce(published_at, created_at) desc
          limit 10
        ) p
      ), '[]'::jsonb)
    );
  end if;

  if op = 'log_ad_rule_execution' then
    v_rule_id := nullif(trim(coalesce(args->>'rule_id', '')), '')::uuid;
    insert into master_store_private.fb_ad_rule_logs(
      rule_id, rule_name, entity_id, entity_name, entity_type, action, dry_run, status, before_state, after_state, reason
    ) values (
      v_rule_id,
      left(coalesce(args->>'rule_name', ''), 160),
      left(coalesce(args->>'entity_id', ''), 100),
      left(coalesce(args->>'entity_name', ''), 250),
      left(coalesce(args->>'entity_type', ''), 40),
      left(coalesce(args->>'action', ''), 40),
      coalesce((args->>'dry_run')::boolean, true),
      case when args->>'status' in ('executed', 'simulated', 'skipped', 'failed') then args->>'status' else 'simulated' end,
      coalesce(args->'before_state', '{}'::jsonb),
      coalesce(args->'after_state', '{}'::jsonb),
      left(coalesce(args->>'reason', ''), 600)
    );
    if v_rule_id is not null and coalesce(args->>'status', '') = 'executed' then
      update master_store_private.fb_ad_rules
      set times_triggered = times_triggered + 1, last_triggered_at = now(), updated_at = now()
      where id = v_rule_id;
    end if;
    if coalesce(args->>'status', '') = 'executed' then
      update master_store_private.fb_ad_entities
      set
        last_rule_action_at = now(),
        status = coalesce(nullif(args->'after_state'->>'status', ''), status),
        daily_budget_minor = coalesce((args->'after_state'->>'daily_budget_minor')::bigint, daily_budget_minor)
      where entity_id = trim(coalesce(args->>'entity_id', ''));
      perform master_store_private.fb_bump_stat(p_ad_rules_executed => 1);
    end if;
    return jsonb_build_object('ok', true);
  end if;

  if op = 'touch_cron' then
    update master_store_private.fb_settings set last_cron_at = now(), updated_at = now() where id = 1;
    return jsonb_build_object('ok', true, 'at', now());
  end if;

  if op = 'owner_alert' then
    if not coalesce(v_settings.notify_owner_whatsapp, true) then
      return jsonb_build_object('ok', true, 'skipped', true);
    end if;
    -- Bridge high-priority Facebook & Ads alerts into existing wa_owner_alerts if table exists
    if to_regclass('master_store_private.wa_owner_alerts') is not null then
      insert into master_store_private.wa_owner_alerts(
        phone, display_name, kind, severity, summary, customer_message, bot_reply, metadata
      ) values (
        'facebook:' || left(coalesce(nullif(trim(args->>'ref_id'), ''), 'page'), 40),
        left(coalesce(nullif(trim(args->>'display_name'), ''), 'Facebook Automation'), 120),
        case when args->>'kind' in ('payment','complaint','handoff','discount_granted','discount_request','competitor_mention','special_request','off_topic','hot_lead')
             then args->>'kind' else 'handoff' end,
        case when args->>'severity' in ('low','medium','high') then args->>'severity' else 'high' end,
        left(coalesce(args->>'summary', 'تنبيه من نظام فيسبوك والإعلانات'), 300),
        left(coalesce(args->>'customer_message', ''), 1000),
        left(coalesce(args->>'bot_reply', ''), 1000),
        jsonb_build_object('source', 'facebook') || coalesce(args->'metadata', '{}'::jsonb)
      );
    end if;
    return jsonb_build_object('ok', true);
  end if;

  raise exception 'INVALID_ACTION';
end;
$$;

-- Public RPC entrypoints
create or replace function public.ms_fb_admin(op text, args jsonb default '{}'::jsonb)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select master_store_private.fb_admin(op, args);
$$;

create or replace function public.ms_fb_worker(op text, args jsonb default '{}'::jsonb)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select master_store_private.fb_worker(op, args);
$$;

create or replace function public.ms_fb_worker_bridge(
  op text,
  args jsonb default '{}'::jsonb,
  worker_token text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clean text := nullif(trim(coalesce(worker_token, '')), '');
  v_hash text;
begin
  if v_clean is null or length(v_clean) < 32 then
    raise exception 'WORKER_AUTH_INVALID';
  end if;

  v_hash := encode(sha256(convert_to(v_clean, 'utf8')), 'hex');

  if not exists (
    select 1
    from master_store_private.wa_worker_secrets s
    where s.key_id in ('default', 'facebook') and s.token_sha256 = v_hash
  ) then
    raise exception 'WORKER_AUTH_INVALID';
  end if;

  return master_store_private.fb_worker(op, args);
end;
$$;

revoke all on function master_store_private.fb_admin(text, jsonb), public.ms_fb_admin(text, jsonb) from public, anon;
grant execute on function master_store_private.fb_admin(text, jsonb), public.ms_fb_admin(text, jsonb) to authenticated;

revoke all on function master_store_private.fb_worker(text, jsonb), public.ms_fb_worker(text, jsonb) from public, anon, authenticated;
grant execute on function master_store_private.fb_worker(text, jsonb), public.ms_fb_worker(text, jsonb) to service_role;

revoke all on function public.ms_fb_worker_bridge(text, jsonb, text) from public;
grant execute on function public.ms_fb_worker_bridge(text, jsonb, text) to anon, authenticated, service_role;
