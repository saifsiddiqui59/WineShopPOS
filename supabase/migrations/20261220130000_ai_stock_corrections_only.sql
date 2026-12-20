-- AI Manager stock changes are corrections only (matches "Stock enters only through purchases", PR 83).
-- ai_propose_action_v1 no longer uses the OTHER ("Add stock") adjustment type: increases are
-- Stock Correction or Customer Return, and the card says bought stock goes through Receive Stock.
-- Everything else is unchanged from 20261220030000_ai_manager_actions_v1.sql. Safe to run more than once.

create or replace function public.ai_propose_action_v1(p_anchor_shop_id uuid, p_action jsonb)
returns jsonb
language plpgsql
volatile security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid;
  v_shop_name text;
  v_type text := upper(btrim(coalesce(p_action->>'action_type','')));
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_find jsonb;
  v_prod jsonb;
  v_title text;
  v_summary text;
  v_params jsonb;
  v_preview jsonb;
  v_id uuid;
  v_mode text;
  v_qty integer;
  v_change integer;
  v_stock integer;
  v_reason text;
  v_changes jsonb := '[]'::jsonb;
  v_new_sell numeric; v_new_mrp numeric; v_new_cost numeric; v_new_min integer; v_new_upc integer; v_new_name text;
  v_amount numeric;
  v_cat record;
  v_method text;
  v_date date;
  v_desc text;
  v_sup record;
  v_items jsonb := '[]'::jsonb;
  v_item jsonb;
  v_price numeric;
  v_total numeric := 0;
  v_kind text;
  v_text text;
  v_chats integer;
  v_active boolean;
begin
  select s.shop_id, s.shop_name into v_shop, v_shop_name
  from public.ai_scope_shops(p_anchor_shop_id,'SHOP') s limit 1;
  if v_shop is null then raise exception 'AI_OWNER_ACCESS_DENIED'; end if;

  if p_action is null or jsonb_typeof(p_action) <> 'object' then
    return jsonb_build_object('ok',false,'message','Action details are missing.');
  end if;

  -- ---------------------------------------------------------------- stock
  if v_type = 'STOCK_ADJUST' then
    v_find := public.ai_action_find_product_v1(v_shop, p_action->>'product');
    if not (v_find->>'ok')::boolean then return v_find; end if;
    v_prod := v_find->'product';
    v_stock := (v_prod->>'stock')::integer;
    v_mode := upper(coalesce(nullif(btrim(p_action->>'stock_mode'),''),'ADD'));
    v_qty := nullif(p_action->>'quantity','')::numeric::integer;
    if v_mode not in ('ADD','REMOVE','SET') then
      return jsonb_build_object('ok',false,'message','stock_mode must be ADD, REMOVE or SET.');
    end if;
    if v_qty is null or v_qty < 0 or (v_mode <> 'SET' and v_qty = 0) then
      return jsonb_build_object('ok',false,'message','Give a quantity in bottles/units.');
    end if;
    v_change := case v_mode when 'ADD' then v_qty when 'REMOVE' then -v_qty else v_qty - v_stock end;
    if v_change = 0 then
      return jsonb_build_object('ok',false,'message',format('%s already has %s in stock. Nothing to change.', v_prod->>'product_name', v_stock));
    end if;
    if v_stock + v_change < 0 then
      return jsonb_build_object('ok',false,'message',format('%s has only %s in stock; cannot remove %s.', v_prod->>'product_name', v_stock, -v_change));
    end if;
    v_reason := upper(coalesce(nullif(btrim(p_action->>'reason'),''),''));
    -- Stock that was bought enters only through Purchases -> Receive Stock; these are corrections.
    if v_reason not in ('DAMAGE','BROKEN','MISSING','STOCK_CORRECTION','CUSTOMER_RETURN','SUPPLIER_RETURN') then
      v_reason := 'STOCK_CORRECTION';
    end if;
    if v_change > 0 and v_reason in ('DAMAGE','BROKEN','MISSING','SUPPLIER_RETURN') then
      v_reason := 'STOCK_CORRECTION';
    end if;
    v_params := jsonb_build_object('product_id',v_prod->>'product_id','stock_mode',v_mode,'quantity',v_qty,
      'adjustment_type',v_reason,'note',left(coalesce(p_action->>'note',''),300),'stock_seen',v_stock);
    v_title := format('%s stock: %s → %s', v_prod->>'product_name', v_stock, v_stock + v_change);
    v_summary := format('%s %s %s of %s (%s). Stock goes from %s to %s.',
      case when v_change > 0 then 'Add' else 'Remove' end, abs(v_change),
      case when abs(v_change) = 1 then 'unit' else 'units' end, v_prod->>'product_name',
      initcap(replace(v_reason,'_',' ')), v_stock, v_stock + v_change);
    v_preview := jsonb_build_object('product',v_prod->>'product_name','before',v_stock,'after',v_stock + v_change,
      'change',v_change,'reason',v_reason,
      'note', case when v_change > 0 then 'Correction only. Stock you bought must be entered in Purchases → Receive Stock so its cost is recorded.' end);

  -- ---------------------------------------------------------------- product details
  elsif v_type = 'PRODUCT_UPDATE' then
    v_find := public.ai_action_find_product_v1(v_shop, p_action->>'product');
    if not (v_find->>'ok')::boolean then return v_find; end if;
    v_prod := v_find->'product';
    v_new_sell := coalesce(nullif(p_action->>'selling_price','')::numeric, (v_prod->>'selling_price')::numeric);
    v_new_mrp := coalesce(nullif(p_action->>'mrp','')::numeric, (v_prod->>'mrp')::numeric);
    v_new_cost := coalesce(nullif(p_action->>'purchase_price','')::numeric, (v_prod->>'purchase_price')::numeric);
    v_new_min := coalesce(nullif(p_action->>'low_stock_alert','')::numeric::integer, (v_prod->>'low_stock_alert')::integer);
    v_new_upc := coalesce(nullif(p_action->>'units_per_case','')::numeric::integer, (v_prod->>'units_per_case')::integer);
    v_new_name := coalesce(nullif(btrim(p_action->>'new_name'),''), v_prod->>'product_name');
    if v_new_sell < 0 or v_new_mrp < 0 or v_new_cost < 0 or v_new_min < 0 or v_new_upc < 1 then
      return jsonb_build_object('ok',false,'message','Prices and quantities cannot be negative; units per case must be at least 1.');
    end if;
    if v_new_mrp > 0 and v_new_sell > v_new_mrp then
      return jsonb_build_object('ok',false,'message',format('Selling price ₹%s would be above MRP ₹%s.', v_new_sell, v_new_mrp));
    end if;
    select coalesce(jsonb_agg(c),'[]'::jsonb) into v_changes from (
      select jsonb_build_object('field','Selling price','before',(v_prod->>'selling_price')::numeric,'after',v_new_sell) c where v_new_sell is distinct from (v_prod->>'selling_price')::numeric
      union all select jsonb_build_object('field','MRP','before',(v_prod->>'mrp')::numeric,'after',v_new_mrp) where v_new_mrp is distinct from (v_prod->>'mrp')::numeric
      union all select jsonb_build_object('field','Purchase price','before',(v_prod->>'purchase_price')::numeric,'after',v_new_cost) where v_new_cost is distinct from (v_prod->>'purchase_price')::numeric
      union all select jsonb_build_object('field','Low-stock alert at','before',(v_prod->>'low_stock_alert')::integer,'after',v_new_min) where v_new_min is distinct from (v_prod->>'low_stock_alert')::integer
      union all select jsonb_build_object('field','Units per case','before',(v_prod->>'units_per_case')::integer,'after',v_new_upc) where v_new_upc is distinct from (v_prod->>'units_per_case')::integer
      union all select jsonb_build_object('field','Name','before',v_prod->>'product_name','after',v_new_name) where v_new_name is distinct from v_prod->>'product_name'
    ) x;
    if jsonb_array_length(v_changes) = 0 then
      return jsonb_build_object('ok',false,'message','Those values are already set. Nothing to change.');
    end if;
    v_params := jsonb_build_object('product_id',v_prod->>'product_id','selling_price',v_new_sell,'mrp',v_new_mrp,
      'purchase_price',v_new_cost,'low_stock_alert',v_new_min,'units_per_case',v_new_upc,'product_name',v_new_name);
    v_title := format('Update %s', v_prod->>'product_name');
    select string_agg(format('%s %s → %s', c->>'field', coalesce(c->>'before','–'), c->>'after'), '; ')
      into v_summary from jsonb_array_elements(v_changes) c;
    v_summary := v_prod->>'product_name' || ': ' || v_summary || '.';
    v_preview := jsonb_build_object('product',v_prod->>'product_name','changes',v_changes);

  -- ---------------------------------------------------------------- active / inactive
  elsif v_type = 'PRODUCT_ACTIVE' then
    v_find := public.ai_action_find_product_v1(v_shop, p_action->>'product');
    if not (v_find->>'ok')::boolean then return v_find; end if;
    v_prod := v_find->'product';
    v_active := coalesce(nullif(p_action->>'active','')::boolean, false);
    if v_active = (v_prod->>'active')::boolean then
      return jsonb_build_object('ok',false,'message',format('%s is already %s.', v_prod->>'product_name', case when v_active then 'active' else 'inactive' end));
    end if;
    v_params := jsonb_build_object('product_id',v_prod->>'product_id','active',v_active);
    v_title := format('%s %s', case when v_active then 'Activate' else 'Deactivate' end, v_prod->>'product_name');
    v_summary := format('%s will %s.', v_prod->>'product_name',
      case when v_active then 'show again in billing and stock' else 'be hidden from billing (history is kept)' end);
    v_preview := jsonb_build_object('product',v_prod->>'product_name','active_after',v_active);

  -- ---------------------------------------------------------------- expense
  elsif v_type = 'EXPENSE_RECORD' then
    v_amount := nullif(p_action->>'amount','')::numeric;
    if v_amount is null or v_amount <= 0 then
      return jsonb_build_object('ok',false,'message','Give the expense amount.');
    end if;
    v_desc := left(btrim(coalesce(p_action->>'description','')),300);
    if v_desc = '' then return jsonb_build_object('ok',false,'message','Give a short description for the expense.'); end if;
    select c.id, c.name into v_cat from public.expense_categories c
    where c.shop_id = v_shop and c.active
      and (lower(c.name) = lower(btrim(coalesce(p_action->>'category','')))
           or c.name ilike '%' || btrim(coalesce(p_action->>'category','')) || '%')
      and btrim(coalesce(p_action->>'category','')) <> ''
    order by (lower(c.name) = lower(btrim(coalesce(p_action->>'category','')))) desc, c.name
    limit 1;
    if v_cat.id is null then
      return jsonb_build_object('ok',false,'message','Which expense category? Pick one of these.',
        'categories',(select coalesce(jsonb_agg(name order by name),'[]'::jsonb) from public.expense_categories where shop_id = v_shop and active));
    end if;
    v_method := upper(coalesce(nullif(btrim(p_action->>'payment_method'),''),'CASH'));
    if v_method not in ('CASH','UPI','CARD','BANK_TRANSFER','CHEQUE','OTHER') then v_method := 'OTHER'; end if;
    v_date := coalesce(nullif(p_action->>'date','')::date, v_today);
    if v_date > v_today or v_date < v_today - 60 then
      return jsonb_build_object('ok',false,'message','Expense date must be within the last 60 days.');
    end if;
    v_params := jsonb_build_object('category_id',v_cat.id,'amount',v_amount,'description',v_desc,
      'payment_method',v_method,'expense_date',v_date,'reference',left(coalesce(p_action->>'reference',''),80));
    v_title := format('Record expense ₹%s', v_amount);
    v_summary := format('₹%s for %s (%s), paid by %s on %s.', v_amount, v_desc, v_cat.name, replace(v_method,'_',' '), to_char(v_date,'DD Mon YYYY'));
    v_preview := jsonb_build_object('amount',v_amount,'category',v_cat.name,'description',v_desc,'payment_method',v_method,'date',v_date);

  -- ---------------------------------------------------------------- purchase order (draft)
  elsif v_type = 'PURCHASE_ORDER_CREATE' then
    select s.id, s.supplier_name, s.mobile into v_sup from public.suppliers s
    where s.shop_id = v_shop and s.active and btrim(coalesce(p_action->>'supplier','')) <> ''
      and s.supplier_name ilike '%' || btrim(p_action->>'supplier') || '%'
    order by (lower(s.supplier_name) = lower(btrim(p_action->>'supplier'))) desc, s.supplier_name limit 1;
    if v_sup.id is null then
      return jsonb_build_object('ok',false,'message','Which supplier? Pick one of these.',
        'suppliers',(select coalesce(jsonb_agg(supplier_name order by supplier_name),'[]'::jsonb) from public.suppliers where shop_id = v_shop and active));
    end if;

    if coalesce(nullif(p_action->>'from_planner','')::boolean,false) then
      select coalesce(jsonb_agg(jsonb_build_object('product_id',p.id,'product',p.product_name,'quantity',pl.order_units,
               'purchase_price',coalesce(nullif(pl.unit_cost,0),nullif(p.purchase_price,0))) order by p.product_name),'[]'::jsonb)
      into v_items
      from public.purchase_plan_items_v1(v_shop) pl
      join public.products p on p.id = pl.product_id and p.active
      where pl.supplier_id = v_sup.id and pl.order_units > 0
        and case when nullif(p_action->>'deliver_by','') is null
                 then pl.bucket in ('ORDER_NOW','ORDER_7D','ORDER_14D')
                 else pl.bucket in ('ORDER_NOW','ORDER_7D','ORDER_14D','LATER') and pl.order_by is not null
                      and pl.order_by <= least(greatest((p_action->>'deliver_by')::date, v_today), v_today + 60) end;
      if jsonb_array_length(v_items) = 0 then
        return jsonb_build_object('ok',false,'message',format('Purchase Planner has nothing to order from %s for that date.', v_sup.supplier_name));
      end if;
    else
      if jsonb_typeof(p_action->'items') <> 'array' or jsonb_array_length(p_action->'items') = 0 then
        return jsonb_build_object('ok',false,'message','List the products and quantities, or use the Purchase Planner list (from_planner).');
      end if;
      for v_item in select * from jsonb_array_elements(p_action->'items') loop
        v_find := public.ai_action_find_product_v1(v_shop, v_item->>'product');
        if not (v_find->>'ok')::boolean then
          return v_find || jsonb_build_object('item',v_item->>'product');
        end if;
        v_prod := v_find->'product';
        v_qty := nullif(v_item->>'quantity','')::numeric::integer;
        if v_qty is null or v_qty <= 0 then
          return jsonb_build_object('ok',false,'message',format('Give a quantity for %s.', v_prod->>'product_name'));
        end if;
        v_items := v_items || jsonb_build_array(jsonb_build_object('product_id',v_prod->>'product_id','product',v_prod->>'product_name',
          'quantity',v_qty,'purchase_price',coalesce(nullif(v_item->>'purchase_price','')::numeric, nullif((v_prod->>'purchase_price')::numeric,0))));
      end loop;
    end if;

    if exists (select 1 from jsonb_array_elements(v_items) e where e->>'purchase_price' is null) then
      return jsonb_build_object('ok',false,'message','Some products have no purchase price. Give the price for them.',
        'missing_price',(select jsonb_agg(e->>'product') from jsonb_array_elements(v_items) e where e->>'purchase_price' is null));
    end if;
    select coalesce(sum((e->>'quantity')::numeric * (e->>'purchase_price')::numeric),0) into v_total from jsonb_array_elements(v_items) e;
    v_date := coalesce(nullif(p_action->>'expected_date','')::date, nullif(p_action->>'deliver_by','')::date);
    if v_date is not null and (v_date < v_today or v_date > v_today + 90) then v_date := null; end if;
    v_params := jsonb_build_object('supplier_id',v_sup.id,'items',v_items,'expected_date',v_date,
      'notes',left(coalesce(p_action->>'note','Prepared by AI Manager'),300));
    v_title := format('Draft purchase order to %s', v_sup.supplier_name);
    v_summary := format('%s products, about ₹%s. Saved as a DRAFT purchase order; nothing is sent to the supplier.',
      jsonb_array_length(v_items), round(v_total,2));
    v_preview := jsonb_build_object('supplier',v_sup.supplier_name,'items',v_items,'estimated_total',round(v_total,2),'expected_date',v_date);

  -- ---------------------------------------------------------------- telegram to owner
  elsif v_type = 'TELEGRAM_SEND' then
    v_kind := upper(coalesce(nullif(btrim(p_action->>'telegram_kind'),''),'CUSTOM'));
    if v_kind not in ('CUSTOM','TODAY','PURCHASE_SUMMARY') then v_kind := 'CUSTOM'; end if;
    select count(*) into v_chats from public.telegram_chats where shop_id = v_shop and enabled;
    if v_chats = 0 then
      return jsonb_build_object('ok',false,'message','No Telegram chat is connected yet. Open Owner Telegram (/owner/telegram) and tap Connect Telegram first.');
    end if;
    v_text := case v_kind
      when 'TODAY' then public.shop_today_owner_summary_v1(v_shop)
      when 'PURCHASE_SUMMARY' then public.telegram_purchase_text_v1(v_shop)
      else left(btrim(coalesce(p_action->>'message','')),3500) end;
    if coalesce(btrim(v_text),'') = '' then
      return jsonb_build_object('ok',false,'message','Write the message to send.');
    end if;
    v_params := jsonb_build_object('telegram_kind',v_kind,'message',v_text);
    v_title := format('Send Telegram message (%s chat%s)', v_chats, case when v_chats = 1 then '' else 's' end);
    v_summary := left(v_text, 400);
    v_preview := jsonb_build_object('recipients',v_chats,'message',v_text);

  -- ---------------------------------------------------------------- supplier WhatsApp (ready-made, owner sends)
  elsif v_type = 'SUPPLIER_MESSAGE' then
    select s.id, s.supplier_name, s.mobile into v_sup from public.suppliers s
    where s.shop_id = v_shop and s.active and btrim(coalesce(p_action->>'supplier','')) <> ''
      and s.supplier_name ilike '%' || btrim(p_action->>'supplier') || '%'
    order by (lower(s.supplier_name) = lower(btrim(p_action->>'supplier'))) desc, s.supplier_name limit 1;
    if v_sup.id is null then
      return jsonb_build_object('ok',false,'message','Which supplier? Pick one of these.',
        'suppliers',(select coalesce(jsonb_agg(supplier_name order by supplier_name),'[]'::jsonb) from public.suppliers where shop_id = v_shop and active));
    end if;
    v_text := left(btrim(coalesce(p_action->>'message','')),3500);
    if v_text = '' then return jsonb_build_object('ok',false,'message','Write the message for the supplier.'); end if;
    v_params := jsonb_build_object('supplier_id',v_sup.id,'message',v_text);
    v_title := format('WhatsApp message to %s', v_sup.supplier_name);
    v_summary := left(v_text, 400);
    v_preview := jsonb_build_object('supplier',v_sup.supplier_name,'mobile',v_sup.mobile,'message',v_text,
      'note','Opens WhatsApp with this text. You press Send in WhatsApp.');

  else
    return jsonb_build_object('ok',false,'message','Unknown action.');
  end if;

  -- Older unconfirmed proposals of this user expire when they pile up.
  update public.ai_pending_actions set status = 'CANCELLED', decided_at = now(), error = 'Expired'
  where user_id = auth.uid() and status = 'PENDING' and expires_at < now();

  insert into public.ai_pending_actions(shop_id, user_id, action_type, params, title, summary, preview)
  values (v_shop, auth.uid(), v_type, v_params, v_title, v_summary, v_preview)
  returning id into v_id;

  return jsonb_build_object('ok',true,'action_id',v_id,'action_type',v_type,'title',v_title,'summary',v_summary,
    'preview',v_preview,'shop',v_shop_name,'status','WAITING_FOR_OWNER_CONFIRMATION',
    'note','Nothing has changed yet. The owner must tap Confirm on the card in AI Manager.');
end;
$function$;

revoke all on function public.ai_propose_action_v1(uuid,jsonb) from public, anon;
grant execute on function public.ai_propose_action_v1(uuid,jsonb) to authenticated;
