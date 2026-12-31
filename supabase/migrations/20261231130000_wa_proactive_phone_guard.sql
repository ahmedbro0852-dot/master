-- Harden proactive autopilot phone validation against malformed local numbers (leading 0, non-E.164)
-- and resume autopilot if it was auto-paused solely by a Baileys query timeout on a malformed number.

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
  -- Reject non-E.164 numbers starting with 0 (e.g. malformed 10-digit local Egyptian numbers like 0100988370)
  if v like '0%' then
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

-- Auto-resume proactive autopilot if it was only paused by query timeouts on a malformed local number
update master_store_private.wa_settings
set
  proactive_enabled = true,
  proactive_consecutive_failures = 0,
  proactive_pause_reason = '',
  updated_at = now()
where id = 1
  and proactive_enabled = false
  and proactive_pause_reason like '%Timed out waiting for response to query%';
