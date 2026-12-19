-- Vision Checkout: counter events (no-bill alerts, camera/relay offline) per shop.
-- The billing PC detects these locally from the CCTV counter area and records only a
-- small event row here (no video, no images). Owner/manager can list them; when
-- Telegram owner alerts are installed (notification_enqueue_owner_v1), each event is
-- also queued to the owner's Telegram. Additive only: one table, three functions.

create table if not exists public.vision_events (
  id bigint generated always as identity primary key,
  shop_id uuid not null references public.shops(id) on delete cascade,
  kind text not null check (kind in ('NO_BILL','CAMERA_OFFLINE','CAMERA_BACK')),
  camera text,
  terminal_id text,
  started_at timestamptz,
  ended_at timestamptz,
  duration_s integer,
  detail jsonb not null default '{}'::jsonb,
  telegram_queued integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists vision_events_shop_idx on public.vision_events (shop_id, created_at desc);
alter table public.vision_events enable row level security;
revoke all on public.vision_events from anon, authenticated;

-- Message text is built here from validated fields, never taken from the client.
create or replace function public.vision_event_text_v1(p_kind text, p_camera text, p_started timestamptz, p_duration integer)
returns text
language sql
immutable
set search_path to 'public'
as $function$
  select case p_kind
    when 'NO_BILL' then format('Counter alert: items were on the billing counter for %s s at %s (camera %s) and no bill was made. Please check the CCTV.',
                               coalesce(p_duration, 0), to_char(p_started at time zone 'Asia/Kolkata', 'HH12:MI AM DD Mon'), coalesce(p_camera, 'counter'))
    when 'CAMERA_OFFLINE' then format('Camera alert: camera %s stopped sending video at %s. Check its power, Wi-Fi and the Camera Relay on the billing PC.',
                               coalesce(p_camera, 'relay'), to_char(p_started at time zone 'Asia/Kolkata', 'HH12:MI AM DD Mon'))
    when 'CAMERA_BACK' then format('Camera %s is back online (was offline for %s min).', coalesce(p_camera, 'relay'), greatest(1, round(coalesce(p_duration, 0) / 60.0)::int))
  end;
$function$;

create or replace function public.vision_record_event_v1(
  p_kind text, p_camera text default null, p_started_at timestamptz default null, p_ended_at timestamptz default null,
  p_terminal_id text default null, p_detail jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid := public.assert_shop_access();
  v_camera text := case when p_camera ~ '^[a-z0-9][a-z0-9_-]{0,39}$' then p_camera end;
  v_start timestamptz := least(coalesce(p_started_at, now()), now());
  v_end timestamptz := least(coalesce(p_ended_at, now()), now());
  v_duration integer;
  v_id bigint;
  v_queued integer := 0;
  v_text text;
begin
  if p_kind not in ('NO_BILL','CAMERA_OFFLINE','CAMERA_BACK') then raise exception 'Unknown vision event'; end if;
  if v_start < now() - interval '1 day' then v_start := now() - interval '1 day'; end if;
  if v_end < v_start then v_end := v_start; end if;
  v_duration := greatest(0, extract(epoch from v_end - v_start))::integer;

  -- At most one event of a kind per camera every 10 minutes, so a busy counter or a flapping
  -- camera cannot flood the owner.
  if exists (select 1 from public.vision_events e
             where e.shop_id = v_shop and e.kind = p_kind and e.camera is not distinct from v_camera
               and e.created_at > now() - interval '10 minutes') then
    return jsonb_build_object('recorded', false, 'reason', 'throttled');
  end if;

  insert into public.vision_events(shop_id, kind, camera, terminal_id, started_at, ended_at, duration_s, detail)
  values (v_shop, p_kind, v_camera, left(p_terminal_id, 80), v_start, v_end, v_duration,
          case when pg_column_size(coalesce(p_detail, '{}'::jsonb)) <= 2000 then coalesce(p_detail, '{}'::jsonb) else '{}'::jsonb end)
  returning id into v_id;

  v_text := public.vision_event_text_v1(p_kind, v_camera, v_start, v_duration);
  if to_regprocedure('public.notification_enqueue_owner_v1(uuid,text,text,text,text,jsonb)') is not null then
    execute 'select public.notification_enqueue_owner_v1($1, $2, $3, $4, $5, $6)'
      into v_queued
      using v_shop, 'VISION_' || p_kind, 'Vision Checkout', v_text, 'vision:' || v_id, jsonb_build_object('vision_event_id', v_id);
    update public.vision_events set telegram_queued = coalesce(v_queued, 0) where id = v_id;
  end if;
  return jsonb_build_object('recorded', true, 'id', v_id, 'telegram_queued', coalesce(v_queued, 0));
end;
$function$;

create or replace function public.vision_events_list_v1(p_days integer default 7)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid := public.assert_shop_access();
begin
  if coalesce(public.current_user_role(), '') not in ('ADMIN','MANAGER') then raise exception 'Manager or Admin role required'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'camera', e.camera, 'terminal_id', e.terminal_id,
                     'started_at', e.started_at, 'ended_at', e.ended_at, 'duration_s', e.duration_s,
                     'telegram_queued', e.telegram_queued, 'created_at', e.created_at) order by e.created_at desc)
                   from (select * from public.vision_events
                         where shop_id = v_shop and created_at > now() - make_interval(days => least(greatest(coalesce(p_days, 7), 1), 90))
                         order by created_at desc limit 200) e), '[]'::jsonb);
end;
$function$;

revoke all on function public.vision_event_text_v1(text, text, timestamptz, integer) from public, anon, authenticated;
revoke all on function public.vision_record_event_v1(text, text, timestamptz, timestamptz, text, jsonb) from public, anon;
revoke all on function public.vision_events_list_v1(integer) from public, anon;
grant execute on function public.vision_record_event_v1(text, text, timestamptz, timestamptz, text, jsonb) to authenticated;
grant execute on function public.vision_events_list_v1(integer) to authenticated;
