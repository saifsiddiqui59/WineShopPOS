-- AI Manager approval codes v1: changes to stock, prices, products, expenses and purchase orders
-- need a 6-digit code sent to the owner's own Telegram before they apply.
-- 1. telegram_chats.approves_ai_changes: which Telegram chats receive approval codes. The owner's own
--    chat (linked with "Connect Telegram", no label, not a supplier) is on automatically; invited people,
--    groups and suppliers are off unless the owner turns them on in Owner Telegram.
-- 2. telegram_set_approver_v1(chat, on): ADMIN only; existing approvers are told when a chat is added.
-- 3. telegram_status_v1 returns approves_ai_changes for each chat (otherwise unchanged).
-- 4. ai_confirm_action_v1(action, code): first tap sends the code (at most 5 per change, 30 s apart),
--    the code is valid 5 minutes, 5 wrong tries cancel the change. Shops with no approver chat confirm
--    as before, and the answer says how to turn codes on.
-- Safe to run more than once.

alter table public.telegram_chats
  add column if not exists approves_ai_changes boolean not null default false;

update public.telegram_chats
   set approves_ai_changes = true
 where not approves_ai_changes and supplier_id is null and coalesce(chat_type,'private') = 'private'
   and label is null
   and not exists (select 1 from public.telegram_chats o where o.shop_id = telegram_chats.shop_id and o.approves_ai_changes);

create or replace function public.telegram_chats_default_approver_v1()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  -- The owner's own "Connect Telegram" link has no label; invites always carry one.
  if new.supplier_id is null and coalesce(new.chat_type,'private') = 'private' and new.label is null then
    new.approves_ai_changes := true;
  end if;
  return new;
end;
$function$;

drop trigger if exists telegram_chats_default_approver on public.telegram_chats;
create trigger telegram_chats_default_approver
  before insert on public.telegram_chats
  for each row execute function public.telegram_chats_default_approver_v1();

create or replace function public.telegram_set_approver_v1(p_id uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid := public.purchase_plan_require_role_v1(true);
  c public.telegram_chats%rowtype;
begin
  select * into c from public.telegram_chats where id = p_id and shop_id = v_shop;
  if c.id is null then raise exception 'Telegram chat not found'; end if;
  if coalesce(p_on,false) and c.supplier_id is not null then raise exception 'A supplier cannot approve changes'; end if;
  if coalesce(p_on,false) and not c.approves_ai_changes then
    -- Tell the existing approvers, so a quietly added approver is noticed.
    insert into public.notification_outbox(shop_id, channel, recipient, kind, subject, body, payload, dedupe_key)
    select v_shop, 'TELEGRAM', o.chat_id::text, 'AI_APPROVER_ADDED', 'Approver added',
           'WineShopPOS: ' || coalesce(c.label, c.display_name, 'A Telegram chat') || ' can now approve AI Manager changes. If this was not you, turn it off in Owner Telegram.',
           jsonb_build_object('chat_id', c.id, 'by', auth.uid()), 'approver-' || c.id::text || '-' || extract(epoch from now())::bigint
    from public.telegram_chats o
    where o.shop_id = v_shop and o.enabled and o.approves_ai_changes and o.id <> c.id
    on conflict (channel, recipient, dedupe_key) do nothing;
    perform public.telegram_kick_v1();
  end if;
  update public.telegram_chats set approves_ai_changes = coalesce(p_on,false) where id = c.id;
end;
$function$;

revoke all on function public.telegram_set_approver_v1(uuid, boolean) from public, anon;
grant execute on function public.telegram_set_approver_v1(uuid, boolean) to authenticated;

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
                         'approves_ai_changes', c.approves_ai_changes,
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

alter table public.ai_pending_actions
  add column if not exists code_hash text,
  add column if not exists code_expires_at timestamptz,
  add column if not exists code_sent_at timestamptz,
  add column if not exists code_sends integer not null default 0,
  add column if not exists code_attempts integer not null default 0;

-- The owner's app reads its own pending actions; the code hash stays server-side.
revoke select on public.ai_pending_actions from authenticated;
grant select (id, shop_id, user_id, action_type, params, title, summary, preview, status, result, error,
              created_at, expires_at, decided_at) on public.ai_pending_actions to authenticated;

drop function if exists public.ai_confirm_action_v1(uuid);

create or replace function public.ai_confirm_action_v1(p_action_id uuid, p_code text default null)
returns jsonb
language plpgsql
volatile security definer
set search_path to 'public', 'extensions'
as $function$
declare
  a public.ai_pending_actions%rowtype;
  v_p jsonb;
  v_prod public.products%rowtype;
  v_stock integer;
  v_change integer;
  v_after integer;
  v_id uuid;
  v_n integer;
  v_result jsonb;
  v_sup record;
  v_err text;
  v_needs_code boolean;
  v_code text;
  v_note text;
begin
  if auth.uid() is null then raise exception 'AI_AUTH_REQUIRED'; end if;

  select * into a from public.ai_pending_actions where id = p_action_id for update;
  if a.id is null or a.user_id <> auth.uid() then
    return jsonb_build_object('ok',false,'message','This action was not found.');
  end if;
  if a.status <> 'PENDING' then
    return jsonb_build_object('ok',false,'status',a.status,'message',format('This action is already %s.', lower(a.status)), 'result', a.result);
  end if;
  if a.expires_at < now() then
    update public.ai_pending_actions set status = 'CANCELLED', decided_at = now(), error = 'Expired' where id = a.id;
    return jsonb_build_object('ok',false,'status','CANCELLED','message','This action expired. Ask AI Manager again.');
  end if;

  -- Still the owner of that shop, and the app is working in that shop.
  perform 1 from public.ai_scope_shops(a.shop_id,'SHOP');
  if public.current_shop_id() is distinct from a.shop_id then
    return jsonb_build_object('ok',false,'message','Switch the app to this shop first, then confirm.');
  end if;

  -- Approval code on Telegram for changes to stock, prices, products, expenses and purchase orders.
  v_needs_code := a.action_type in ('STOCK_ADJUST','PRODUCT_UPDATE','PRODUCT_ACTIVE','EXPENSE_RECORD','PURCHASE_ORDER_CREATE')
    and exists (select 1 from public.telegram_chats c where c.shop_id = a.shop_id and c.enabled and c.approves_ai_changes and c.supplier_id is null);

  if v_needs_code then
    if nullif(btrim(coalesce(p_code,'')),'') is null then
      if a.code_hash is not null and a.code_expires_at > now() and a.code_sent_at > now() - interval '30 seconds' then
        return jsonb_build_object('ok',false,'needs_code',true,'message','A code was just sent to your Telegram. Type it here.');
      end if;
      if a.code_sends >= 5 then
        return jsonb_build_object('ok',false,'needs_code',true,'message','Too many codes for this change. Ask AI Manager again.');
      end if;
      v_code := lpad(((('x' || encode(gen_random_bytes(4),'hex'))::bit(32)::bigint % 1000000))::text, 6, '0');
      update public.ai_pending_actions
         set code_hash = encode(digest(v_code || ':' || a.id::text, 'sha256'),'hex'),
             code_expires_at = now() + interval '5 minutes', code_sent_at = now(),
             code_sends = code_sends + 1, code_attempts = 0
       where id = a.id;
      insert into public.notification_outbox(shop_id, channel, recipient, kind, subject, body, payload, dedupe_key)
      select a.shop_id, 'TELEGRAM', c.chat_id::text, 'AI_APPROVAL_CODE', 'Approval code',
             'WineShopPOS approval code: ' || v_code || E'\n' || 'For: ' || a.title || E'\n'
               || 'Valid for 5 minutes. Type it in AI Manager to apply the change. Do not share it.',
             jsonb_build_object('ai_action_id', a.id), 'ai-code-' || a.id::text || '-' || (a.code_sends + 1)
      from public.telegram_chats c
      where c.shop_id = a.shop_id and c.enabled and c.approves_ai_changes and c.supplier_id is null
      on conflict (channel, recipient, dedupe_key) do nothing;
      get diagnostics v_n = row_count;
      if v_n > 0 then perform public.telegram_kick_v1(); end if;
      return jsonb_build_object('ok',false,'needs_code',true,'sent_to',v_n,
        'message','We sent a 6-digit code to your Telegram. Type it here to apply the change.');
    end if;

    if a.code_hash is null or a.code_expires_at < now() then
      return jsonb_build_object('ok',false,'needs_code',true,'code_expired',true,'message','The code has expired. Tap "Send new code".');
    end if;
    if a.code_hash <> encode(digest(btrim(p_code) || ':' || a.id::text, 'sha256'),'hex') then
      if a.code_attempts + 1 >= 5 then
        update public.ai_pending_actions set status = 'CANCELLED', decided_at = now(), error = 'Wrong approval code 5 times',
               code_attempts = code_attempts + 1 where id = a.id;
        return jsonb_build_object('ok',false,'status','CANCELLED','message','Wrong code 5 times. This change was cancelled.');
      end if;
      update public.ai_pending_actions set code_attempts = code_attempts + 1 where id = a.id;
      return jsonb_build_object('ok',false,'needs_code',true,'attempts_left',4 - a.code_attempts,
        'message',format('That code is not right. %s %s left.', 4 - a.code_attempts, case when 4 - a.code_attempts = 1 then 'try' else 'tries' end));
    end if;
  elsif a.action_type in ('STOCK_ADJUST','PRODUCT_UPDATE','PRODUCT_ACTIVE','EXPENSE_RECORD','PURCHASE_ORDER_CREATE') then
    v_note := 'Tip: in Owner Telegram, connect your Telegram and tick "Approves AI changes" so changes need a code sent to your phone.';
  end if;

  v_p := a.params;
  begin
    if a.action_type = 'STOCK_ADJUST' then
      select coalesce(quantity,0) into v_stock from public.inventory
      where shop_id = a.shop_id and product_id = (v_p->>'product_id')::uuid;
      v_stock := coalesce(v_stock,0);
      v_change := case v_p->>'stock_mode'
        when 'ADD' then (v_p->>'quantity')::integer
        when 'REMOVE' then -(v_p->>'quantity')::integer
        else (v_p->>'quantity')::integer - v_stock end;
      if v_change = 0 then
        v_result := jsonb_build_object('stock_after',v_stock,'message','Stock was already at that count.');
      else
        v_after := public.adjust_stock((v_p->>'product_id')::uuid, v_p->>'adjustment_type', v_change,
          'AI Manager (owner confirmed)', nullif(v_p->>'note',''));
        v_result := jsonb_build_object('stock_before',v_stock,'stock_after',v_after,'change',v_change);
      end if;

    elsif a.action_type = 'PRODUCT_UPDATE' then
      select * into v_prod from public.products where id = (v_p->>'product_id')::uuid and shop_id = a.shop_id;
      if v_prod.id is null then raise exception 'Product not found'; end if;
      perform public.update_product_details(v_prod.id, v_prod.barcode, v_prod.sku, v_p->>'product_name', v_prod.brand,
        v_prod.category_id, v_prod.subcategory, v_prod.size_ml, v_prod.alcohol_percentage,
        (v_p->>'purchase_price')::numeric, (v_p->>'mrp')::numeric, (v_p->>'selling_price')::numeric,
        (v_p->>'low_stock_alert')::integer, (v_p->>'units_per_case')::integer);
      v_result := jsonb_build_object('updated',true);

    elsif a.action_type = 'PRODUCT_ACTIVE' then
      perform public.set_product_active((v_p->>'product_id')::uuid, (v_p->>'active')::boolean);
      v_result := jsonb_build_object('active',(v_p->>'active')::boolean);

    elsif a.action_type = 'EXPENSE_RECORD' then
      v_id := public.record_expense((v_p->>'category_id')::uuid, (v_p->>'expense_date')::date, (v_p->>'amount')::numeric,
        v_p->>'description', v_p->>'payment_method', nullif(v_p->>'reference',''));
      v_result := jsonb_build_object('expense_id',v_id);

    elsif a.action_type = 'PURCHASE_ORDER_CREATE' then
      v_id := public.create_purchase_order((v_p->>'supplier_id')::uuid,
        (select jsonb_agg(jsonb_build_object('product_id',e->>'product_id','quantity',(e->>'quantity')::integer,
           'purchase_price',(e->>'purchase_price')::numeric)) from jsonb_array_elements(v_p->'items') e),
        nullif(v_p->>'expected_date','')::date, v_p->>'notes');
      v_result := jsonb_build_object('purchase_order_id',v_id,
        'po_number',(select po_number from public.purchase_orders where id = v_id),'status','DRAFT',
        'open_path','/purchasing/procurement');

    elsif a.action_type = 'TELEGRAM_SEND' then
      v_n := public.notification_enqueue_owner_v1(a.shop_id, 'AI_MESSAGE', 'AI Manager', v_p->>'message',
        'ai-action-' || a.id::text, jsonb_build_object('ai_action_id',a.id));
      if coalesce(v_n,0) = 0 then raise exception 'No enabled Telegram chat to send to'; end if;
      v_result := jsonb_build_object('queued',v_n);

    elsif a.action_type = 'SUPPLIER_MESSAGE' then
      select supplier_name, mobile into v_sup from public.suppliers where id = (v_p->>'supplier_id')::uuid and shop_id = a.shop_id;
      v_result := jsonb_build_object('open_whatsapp',true,'supplier',v_sup.supplier_name,
        'mobile',regexp_replace(coalesce(v_sup.mobile,''),'\D','','g'),'message',v_p->>'message');
    else
      raise exception 'Unknown action';
    end if;
  exception when others then
    v_err := sqlerrm;
    update public.ai_pending_actions set status = 'FAILED', error = left(v_err,500), decided_at = now() where id = a.id;
    return jsonb_build_object('ok',false,'status','FAILED','message',v_err);
  end;

  update public.ai_pending_actions set status = 'DONE', result = v_result, decided_at = now(), code_hash = null where id = a.id;
  perform public.write_audit(a.shop_id,'AI_ACTION_CONFIRMED','ai_action',a.id::text,null,
    jsonb_build_object('action_type',a.action_type,'title',a.title),
    jsonb_build_object('source','AI_MANAGER','result',v_result,'approval_code',v_needs_code));
  return jsonb_build_object('ok',true,'status','DONE','title',a.title,'result',v_result,'note',v_note);
end;
$function$;

revoke all on function public.ai_confirm_action_v1(uuid, text) from public, anon;
grant execute on function public.ai_confirm_action_v1(uuid, text) to authenticated;
