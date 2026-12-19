-- Telegram recipients v2: the owner adds people (staff, partners) and groups as recipients,
-- invites suppliers, and sends messages from the app. Everything is delivered automatically
-- through notification_outbox by the telegram-bot function.
--
-- A Telegram bot cannot message a phone number directly: each person taps an invite link once
-- (the app can send that link to their number on WhatsApp), and a group is joined by adding the bot
-- through a "startgroup" link. After that every alert reaches them with no further taps.

alter table public.telegram_chats
  add column if not exists label text,
  add column if not exists phone text,
  add column if not exists chat_type text not null default 'private',
  add column if not exists supplier_id uuid references public.suppliers(id) on delete set null;

alter table public.telegram_link_codes
  add column if not exists label text,
  add column if not exists phone text,
  add column if not exists supplier_id uuid references public.suppliers(id) on delete set null,
  add column if not exists is_group boolean not null default false;

create index if not exists telegram_chats_supplier_idx on public.telegram_chats(shop_id, supplier_id) where supplier_id is not null;

-- ------------------------------------------------------------------
-- Owner alerts never go to supplier chats.
-- ------------------------------------------------------------------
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
  where c.shop_id = p_shop and c.enabled and c.supplier_id is null
    and case when p_kind in ('SHIFT_CLOSED','SHIFT_CLOSE_REQUESTED') then c.shift_alerts
             when p_kind = 'PURCHASE_SUMMARY' then c.purchase_summary
             else true end
  on conflict (channel, recipient, dedupe_key) do nothing;
  get diagnostics v_n = row_count;
  if v_n > 0 then perform public.telegram_kick_v1(); end if;
  return v_n;
end;
$function$;

-- ------------------------------------------------------------------
-- Linking (called by the bot with the service role)
-- ------------------------------------------------------------------
create or replace function public.telegram_link_chat_v2(p_code text, p_chat_id bigint, p_display_name text, p_chat_type text default 'private')
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  c public.telegram_link_codes%rowtype;
  v_shop text;
  v_type text := case when p_chat_type in ('group','supergroup','channel') then 'group' else 'private' end;
  v_supplier text;
begin
  select * into c from public.telegram_link_codes where code = p_code for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'UNKNOWN_CODE'); end if;
  if c.used_at is not null then
    -- Tapping the same invite again from the same chat is fine.
    if c.used_chat_id = p_chat_id and exists (select 1 from public.telegram_chats t where t.shop_id = c.shop_id and t.chat_id = p_chat_id) then
      select name into v_shop from public.shops where id = c.shop_id;
      return jsonb_build_object('ok', true, 'shop_name', v_shop, 'already', true,
                                'supplier', c.supplier_id is not null, 'label', c.label);
    end if;
    return jsonb_build_object('ok', false, 'reason', 'USED');
  end if;
  if c.expires_at < now() then return jsonb_build_object('ok', false, 'reason', 'EXPIRED'); end if;
  update public.telegram_link_codes set used_at = now(), used_chat_id = p_chat_id where code = p_code;
  insert into public.telegram_chats(shop_id, chat_id, display_name, linked_by, app_url, label, phone, chat_type, supplier_id,
                                    shift_alerts, purchase_summary)
  values (c.shop_id, p_chat_id, left(p_display_name, 120), c.created_by, c.app_url, nullif(btrim(c.label), ''), c.phone, v_type,
          c.supplier_id, c.supplier_id is null, c.supplier_id is null)
  on conflict (shop_id, chat_id) do update
    set enabled = true, disabled_reason = null, display_name = excluded.display_name, linked_by = excluded.linked_by,
        app_url = coalesce(excluded.app_url, telegram_chats.app_url), linked_at = now(),
        label = coalesce(excluded.label, telegram_chats.label),
        phone = coalesce(excluded.phone, telegram_chats.phone),
        chat_type = excluded.chat_type,
        supplier_id = coalesce(excluded.supplier_id, telegram_chats.supplier_id),
        shift_alerts = case when excluded.supplier_id is not null then false else telegram_chats.shift_alerts end,
        purchase_summary = case when excluded.supplier_id is not null then false else telegram_chats.purchase_summary end;
  select name into v_shop from public.shops where id = c.shop_id;
  select supplier_name into v_supplier from public.suppliers where id = c.supplier_id;
  return jsonb_build_object('ok', true, 'shop_name', v_shop, 'supplier', c.supplier_id is not null,
                            'supplier_name', v_supplier, 'label', c.label, 'chat_type', v_type);
end;
$function$;

-- Old entry point kept for any bot version still running.
create or replace function public.telegram_link_chat_v1(p_code text, p_chat_id bigint, p_display_name text)
returns jsonb
language sql
security definer
set search_path to 'public'
as $function$
  select public.telegram_link_chat_v2(p_code, p_chat_id, p_display_name, 'private');
$function$;

-- Which shop a chat belongs to, and whether it is a supplier chat (suppliers get no /plan or /today).
create or replace function public.telegram_chat_shop_v2(p_chat_id bigint)
returns table(shop_id uuid, app_url text, is_supplier boolean)
language sql
stable
security definer
set search_path to 'public'
as $function$
  select c.shop_id, c.app_url, c.supplier_id is not null
  from public.telegram_chats c where c.chat_id = p_chat_id and c.enabled
  order by (c.supplier_id is null) desc, c.linked_at desc limit 1;
$function$;

-- A Telegram group that becomes a supergroup gets a new chat id.
create or replace function public.telegram_migrate_chat_v1(p_old bigint, p_new bigint)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_n integer;
begin
  update public.telegram_chats c set chat_id = p_new, chat_type = 'group'
   where c.chat_id = p_old
     and not exists (select 1 from public.telegram_chats d where d.shop_id = c.shop_id and d.chat_id = p_new);
  get diagnostics v_n = row_count;
  update public.notification_outbox set recipient = p_new::text
   where channel = 'TELEGRAM' and recipient = p_old::text and status in ('PENDING','SENDING','FAILED')
     and not exists (select 1 from public.notification_outbox o2 where o2.channel = 'TELEGRAM' and o2.recipient = p_new::text
                       and o2.dedupe_key = notification_outbox.dedupe_key);
  return v_n;
end;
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
    'chats', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'display_name', c.display_name, 'label', c.label,
                         'phone', c.phone, 'chat_type', c.chat_type, 'supplier_id', c.supplier_id, 'supplier_name', s.supplier_name,
                         'enabled', c.enabled, 'shift_alerts', c.shift_alerts, 'purchase_summary', c.purchase_summary,
                         'linked_at', c.linked_at, 'disabled_reason', c.disabled_reason)
                         order by (c.supplier_id is not null), c.linked_at)
                       from public.telegram_chats c left join public.suppliers s on s.id = c.supplier_id
                       where c.shop_id = v_shop), '[]'::jsonb),
    'pending', coalesce((select jsonb_agg(jsonb_build_object('code', k.code, 'label', k.label, 'phone', k.phone,
                         'is_group', k.is_group, 'supplier_id', k.supplier_id, 'supplier_name', s.supplier_name,
                         'created_at', k.created_at, 'expires_at', k.expires_at,
                         'url', 'https://t.me/' || rt.bot_username || case when k.is_group then '?startgroup=' else '?start=' end || k.code)
                         order by k.created_at desc)
                       from public.telegram_link_codes k left join public.suppliers s on s.id = k.supplier_id
                       where k.shop_id = v_shop and k.used_at is null and k.expires_at > now()
                         and (k.label is not null or k.supplier_id is not null or k.is_group)), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(x order by x->>'created_at' desc) from (
                         select jsonb_build_object('kind', o.kind, 'status', o.status, 'created_at', o.created_at,
                                                   'sent_at', o.sent_at, 'last_error', o.last_error,
                                                   'to', coalesce(c.label, s.supplier_name, c.display_name)) x
                         from public.notification_outbox o
                         left join public.telegram_chats c on c.shop_id = o.shop_id and c.chat_id::text = o.recipient
                         left join public.suppliers s on s.id = c.supplier_id
                         where o.shop_id = v_shop and o.channel = 'TELEGRAM'
                         order by o.created_at desc limit 15) t), '[]'::jsonb)
  );
end;
$function$;

-- Invite link for a person, a group or a supplier. People and suppliers get 7 days to tap it.
create or replace function public.telegram_create_invite_v1(
  p_app_url text default null, p_label text default null, p_phone text default null,
  p_supplier_id uuid default null, p_group boolean default false)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid := public.purchase_plan_require_role_v1(true);
  v_code text := replace(gen_random_uuid()::text, '-', '');
  v_bot text;
  v_label text := nullif(btrim(left(coalesce(p_label, ''), 80)), '');
  v_phone text := nullif(regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g'), '');
  v_exp timestamptz := now() + interval '7 days';
begin
  select bot_username into v_bot from public.telegram_runtime where id;
  if v_bot is null then raise exception 'Telegram bot is not set up yet'; end if;
  if p_supplier_id is not null then
    select coalesce(v_label, supplier_name), coalesce(v_phone, nullif(regexp_replace(coalesce(mobile, ''), '[^0-9+]', '', 'g'), ''))
      into v_label, v_phone
      from public.suppliers where id = p_supplier_id and shop_id = v_shop;
    if not found then raise exception 'Supplier not found'; end if;
  end if;
  if v_label is null then v_label := case when coalesce(p_group, false) then 'Telegram group' else 'Telegram contact' end; end if;
  delete from public.telegram_link_codes where expires_at < now() - interval '1 day';
  insert into public.telegram_link_codes(code, shop_id, created_by, expires_at, app_url, label, phone, supplier_id, is_group)
  values (v_code, v_shop, auth.uid(), v_exp,
          case when p_app_url ~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?$' then p_app_url end,
          v_label, v_phone, p_supplier_id, coalesce(p_group, false));
  return jsonb_build_object('code', v_code, 'label', v_label, 'phone', v_phone, 'expires_at', v_exp,
    'url', 'https://t.me/' || v_bot || case when coalesce(p_group, false) then '?startgroup=' else '?start=' end || v_code);
end;
$function$;

create or replace function public.telegram_cancel_invite_v1(p_code text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid := public.purchase_plan_require_role_v1(true);
begin
  delete from public.telegram_link_codes where code = p_code and shop_id = v_shop and used_at is null;
end;
$function$;

create or replace function public.telegram_rename_chat_v1(p_id uuid, p_label text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid := public.purchase_plan_require_role_v1(true);
begin
  update public.telegram_chats set label = nullif(btrim(left(coalesce(p_label, ''), 80)), '')
   where id = p_id and shop_id = v_shop;
  if not found then raise exception 'Telegram chat not found'; end if;
end;
$function$;

-- Send a typed message from the app to the chosen recipients (people, groups, suppliers).
create or replace function public.telegram_send_message_v1(p_chat_ids uuid[], p_text text)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid := public.purchase_plan_require_role_v1(true);
  v_n integer;
begin
  if p_text is null or btrim(p_text) = '' then raise exception 'Type a message first'; end if;
  if coalesce(array_length(p_chat_ids, 1), 0) = 0 then raise exception 'Choose at least one recipient'; end if;
  insert into public.notification_outbox(shop_id, channel, recipient, kind, subject, body, payload)
  select v_shop, 'TELEGRAM', c.chat_id::text, 'MESSAGE', 'Message from the shop', left(btrim(p_text), 4000),
         jsonb_build_object('sent_by', auth.uid())
  from public.telegram_chats c
  where c.shop_id = v_shop and c.enabled and c.id = any(p_chat_ids);
  get diagnostics v_n = row_count;
  if v_n > 0 then perform public.telegram_kick_v1(); end if;
  return v_n;
end;
$function$;

-- Supplier order from the Purchase Planner: the owner's/manager's tap is the approval.
-- Returns how many supplier chats it was queued to (0 = supplier is not on Telegram yet).
create or replace function public.telegram_send_supplier_order_v1(p_supplier_id uuid, p_text text)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid := public.purchase_plan_require_role_v1(false);
  v_n integer;
begin
  if p_text is null or btrim(p_text) = '' then raise exception 'Order text is empty'; end if;
  insert into public.notification_outbox(shop_id, channel, recipient, kind, subject, body, payload)
  select v_shop, 'TELEGRAM', c.chat_id::text, 'SUPPLIER_ORDER', 'Purchase order', left(btrim(p_text), 4000),
         jsonb_build_object('supplier_id', p_supplier_id, 'sent_by', auth.uid())
  from public.telegram_chats c
  where c.shop_id = v_shop and c.enabled and c.supplier_id = p_supplier_id;
  get diagnostics v_n = row_count;
  if v_n > 0 then perform public.telegram_kick_v1(); end if;
  return v_n;
end;
$function$;

-- Which suppliers can get orders on Telegram (for the planner's button labels). ADMIN or MANAGER.
create or replace function public.telegram_supplier_links_v1()
returns table(supplier_id uuid)
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid := public.purchase_plan_require_role_v1(false);
begin
  return query select distinct c.supplier_id from public.telegram_chats c
   where c.shop_id = v_shop and c.enabled and c.supplier_id is not null;
end;
$function$;

-- ------------------------------------------------------------------
-- Grants
-- ------------------------------------------------------------------
revoke all on function public.telegram_link_chat_v2(text, bigint, text, text) from public, anon, authenticated;
revoke all on function public.telegram_chat_shop_v2(bigint) from public, anon, authenticated;
revoke all on function public.telegram_migrate_chat_v1(bigint, bigint) from public, anon, authenticated;
grant execute on function public.telegram_link_chat_v2(text, bigint, text, text), public.telegram_chat_shop_v2(bigint),
  public.telegram_migrate_chat_v1(bigint, bigint) to service_role;

revoke all on function public.telegram_create_invite_v1(text, text, text, uuid, boolean) from public, anon;
revoke all on function public.telegram_cancel_invite_v1(text) from public, anon;
revoke all on function public.telegram_rename_chat_v1(uuid, text) from public, anon;
revoke all on function public.telegram_send_message_v1(uuid[], text) from public, anon;
revoke all on function public.telegram_send_supplier_order_v1(uuid, text) from public, anon;
revoke all on function public.telegram_supplier_links_v1() from public, anon;
grant execute on function public.telegram_create_invite_v1(text, text, text, uuid, boolean), public.telegram_cancel_invite_v1(text),
  public.telegram_rename_chat_v1(uuid, text), public.telegram_send_message_v1(uuid[], text),
  public.telegram_send_supplier_order_v1(uuid, text), public.telegram_supplier_links_v1() to authenticated, service_role;
