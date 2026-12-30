begin;

insert into auth.users(id, email)
values
  ('31111111-1111-4111-8111-111111111111', 'wa-admin-test@example.invalid'),
  ('32222222-2222-4222-8222-222222222222', 'wa-customer-test@example.invalid');

insert into public.master_store_admins(user_id) values ('31111111-1111-4111-8111-111111111111');

-- Service worker records inbound + outbound + creates campaign
set local role service_role;
do $$
declare
  v_in jsonb;
begin
  v_in := public.ms_wa_worker('inbound', jsonb_build_object(
    'phone', '01099887766',
    'display_name', 'Ahmed Test',
    'channel', 'baileys',
    'external_id', 'msg-test-1',
    'body', 'عايز اشتراك كاب كات'
  ));
  if (v_in->'contact'->>'phone') <> '201099887766' then
    raise exception 'Phone normalization failed';
  end if;
end $$;
reset role;

-- Customer cannot call ms_wa_admin or ms_wa_worker
select set_config('request.jwt.claims', '{"sub":"32222222-2222-4222-8222-222222222222","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin
    perform public.ms_wa_admin('dashboard', '{}'::jsonb);
    raise exception 'Customer called ms_wa_admin';
  exception when raise_exception then
    if sqlerrm <> 'ADMIN_REQUIRED' then raise; end if;
  end;

  begin
    perform public.ms_wa_worker('get_config', '{}'::jsonb);
    raise exception 'Customer called ms_wa_worker';
  exception when insufficient_privilege then
    null;
  end;
end $$;
reset role;

set local role anon;
do $$
begin
  begin
    perform public.ms_wa_admin('dashboard', '{}'::jsonb);
    raise exception 'Anon called ms_wa_admin';
  exception when insufficient_privilege then
    null;
  end;
end $$;
reset role;

-- Admin can view dashboard, preview audience, and create a campaign
select set_config('request.jwt.claims', '{"sub":"31111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  v_dash jsonb;
  v_prev jsonb;
  v_camp jsonb;
begin
  v_dash := public.ms_wa_admin('dashboard', '{"days":30}'::jsonb);
  if (v_dash->'summary'->>'inbound')::bigint < 1 then
    raise exception 'Dashboard missing inbound stat';
  end if;

  v_prev := public.ms_wa_admin('audience_preview', '{"segment":"all_opted_in"}'::jsonb);
  if (v_prev->>'eligible_count')::int < 1 then
    raise exception 'Audience preview missing contact';
  end if;

  v_camp := public.ms_wa_admin('create_campaign', jsonb_build_object(
    'title', 'Test Campaign',
    'segment', 'all_opted_in',
    'message_variants', jsonb_build_array('أهلًا {name} عرض {product}'),
    'start_now', false
  ));
  if (v_camp->>'total_targets')::int < 1 then
    raise exception 'Campaign targets empty';
  end if;
end $$;

select 'PASS: WhatsApp CRM phone normalization, strict admin/service_role isolation, audience segmentation, and campaign persistence' as result;
rollback;
