-- Telegram owner alerts v1
--
-- Owner-facing summaries and alerts go out automatically through the shop's Telegram bot:
--   * shift close requested (waiting for approval) and shift closed summaries
--   * a morning purchase summary (9:00 AM IST) with the "order today" list
--   * on demand from the bot: /plan and /today
-- Supplier orders are never sent automatically; the planner only opens Telegram's share sheet.
--
-- The bot token lives only in Supabase Vault (secret name 'telegram_bot_token') or in the
-- edge function env TELEGRAM_BOT_TOKEN. It is never in the repo or the frontend.
--
-- notification_outbox is channel-generic (TELEGRAM now, EMAIL ready) so other senders can
-- share one queue and one text builder per summary.

create extension if not exists pg_net;

-- ------------------------------------------------------------------
-- Tables (RLS on, no policies: reached only through the RPCs below)
-- ------------------------------------------------------------------
create table if not exists public.telegram_chats (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  chat_id bigint not null,
  display_name text,
  enabled boolean not null default true,
  shift_alerts boolean not null default true,
  purchase_summary boolean not null default true,
  linked_by uuid,
  linked_at timestamptz not null default now(),
  disabled_reason text,
  app_url text,  -- where buttons in messages link to (the app origin the owner connected from)
  unique (shop_id, chat_id)
);

create table if not exists public.telegram_link_codes (
  code text primary key,
  shop_id uuid not null references public.shops(id) on delete cascade,
  created_by uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_chat_id bigint,
  app_url text
);

-- Single row written by the telegram-bot function's setup action (keeps env-specific URLs out of SQL).
create table if not exists public.telegram_runtime (
  id boolean primary key default true check (id),
  function_url text,
  bot_username text,
  webhook_set_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  channel text not null check (channel in ('TELEGRAM','EMAIL')),
  recipient text not null,
  kind text not null,
  subject text,
  body text not null,
  payload jsonb not null default '{}'::jsonb,
  dedupe_key text,
  status text not null default 'PENDING' check (status in ('PENDING','SENDING','SENT','FAILED')),
  attempts integer not null default 0,
  last_error text,
  next_attempt_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (channel, recipient, dedupe_key)
);
create index if not exists notification_outbox_due_idx on public.notification_outbox (channel, status, next_attempt_at);
create index if not exists notification_outbox_shop_idx on public.notification_outbox (shop_id, created_at desc);

alter table public.telegram_chats enable row level security;
alter table public.telegram_link_codes enable row level security;
alter table public.telegram_runtime enable row level security;
alter table public.notification_outbox enable row level security;
revoke all on public.telegram_chats, public.telegram_link_codes, public.telegram_runtime, public.notification_outbox from anon, authenticated;

-- ------------------------------------------------------------------
-- Text helpers (Indian digit grouping, like Intl en-IN in the app)
-- ------------------------------------------------------------------
create or replace function public.in_num_text_v1(p numeric)
returns text language plpgsql immutable set search_path to 'public' as $function$
declare
  s text; head text; grp text := '';
begin
  if p is null then return '—'; end if;
  s := abs(round(p))::bigint::text;
  if length(s) > 3 then
    head := left(s, length(s) - 3);
    while length(head) > 2 loop
      grp := ',' || right(head, 2) || grp;
      head := left(head, length(head) - 2);
    end loop;
    s := head || grp || ',' || right(s, 3);
  end if;
  return case when round(p) < 0 then '-' else '' end || s;
end;
$function$;

create or replace function public.inr_text_v1(p numeric)
returns text language sql immutable set search_path to 'public' as $function$
  select case when p is null then '—'
              when round(p) < 0 then '-₹' || public.in_num_text_v1(abs(p))
              else '₹' || public.in_num_text_v1(p) end;
$function$;

create or replace function public.short_date_text_v1(p date, p_with_year boolean default false)
returns text language sql immutable set search_path to 'public' as $function$
  select case when p is null then '—'
              when p_with_year then to_char(p, 'FMDD Mon YYYY')
              else to_char(p, 'FMDD Mon') end;
$function$;

-- ------------------------------------------------------------------
-- Shared owner purchase summary text (same lines as the app's purchaseSummaryText)
-- ------------------------------------------------------------------
create or replace function public.purchase_owner_summary_v1(p_shop uuid, p_horizon_days integer default 60)
returns text
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_plan jsonb;
  s jsonb;
  v_shop_name text;
  v_lines text[] := array[]::text[];
  v_now jsonb[];
  v_week integer;
  v_it jsonb;
  v_i integer := 0;
  v_dry jsonb;
  v_q integer;
  v_days integer;
begin
  select name into v_shop_name from public.shops where id = p_shop;
  v_plan := public.purchase_plan_core_v2(p_shop, coalesce(p_horizon_days, 60));
  s := coalesce(v_plan->'summary', '{}'::jsonb);

  select coalesce(array_agg(x order by o), array[]::jsonb[]) into v_now
  from jsonb_array_elements(coalesce(v_plan->'items','[]'::jsonb)) with ordinality t(x, o)
  where x->>'bucket' = 'ORDER_NOW';
  select count(*) into v_week from jsonb_array_elements(coalesce(v_plan->'items','[]'::jsonb)) x where x->>'bucket' = 'ORDER_7D';

  v_lines := v_lines || 'WineShopPOS — Purchase Summary'::text;
  v_lines := v_lines || ('Shop: ' || coalesce(v_shop_name, 'Current Shop'));
  if v_plan->>'generated_on' is not null then
    v_lines := v_lines || ('Date: ' || public.short_date_text_v1((v_plan->>'generated_on')::date, true));
  end if;
  v_lines := v_lines || ('Stock today: ' || public.in_num_text_v1(coalesce((s->>'stock_units')::numeric,0)) || ' btl ('
                         || public.inr_text_v1(coalesce((s->>'stock_value')::numeric,0)) || ' at cost)');
  v_lines := v_lines || ('Expected to sell in 14 days: ' || public.in_num_text_v1(coalesce((s->>'need_14d_units')::numeric,0)) || ' btl');
  if coalesce((s->>'short_14d_products')::numeric,0) > 0 then
    v_lines := v_lines || ('Short in 14 days: ' || (s->>'short_14d_products') || ' product(s), '
                           || public.in_num_text_v1(coalesce((s->>'short_14d_units')::numeric,0)) || ' btl, '
                           || public.inr_text_v1(coalesce((s->>'short_14d_cost')::numeric,0)) || ' to buy');
  else
    v_lines := v_lines || 'Short in 14 days: none'::text;
  end if;
  v_lines := v_lines || ('Order today: ' || coalesce(array_length(v_now,1),0) || ' · this week: ' || v_week
                         || ' · budget 14 days: ' || public.inr_text_v1(coalesce((s->>'budget_14d')::numeric,0)));
  foreach v_it in array v_now loop
    v_i := v_i + 1;
    exit when v_i > 8;
    v_lines := v_lines || ('  • ' || coalesce(v_it->>'product_name','?') || ': ' || coalesce(v_it->>'order_cases','0') || ' case(s)'
                           || case when v_it->>'estimated_cost' is not null then ', ' || public.inr_text_v1((v_it->>'estimated_cost')::numeric) else '' end
                           || case when nullif(v_it->>'supplier_name','') is not null then ' from ' || (v_it->>'supplier_name') else '' end);
  end loop;
  if coalesce(array_length(v_now,1),0) > 8 then
    v_lines := v_lines || ('  • and ' || (array_length(v_now,1) - 8) || ' more');
  end if;

  select x into v_dry from jsonb_array_elements(coalesce(v_plan->'upcoming_events','[]'::jsonb)) with ordinality t(x, o)
  where x->>'event_type' = 'DRY_DAY' order by o limit 1;
  if v_dry is not null then
    v_days := (v_dry->>'days_away')::integer;
    v_lines := v_lines || ('Next dry day: ' || coalesce(v_dry->>'title','') || ', ' || public.short_date_text_v1((v_dry->>'start_date')::date)
                           || case when v_days is not null then ' (in ' || v_days || ' day' || case when v_days = 1 then '' else 's' end || ')' else '' end);
  end if;
  v_q := coalesce(jsonb_array_length(case when jsonb_typeof(v_plan->'owner_questions') = 'array' then v_plan->'owner_questions' end), 0);
  if v_q > 0 then v_lines := v_lines || ('Festival questions waiting for the owner: ' || v_q); end if;
  if coalesce((s->>'blocked_value')::numeric,0) > 0 then
    v_lines := v_lines || ('Money stuck in slow stock: ' || public.inr_text_v1((s->>'blocked_value')::numeric));
  end if;
  v_lines := v_lines || 'Open Purchase Planner to review and approve orders.'::text;
  return array_to_string(v_lines, E'\n');
end;
$function$;

-- ------------------------------------------------------------------
-- Shift summary text (close requested / closed)
-- ------------------------------------------------------------------
create or replace function public.shift_owner_summary_v1(p_shift uuid)
returns text
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  r public.cashier_shifts%rowtype;
  v_shop text;
  v_cashier text;
  v_bills integer;
  v_total numeric;
  v_discount numeric;
  v_lines text[] := array[]::text[];
  v_tz text := 'Asia/Kolkata';
begin
  select * into r from public.cashier_shifts where id = p_shift;
  if not found then return null; end if;
  select name into v_shop from public.shops where id = r.shop_id;
  select coalesce(nullif(full_name,''), email) into v_cashier from public.profiles where id = r.cashier_id;
  select count(*), coalesce(sum(grand_total),0), coalesce(sum(discount),0)
    into v_bills, v_total, v_discount
  from public.sales where shift_id = r.id and status = 'COMPLETED';

  v_lines := v_lines || case when r.status = 'CLOSED' then 'WineShopPOS — Shift Closed'
                             else 'WineShopPOS — Shift close waiting for your approval' end;
  v_lines := v_lines || ('Shop: ' || coalesce(v_shop, 'Current Shop'));
  v_lines := v_lines || ('Cashier: ' || coalesce(v_cashier, 'Unknown'));
  v_lines := v_lines || ('Business date: ' || public.short_date_text_v1(r.business_date, true));
  v_lines := v_lines || ('Time: ' || to_char(r.opened_at at time zone v_tz, 'FMHH12:MI AM') || ' – '
                         || coalesce(to_char(coalesce(r.closed_at, r.close_requested_at) at time zone v_tz, 'FMHH12:MI AM'), 'now'));
  v_lines := v_lines || ('Bills: ' || v_bills || ' · Sales: ' || public.inr_text_v1(v_total)
                         || case when v_discount > 0 then ' (discounts ' || public.inr_text_v1(v_discount) || ')' else '' end);
  v_lines := v_lines || ('Cash: ' || public.inr_text_v1(coalesce(r.cash_sales,0)) || ' · UPI: ' || public.inr_text_v1(coalesce(r.upi_sales,0))
                         || ' · Card: ' || public.inr_text_v1(coalesce(r.card_sales,0)));
  if coalesce(r.cash_refunds,0) > 0 then
    v_lines := v_lines || ('Cash refunds: ' || public.inr_text_v1(r.cash_refunds));
  end if;
  v_lines := v_lines || ('Opening cash: ' || public.inr_text_v1(coalesce(r.opening_cash,0)) || ' · Expected in drawer: ' || public.inr_text_v1(coalesce(r.expected_cash,0)));
  if r.actual_cash is null then
    v_lines := v_lines || 'Counted cash: not counted'::text;
  else
    v_lines := v_lines || ('Counted cash: ' || public.inr_text_v1(r.actual_cash)
                           || case when abs(coalesce(r.cash_difference,0)) >= 0.01
                                   then ' · Difference: ' || case when r.cash_difference > 0 then '+' else '' end || public.inr_text_v1(r.cash_difference)
                                   else ' · No difference' end);
  end if;
  if r.status <> 'CLOSED' then
    v_lines := v_lines || 'Open Cashier Shift in WineShopPOS to approve.'::text;
  end if;
  return array_to_string(v_lines, E'\n');
end;
$function$;

-- Today so far (for the bot's /today command)
create or replace function public.shop_today_owner_summary_v1(p_shop uuid)
returns text
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_shop text;
  v_bills integer;
  v_total numeric;
  v_open integer;
  v_pending integer;
begin
  select name into v_shop from public.shops where id = p_shop;
  select count(*), coalesce(sum(grand_total),0) into v_bills, v_total
  from public.sales
  where shop_id = p_shop and status = 'COMPLETED' and (created_at at time zone 'Asia/Kolkata')::date = v_today;
  select count(*) filter (where status = 'OPEN'), count(*) filter (where status = 'CLOSE_REQUESTED')
    into v_open, v_pending
  from public.cashier_shifts where shop_id = p_shop and status in ('OPEN','CLOSE_REQUESTED');
  return array_to_string(array[
    'WineShopPOS — Today so far',
    'Shop: ' || coalesce(v_shop, 'Current Shop'),
    'Date: ' || public.short_date_text_v1(v_today, true),
    'Bills: ' || v_bills || ' · Sales: ' || public.inr_text_v1(v_total),
    'Open shifts: ' || v_open || case when v_pending > 0 then ' · waiting for approval: ' || v_pending else '' end
  ], E'\n');
end;
$function$;

-- ------------------------------------------------------------------
-- Queue + delivery kick
-- ------------------------------------------------------------------
create or replace function public.telegram_kick_v1()
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_url text;
begin
  select function_url into v_url from public.telegram_runtime where id;
  if v_url is null then return; end if;
  perform net.http_post(url := v_url, body := '{"action":"drain"}'::jsonb,
                        headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 10000);
exception when others then
  raise warning 'telegram kick failed: %', sqlerrm;
end;
$function$;

-- Queue one owner message for every enabled recipient of the shop that wants this kind.
create or replace function public.notification_enqueue_owner_v1(
  p_shop uuid, p_kind text, p_subject text, p_body text, p_dedupe text default null, p_payload jsonb default '{}'::jsonb)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_n integer;
begin
  if p_body is null or btrim(p_body) = '' then return 0; end if;
  insert into public.notification_outbox(shop_id, channel, recipient, kind, subject, body, payload, dedupe_key)
  select p_shop, 'TELEGRAM', c.chat_id::text, p_kind, p_subject, left(p_body, 4000), coalesce(p_payload,'{}'::jsonb), p_dedupe
  from public.telegram_chats c
  where c.shop_id = p_shop and c.enabled
    and case when p_kind in ('SHIFT_CLOSED','SHIFT_CLOSE_REQUESTED') then c.shift_alerts
             when p_kind = 'PURCHASE_SUMMARY' then c.purchase_summary
             else true end
  on conflict (channel, recipient, dedupe_key) do nothing;
  get diagnostics v_n = row_count;
  if v_n > 0 then perform public.telegram_kick_v1(); end if;
  return v_n;
end;
$function$;

create or replace function public.telegram_on_shift_change_v1()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  begin
    if new.status = 'CLOSED' and old.status is distinct from 'CLOSED' then
      perform public.notification_enqueue_owner_v1(new.shop_id, 'SHIFT_CLOSED', 'Shift closed',
        public.shift_owner_summary_v1(new.id), 'shift-closed:' || new.id, jsonb_build_object('shift_id', new.id));
    elsif new.status = 'CLOSE_REQUESTED' and old.status is distinct from 'CLOSE_REQUESTED' then
      perform public.notification_enqueue_owner_v1(new.shop_id, 'SHIFT_CLOSE_REQUESTED', 'Shift close waiting for approval',
        public.shift_owner_summary_v1(new.id), 'shift-close-requested:' || new.id, jsonb_build_object('shift_id', new.id));
    end if;
  exception when others then
    raise warning 'telegram shift alert skipped: %', sqlerrm;  -- never block a shift close
  end;
  return new;
end;
$function$;

drop trigger if exists telegram_shift_alerts on public.cashier_shifts;
create trigger telegram_shift_alerts
  after update of status on public.cashier_shifts
  for each row execute function public.telegram_on_shift_change_v1();

create or replace function public.telegram_daily_purchase_summaries_v1()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid;
  v_n integer := 0;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  for v_shop in select distinct shop_id from public.telegram_chats where enabled and purchase_summary loop
    begin
      v_n := v_n + public.notification_enqueue_owner_v1(v_shop, 'PURCHASE_SUMMARY', 'Purchase summary',
        public.purchase_owner_summary_v1(v_shop, 60), 'purchase-summary:' || v_today);
    exception when others then
      raise warning 'purchase summary failed for shop %: %', v_shop, sqlerrm;
    end;
  end loop;
  return v_n;
end;
$function$;

create or replace function public.telegram_drain_if_pending_v1()
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if exists (select 1 from public.notification_outbox
             where channel = 'TELEGRAM'
               and ((status = 'PENDING' and next_attempt_at <= now())
                    or (status = 'SENDING' and next_attempt_at <= now() - interval '10 minutes'))) then
    perform public.telegram_kick_v1();
  end if;
end;
$function$;

-- ------------------------------------------------------------------
-- Service-role RPCs used by the telegram-bot edge function
-- ------------------------------------------------------------------
create or replace function public.telegram_bot_token_v1()
returns text
language sql
stable
security definer
set search_path to 'public'
as $function$
  select decrypted_secret from vault.decrypted_secrets where name = 'telegram_bot_token' order by created_at desc limit 1;
$function$;

create or replace function public.telegram_set_runtime_v1(p_function_url text, p_bot_username text)
returns void
language sql
security definer
set search_path to 'public'
as $function$
  insert into public.telegram_runtime(id, function_url, bot_username, webhook_set_at, updated_at)
  values (true, p_function_url, p_bot_username, now(), now())
  on conflict (id) do update set function_url = excluded.function_url, bot_username = excluded.bot_username,
    webhook_set_at = now(), updated_at = now();
$function$;

create or replace function public.telegram_claim_v1(p_limit integer default 20)
returns table(id uuid, recipient text, kind text, body text, payload jsonb, app_url text)
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  return query
  with due as (
    select o.id from public.notification_outbox o
    where o.channel = 'TELEGRAM'
      and ((o.status = 'PENDING' and o.next_attempt_at <= now())
           or (o.status = 'SENDING' and o.next_attempt_at <= now() - interval '10 minutes'))
    order by o.created_at
    limit greatest(1, least(coalesce(p_limit, 20), 50))
    for update skip locked
  ), upd as (
    update public.notification_outbox o
       set status = 'SENDING', attempts = o.attempts + 1, next_attempt_at = now()
      from due where o.id = due.id
    returning o.id, o.shop_id, o.recipient, o.kind, o.body, o.payload
  )
  select upd.id, upd.recipient, upd.kind, upd.body, upd.payload,
         (select c.app_url from public.telegram_chats c where c.shop_id = upd.shop_id and c.chat_id::text = upd.recipient limit 1)
  from upd;
end;
$function$;

create or replace function public.telegram_mark_v1(p_id uuid, p_ok boolean, p_error text default null, p_permanent boolean default false)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  o public.notification_outbox%rowtype;
begin
  select * into o from public.notification_outbox where id = p_id;
  if not found then return; end if;
  if p_ok then
    update public.notification_outbox set status = 'SENT', sent_at = now(), last_error = null where id = p_id;
  elsif p_permanent or o.attempts >= 5 then
    update public.notification_outbox set status = 'FAILED', last_error = left(p_error, 500) where id = p_id;
    if p_permanent then
      update public.telegram_chats set enabled = false, disabled_reason = left(p_error, 200)
      where shop_id = o.shop_id and chat_id::text = o.recipient;
    end if;
  else
    update public.notification_outbox
       set status = 'PENDING', last_error = left(p_error, 500), next_attempt_at = now() + make_interval(mins => 2 * o.attempts)
     where id = p_id;
  end if;
end;
$function$;

create or replace function public.telegram_link_chat_v1(p_code text, p_chat_id bigint, p_display_name text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  c public.telegram_link_codes%rowtype;
  v_shop text;
begin
  select * into c from public.telegram_link_codes where code = p_code for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'UNKNOWN_CODE'); end if;
  if c.used_at is not null then return jsonb_build_object('ok', false, 'reason', 'USED'); end if;
  if c.expires_at < now() then return jsonb_build_object('ok', false, 'reason', 'EXPIRED'); end if;
  update public.telegram_link_codes set used_at = now(), used_chat_id = p_chat_id where code = p_code;
  insert into public.telegram_chats(shop_id, chat_id, display_name, linked_by, app_url)
  values (c.shop_id, p_chat_id, left(p_display_name, 120), c.created_by, c.app_url)
  on conflict (shop_id, chat_id) do update
    set enabled = true, disabled_reason = null, display_name = excluded.display_name, linked_by = excluded.linked_by,
        app_url = coalesce(excluded.app_url, telegram_chats.app_url), linked_at = now();
  select name into v_shop from public.shops where id = c.shop_id;
  return jsonb_build_object('ok', true, 'shop_name', v_shop);
end;
$function$;

create or replace function public.telegram_unlink_chat_v1(p_chat_id bigint)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_n integer;
begin
  delete from public.telegram_chats where chat_id = p_chat_id;
  get diagnostics v_n = row_count;
  return v_n;
end;
$function$;

create or replace function public.telegram_chat_shop_v1(p_chat_id bigint)
returns table(shop_id uuid, app_url text)
language sql
stable
security definer
set search_path to 'public'
as $function$
  select c.shop_id, c.app_url from public.telegram_chats c where c.chat_id = p_chat_id and c.enabled order by c.linked_at desc limit 1;
$function$;

-- ------------------------------------------------------------------
-- Owner (ADMIN) RPCs used by the app
-- ------------------------------------------------------------------
create or replace function public.telegram_status_v1()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid := public.purchase_plan_require_role_v1(true);
  rt public.telegram_runtime%rowtype;
begin
  select * into rt from public.telegram_runtime where id;
  return jsonb_build_object(
    'ready', rt.function_url is not null and exists (select 1 from vault.secrets where name = 'telegram_bot_token'),
    'bot_username', rt.bot_username,
    'chats', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'display_name', c.display_name, 'enabled', c.enabled,
                         'shift_alerts', c.shift_alerts, 'purchase_summary', c.purchase_summary, 'linked_at', c.linked_at,
                         'disabled_reason', c.disabled_reason) order by c.linked_at)
                       from public.telegram_chats c where c.shop_id = v_shop), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(x order by x->>'created_at' desc) from (
                         select jsonb_build_object('kind', o.kind, 'status', o.status, 'created_at', o.created_at,
                                                   'sent_at', o.sent_at, 'last_error', o.last_error) x
                         from public.notification_outbox o where o.shop_id = v_shop and o.channel = 'TELEGRAM'
                         order by o.created_at desc limit 10) t), '[]'::jsonb)
  );
end;
$function$;

create or replace function public.telegram_create_link_code_v1(p_app_url text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid := public.purchase_plan_require_role_v1(true);
  v_code text := replace(gen_random_uuid()::text, '-', '');
  v_bot text;
  v_exp timestamptz := now() + interval '30 minutes';
begin
  select bot_username into v_bot from public.telegram_runtime where id;
  if v_bot is null then raise exception 'Telegram bot is not set up yet'; end if;
  delete from public.telegram_link_codes where expires_at < now() - interval '1 day';
  insert into public.telegram_link_codes(code, shop_id, created_by, expires_at, app_url)
  values (v_code, v_shop, auth.uid(), v_exp,
          case when p_app_url ~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?$' then p_app_url end);
  return jsonb_build_object('code', v_code, 'url', 'https://t.me/' || v_bot || '?start=' || v_code, 'expires_at', v_exp);
end;
$function$;

create or replace function public.telegram_update_chat_v1(p_id uuid, p_enabled boolean, p_shift_alerts boolean, p_purchase_summary boolean)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid := public.purchase_plan_require_role_v1(true);
begin
  update public.telegram_chats
     set enabled = coalesce(p_enabled, enabled),
         disabled_reason = case when coalesce(p_enabled, enabled) then null else disabled_reason end,
         shift_alerts = coalesce(p_shift_alerts, shift_alerts),
         purchase_summary = coalesce(p_purchase_summary, purchase_summary)
   where id = p_id and shop_id = v_shop;
  if not found then raise exception 'Telegram chat not found'; end if;
end;
$function$;

create or replace function public.telegram_remove_chat_v1(p_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid := public.purchase_plan_require_role_v1(true);
begin
  delete from public.telegram_chats where id = p_id and shop_id = v_shop;
  if not found then raise exception 'Telegram chat not found'; end if;
end;
$function$;

create or replace function public.telegram_send_now_v1(p_kind text default 'TEST')
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid := public.purchase_plan_require_role_v1(true);
  v_name text;
begin
  if p_kind = 'PURCHASE_SUMMARY' then
    return public.notification_enqueue_owner_v1(v_shop, 'PURCHASE_SUMMARY', 'Purchase summary', public.purchase_owner_summary_v1(v_shop, 60));
  elsif p_kind = 'TODAY' then
    return public.notification_enqueue_owner_v1(v_shop, 'TODAY', 'Today so far', public.shop_today_owner_summary_v1(v_shop));
  end if;
  select name into v_name from public.shops where id = v_shop;
  return public.notification_enqueue_owner_v1(v_shop, 'TEST', 'Test message',
    'WineShopPOS — Test message' || E'\n' || 'Shop: ' || coalesce(v_name, 'Current Shop') || E'\n'
    || 'Telegram alerts are working. You will get shift and purchase summaries here.');
end;
$function$;

-- ------------------------------------------------------------------
-- Grants
-- ------------------------------------------------------------------
revoke all on function public.purchase_owner_summary_v1(uuid, integer) from public, anon, authenticated;
revoke all on function public.shift_owner_summary_v1(uuid) from public, anon, authenticated;
revoke all on function public.shop_today_owner_summary_v1(uuid) from public, anon, authenticated;
revoke all on function public.telegram_kick_v1() from public, anon, authenticated;
revoke all on function public.notification_enqueue_owner_v1(uuid, text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.telegram_on_shift_change_v1() from public, anon, authenticated;
revoke all on function public.telegram_daily_purchase_summaries_v1() from public, anon, authenticated;
revoke all on function public.telegram_drain_if_pending_v1() from public, anon, authenticated;
revoke all on function public.telegram_bot_token_v1() from public, anon, authenticated;
revoke all on function public.telegram_set_runtime_v1(text, text) from public, anon, authenticated;
revoke all on function public.telegram_claim_v1(integer) from public, anon, authenticated;
revoke all on function public.telegram_mark_v1(uuid, boolean, text, boolean) from public, anon, authenticated;
revoke all on function public.telegram_link_chat_v1(text, bigint, text) from public, anon, authenticated;
revoke all on function public.telegram_unlink_chat_v1(bigint) from public, anon, authenticated;
revoke all on function public.telegram_chat_shop_v1(bigint) from public, anon, authenticated;
grant execute on function public.purchase_owner_summary_v1(uuid, integer), public.shift_owner_summary_v1(uuid),
  public.shop_today_owner_summary_v1(uuid), public.notification_enqueue_owner_v1(uuid, text, text, text, text, jsonb),
  public.telegram_bot_token_v1(), public.telegram_set_runtime_v1(text, text), public.telegram_claim_v1(integer),
  public.telegram_mark_v1(uuid, boolean, text, boolean), public.telegram_link_chat_v1(text, bigint, text),
  public.telegram_unlink_chat_v1(bigint), public.telegram_chat_shop_v1(bigint) to service_role;

revoke all on function public.telegram_status_v1() from public, anon;
revoke all on function public.telegram_create_link_code_v1(text) from public, anon;
revoke all on function public.telegram_update_chat_v1(uuid, boolean, boolean, boolean) from public, anon;
revoke all on function public.telegram_remove_chat_v1(uuid) from public, anon;
revoke all on function public.telegram_send_now_v1(text) from public, anon;
grant execute on function public.telegram_status_v1(), public.telegram_create_link_code_v1(text),
  public.telegram_update_chat_v1(uuid, boolean, boolean, boolean), public.telegram_remove_chat_v1(uuid),
  public.telegram_send_now_v1(text) to authenticated;

-- ------------------------------------------------------------------
-- Schedules: 9:00 AM IST purchase summary, retry sweep every 5 minutes
-- ------------------------------------------------------------------
do $do$
begin
  if exists (select 1 from cron.job where jobname = 'wsp-telegram-purchase-summary') then
    perform cron.unschedule('wsp-telegram-purchase-summary');
  end if;
  perform cron.schedule('wsp-telegram-purchase-summary', '30 3 * * *', 'select public.telegram_daily_purchase_summaries_v1()');
  if exists (select 1 from cron.job where jobname = 'wsp-telegram-retry') then
    perform cron.unschedule('wsp-telegram-retry');
  end if;
  perform cron.schedule('wsp-telegram-retry', '*/5 * * * *', 'select public.telegram_drain_if_pending_v1()');
end
$do$;
