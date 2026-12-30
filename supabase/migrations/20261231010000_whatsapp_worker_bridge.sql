-- Scoped worker bridge + RLS hardening for Master Store WhatsApp tables
alter table master_store_private.wa_settings enable row level security;
alter table master_store_private.wa_contacts enable row level security;
alter table master_store_private.wa_threads enable row level security;
alter table master_store_private.wa_messages enable row level security;
alter table master_store_private.wa_outbound_queue enable row level security;
alter table master_store_private.wa_campaigns enable row level security;
alter table master_store_private.wa_campaign_recipients enable row level security;
alter table master_store_private.wa_daily_stats enable row level security;
alter table master_store_private.wa_worker_heartbeat enable row level security;

create table if not exists master_store_private.wa_worker_secrets (
  key_id text primary key,
  token_sha256 text not null check (length(token_sha256) = 64),
  updated_at timestamptz not null default now()
);

alter table master_store_private.wa_worker_secrets enable row level security;
revoke all on master_store_private.wa_worker_secrets from public, anon, authenticated;
grant all on master_store_private.wa_worker_secrets to service_role;

create or replace function public.ms_wa_worker_bridge(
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
    where s.key_id = 'default' and s.token_sha256 = v_hash
  ) then
    raise exception 'WORKER_AUTH_INVALID';
  end if;

  return master_store_private.wa_worker(op, args);
end;
$$;

revoke all on function public.ms_wa_worker_bridge(text, jsonb, text) from public;
grant execute on function public.ms_wa_worker_bridge(text, jsonb, text) to anon, authenticated, service_role;
