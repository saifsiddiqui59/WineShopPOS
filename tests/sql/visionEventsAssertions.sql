-- Assertions for vision_counter_events_v1.
do $$
declare r jsonb; n int;
begin
  perform set_config('wsp.test_shop', '00000000-0000-0000-0000-0000000000a1', false);
  perform set_config('wsp.test_role', 'CASHIER', false);

  -- Cashier billing PC can record; works before Telegram is installed.
  r := public.vision_record_event_v1('NO_BILL', 'counter', now() - interval '40 seconds', now(), 'T1', '{"frames":12}');
  assert (r->>'recorded')::boolean, 'first NO_BILL recorded';
  assert (r->>'telegram_queued')::int = 0, 'no telegram yet';
  select duration_s into n from public.vision_events where id = (r->>'id')::bigint;
  assert n between 39 and 41, 'duration computed server-side';

  -- Throttle: same kind + camera within 10 minutes is ignored.
  r := public.vision_record_event_v1('NO_BILL', 'counter');
  assert not (r->>'recorded')::boolean and r->>'reason' = 'throttled', 'throttled';
  -- Other camera is separate.
  r := public.vision_record_event_v1('CAMERA_OFFLINE', 'ch2');
  assert (r->>'recorded')::boolean, 'camera offline recorded';

  -- Bad camera names are dropped, unknown kinds rejected, future times clamped.
  r := public.vision_record_event_v1('CAMERA_BACK', '<script>', now() + interval '1 hour', now() + interval '2 hours');
  assert (select camera is null and started_at <= now() from public.vision_events where id = (r->>'id')::bigint), 'sanitised';
  begin
    perform public.vision_record_event_v1('PRICE_CHANGE');
    raise exception 'should have failed';
  exception when others then
    assert sqlerrm = 'Unknown vision event', 'unknown kind rejected: ' || sqlerrm;
  end;

  -- Cashier cannot list; manager can, and only for own shop.
  begin
    perform public.vision_events_list_v1(7);
    raise exception 'cashier listed';
  exception when others then
    assert sqlerrm = 'Manager or Admin role required', sqlerrm;
  end;
  perform set_config('wsp.test_role', 'MANAGER', false);
  assert jsonb_array_length(public.vision_events_list_v1(7)) = 3, 'manager sees 3';
  perform set_config('wsp.test_shop', '00000000-0000-0000-0000-0000000000b1', false);
  assert jsonb_array_length(public.vision_events_list_v1(7)) = 0, 'other shop sees none';

  -- Message text never contains client-supplied text.
  assert public.vision_event_text_v1('NO_BILL', 'counter', now(), 40) like 'Counter alert: items were on the billing counter for 40 s%', 'text';
end $$;

-- With Telegram installed, events are queued through notification_enqueue_owner_v1.
create table public.fake_outbox(shop uuid, kind text, body text, dedupe text);
create function public.notification_enqueue_owner_v1(p_shop uuid, p_kind text, p_subject text, p_body text, p_dedupe text default null, p_payload jsonb default '{}'::jsonb)
returns integer language sql as $$ insert into public.fake_outbox values (p_shop, p_kind, p_body, p_dedupe); select 1 $$;
do $$
declare r jsonb;
begin
  perform set_config('wsp.test_shop', '00000000-0000-0000-0000-0000000000b1', false);
  r := public.vision_record_event_v1('NO_BILL', 'counter', now() - interval '30 seconds', now());
  assert (r->>'telegram_queued')::int = 1, 'queued to telegram';
  assert (select kind = 'VISION_NO_BILL' and body like 'Counter alert:%' from public.fake_outbox), 'outbox row';
  assert not has_function_privilege('anon', 'public.vision_record_event_v1(text,text,timestamptz,timestamptz,text,jsonb)', 'execute'), 'anon blocked';
  assert not has_table_privilege('authenticated', 'public.vision_events', 'select'), 'table not readable directly';
end $$;
select 'vision events assertions passed' as result;
