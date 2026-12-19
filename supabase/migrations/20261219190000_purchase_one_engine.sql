-- One purchase engine: the old reorder calculators now read the Purchase Planner (purchase_plan_core_v2).
-- Same function names, arguments and columns, so every screen keeps working:
--   reorder_suggestions        -> Smart Recommendations / reorder lists
--   purchase_coach_v2          -> Purchase Intelligence (REORDER rows; margin, no-movement, overstock rules stay)
--   inventory_health           -> Inventory Intelligence (stock-out risk; dead/overstock rules stay)
--   purchase_alert_candidates_v1 / purchase_alert_snapshot_v1 -> Smart Purchase Alerts popup
-- So every screen now agrees on what to order, and festivals, dry days, paydays, out-of-stock days,
-- supplier delivery time and open POs are counted everywhere. Safe to run more than once.

create or replace function public.purchase_plan_items_v1(p_shop uuid)
returns table(product_id uuid, forecast_daily numeric, days_cover numeric, days_left integer, order_units integer,
  order_cases integer, bucket text, order_by date, order_in_days integer, short_before_arrival integer, lead_days integer,
  pending_po_qty integer, committed_inbound_qty integer, no_eta_qty integer, earliest_eta date,
  supplier_id uuid, supplier_name text, unit_cost numeric, sold_30d numeric, reason text)
language sql
stable
security definer
set search_path to 'public'
as $function$
  select (x->>'product_id')::uuid,(x->>'forecast_daily')::numeric,(x->>'days_cover')::numeric,(x->>'days_left')::integer,
    coalesce((x->>'order_units')::integer,0),coalesce((x->>'order_cases')::integer,0),x->>'bucket',(x->>'order_by')::date,
    (x->>'order_in_days')::integer,coalesce((x->>'short_before_arrival')::integer,0),(x->>'lead_days')::integer,
    coalesce((x->>'pending_po_qty')::integer,0),coalesce((x->>'committed_inbound_qty')::integer,0),
    coalesce((x->>'no_eta_qty')::integer,0),(x->>'earliest_eta')::date,
    (x->>'supplier_id')::uuid,x->>'supplier_name',(x->>'unit_cost')::numeric,coalesce((x->>'sold_30d')::numeric,0),x->>'reason'
  from jsonb_array_elements(public.purchase_plan_core_v2(p_shop,60)->'items') x;
$function$;

revoke all on function public.purchase_plan_items_v1(uuid) from public, anon, authenticated;

create or replace function public.reorder_suggestions(p_history_days integer default 30, p_target_days integer default 7)
returns table(product_id uuid, barcode text, product_name text, current_stock integer, minimum_stock integer, units_per_case integer,
  units_sold integer, avg_daily numeric, days_remaining numeric, suggested_bottles integer, suggested_cases integer)
language sql
stable
security definer
set search_path to 'public'
as $function$
  with params as (select public.assert_shop_access() shop_id,greatest(p_target_days,1) target_days),
  plan as (select pl.* from params p cross join lateral public.purchase_plan_items_v1(p.shop_id) pl),
  calc as (
    select pr.id,pr.barcode,pr.product_name,coalesce(pr.minimum_stock,0) minimum_stock,greatest(coalesce(pr.units_per_case,1),1) upc,
      coalesce(i.quantity,0)::integer stock,pl.*
    from public.products pr join params on pr.shop_id=params.shop_id
    left join public.inventory i on i.shop_id=pr.shop_id and i.product_id=pr.id
    left join plan pl on pl.product_id=pr.id
    where pr.active=true and pr.quick_snack_price is null
  ),
  sized as (
    select c.*,
      greatest(coalesce(c.order_units,0),
               case when c.stock<c.minimum_stock then ceil((c.minimum_stock-c.stock)::numeric/c.upc)::integer*c.upc else 0 end) as bottles
    from calc c
    where (c.bucket in ('ORDER_NOW','ORDER_7D','ORDER_14D') and c.order_in_days<=(select target_days from params))
       or c.stock<c.minimum_stock
  )
  select s.id,s.barcode,s.product_name,s.stock,s.minimum_stock,s.upc,coalesce(s.sold_30d,0)::integer,
    round(coalesce(s.forecast_daily,0),2),coalesce(s.days_left::numeric,s.days_cover),
    s.bottles,case when s.bottles=0 then 0 else ceil(s.bottles::numeric/s.upc)::integer end
  from sized s
  order by s.order_in_days nulls last,coalesce(s.days_left::numeric,s.days_cover) nulls last,s.stock,s.product_name;
$function$;

create or replace function public.purchase_coach_v2(p_days integer default 30)
returns table(product_id uuid, product_name text, recommendation_type text, current_stock integer, units_sold bigint, avg_daily numeric,
  days_cover numeric, recommended_quantity integer, best_supplier_id uuid, best_supplier_name text, best_recent_cost numeric,
  estimated_margin_percent numeric, priority text, message text)
language sql
stable
security definer
set search_path to 'public'
as $function$
with shop as (select public.assert_shop_access() id),
sales_velocity as (select n.product_id,n.units_sold from shop s cross join lateral public.net_units_sold_by_product(s.id,now()-(greatest(p_days,1)||' days')::interval,now()+interval '1 second') n),
plan as (select pl.* from shop s cross join lateral public.purchase_plan_items_v1(s.id) pl),
best_supplier as (select distinct on (pi.product_id) pi.product_id,p.supplier_id,sp.supplier_name,
  avg(coalesce(pi.landed_unit_cost,pi.purchase_price)) over(partition by pi.product_id,p.supplier_id)::numeric avg_cost
  from public.purchase_items pi join public.purchases p on p.id=pi.purchase_id join public.suppliers sp on sp.id=p.supplier_id join shop on shop.id=p.shop_id
  where p.status='RECEIVED' and p.invoice_date>=(now() at time zone 'Asia/Kolkata')::date-180
  order by pi.product_id,avg(coalesce(pi.landed_unit_cost,pi.purchase_price)) over(partition by pi.product_id,p.supplier_id),p.supplier_id),
base as (select p.id,p.product_name,coalesce(i.quantity,0)::integer stock,coalesce(v.units_sold,0)::bigint units_sold,
  coalesce(v.units_sold,0)::numeric/greatest(p_days,1) avg_daily,case when coalesce(v.units_sold,0)>0 then coalesce(i.quantity,0)/(v.units_sold::numeric/greatest(p_days,1)) else null end days_cover,
  coalesce(bs.supplier_id,pl.supplier_id) supplier_id,coalesce(bs.supplier_name,pl.supplier_name) supplier_name,coalesce(bs.avg_cost,pl.unit_cost) avg_cost,p.selling_price,
  pl.bucket,pl.order_units,pl.order_by,pl.forecast_daily,pl.days_cover plan_cover,pl.reason,
  coalesce(pl.bucket in ('ORDER_NOW','ORDER_7D'),false) as reorder
  from public.products p join shop on shop.id=p.shop_id left join public.inventory i on i.shop_id=p.shop_id and i.product_id=p.id
  left join sales_velocity v on v.product_id=p.id left join best_supplier bs on bs.product_id=p.id left join plan pl on pl.product_id=p.id
  where p.active=true and p.quick_snack_price is null)
select b.id,b.product_name,
  case when b.reorder then 'REORDER' when b.avg_daily=0 and b.stock>0 then 'NO_MOVEMENT' when b.days_cover>45 then 'OVERSTOCK'
    when b.avg_cost is not null and b.selling_price>0 and (b.selling_price-b.avg_cost)/b.selling_price*100<15 then 'MARGIN_RISK' else 'HEALTHY' end,
  b.stock,b.units_sold,
  round(case when b.reorder then b.forecast_daily else b.avg_daily end,3),
  round(case when b.reorder then b.plan_cover else b.days_cover end,1),
  case when b.reorder then coalesce(b.order_units,0) else 0 end,
  b.supplier_id,b.supplier_name,round(b.avg_cost,2),round(case when b.selling_price>0 and b.avg_cost is not null then (b.selling_price-b.avg_cost)/b.selling_price*100 else null end,2),
  case when b.reorder and b.bucket='ORDER_NOW' then 'HIGH' when b.reorder then 'MEDIUM' when b.avg_daily=0 and b.stock>0 then 'MEDIUM'
    when b.days_cover>60 then 'MEDIUM' when b.avg_cost is not null and b.selling_price>0 and (b.selling_price-b.avg_cost)/b.selling_price*100<10 then 'HIGH' else 'LOW' end,
  case when b.reorder then coalesce(b.reason,'Order soon to cover the next delivery window.')
    when b.avg_daily=0 and b.stock>0 then 'No net sales in the selected history window. Avoid additional purchasing until reviewed.' when b.days_cover>45 then 'Current stock is above 45 days of cover. Reduce or postpone purchasing.'
    when b.avg_cost is not null and b.selling_price>0 and (b.selling_price-b.avg_cost)/b.selling_price*100<15 then 'Recent landed purchase cost is compressing gross margin. Review supplier or selling price.' else 'No immediate purchase action required.' end
from base b where b.reorder or (b.avg_daily=0 and b.stock>0) or b.days_cover>45
  or (b.avg_cost is not null and b.selling_price>0 and (b.selling_price-b.avg_cost)/b.selling_price*100<15)
order by case when b.reorder and b.bucket='ORDER_NOW' then 1 when b.avg_cost is not null and b.selling_price>0 and (b.selling_price-b.avg_cost)/b.selling_price*100<10 then 2 when b.reorder then 3 else 4 end,
  b.order_by nulls last,b.product_name;
$function$;

create or replace function public.inventory_health(p_history_days integer default 30, p_dead_days integer default 45)
returns table(product_id uuid, product_name text, current_stock integer, units_sold integer, avg_daily numeric, days_remaining numeric,
  last_sale_at timestamp with time zone, classification text, inventory_cost numeric)
language sql
stable
security definer
set search_path to 'public'
as $function$
  with params as (select public.assert_shop_access() shop_id,greatest(p_history_days,1) history_days,greatest(p_dead_days,1) dead_days),
  sold as (select n.* from params p cross join lateral public.net_units_sold_by_product(p.shop_id,now()-(p.history_days||' days')::interval,now()+interval '1 second') n),
  costs as (select c.* from params p cross join lateral public.current_inventory_cost_by_product(p.shop_id) c),
  plan as (select pl.* from params p cross join lateral public.purchase_plan_items_v1(p.shop_id) pl),
  calc as (
    select pr.id,pr.product_name,pr.minimum_stock,coalesce(i.quantity,0)::integer stock,coalesce(s.units_sold,0)::integer units,s.last_sale_at,
      coalesce(round(pl.forecast_daily,2),round(coalesce(s.units_sold,0)::numeric/(select history_days from params),2)) avgd,
      pl.days_left,pl.days_cover plan_cover,coalesce(c.inventory_cost,0)::numeric inventory_cost
    from public.products pr join params on pr.shop_id=params.shop_id left join public.inventory i on i.shop_id=pr.shop_id and i.product_id=pr.id
    left join sold s on s.product_id=pr.id left join costs c on c.product_id=pr.id left join plan pl on pl.product_id=pr.id
    where pr.active=true or coalesce(i.quantity,0)>0
  ),
  c2 as (
    select c.*,coalesce(c.days_left::numeric,c.plan_cover,case when c.avgd>0 then round(c.stock/c.avgd,1) end) as remaining from calc c
  )
  select id,product_name,stock,units,avgd,remaining,last_sale_at,
    case when stock=0 then 'OUT_OF_STOCK' when (last_sale_at is null or last_sale_at<now()-((select dead_days from params)||' days')::interval) and stock>0 then 'DEAD'
      when remaining is not null and remaining<=3 then 'STOCKOUT_RISK' when stock>greatest(minimum_stock*4,ceil(avgd*30)::int) and stock>minimum_stock*2 then 'OVERSTOCK'
      when units>=(select history_days from params) then 'FAST' when units<=2 then 'SLOW' else 'HEALTHY' end,round(inventory_cost,2)
  from c2 order by case when stock=0 then 1 when remaining is not null and remaining<=3 then 2 when last_sale_at is null then 3 else 5 end,product_name;
$function$;

create or replace function public.purchase_alert_candidates_v1()
returns table(product_id uuid, product_name text, priority text, current_stock integer, minimum_stock integer, units_per_case integer,
  units_sold_30d bigint, avg_daily numeric, days_cover numeric, delivery_lead_days integer, safety_stock_days integer, reorder_trigger_days integer,
  recommended_quantity integer, recommended_cases integer, best_supplier_id uuid, best_supplier_name text, best_recent_cost numeric,
  committed_inbound_qty integer, timely_inbound_qty integer, pending_po_qty integer, earliest_inbound_date date, action_kind text,
  message text, condition_signature text)
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
#variable_conflict use_column
declare
  v_shop uuid;
  v_safety integer;
begin
  v_shop:=public.assert_shop_access();
  perform public.assert_admin();
  select coalesce(ss.purchase_plan_safety_days,2) into v_safety from public.shop_settings ss where ss.shop_id=v_shop;
  v_safety:=coalesce(v_safety,2);
  return query
  with f as (
    -- Alert only when the Purchase Planner says order today.
    select pl.*,p.product_name,coalesce(i.quantity,0)::integer as stock,coalesce(p.minimum_stock,0)::integer as min_stock,
      greatest(coalesce(p.units_per_case,1),1)::integer as upc,
      case when coalesce(i.quantity,0)=0 or pl.short_before_arrival>0 then 'CRITICAL' else 'HIGH' end as severity,
      case when pl.pending_po_qty>0 then 'REVIEW_EXISTING_PO'
           when pl.no_eta_qty>0 then 'CHECK_ETA'
           when pl.committed_inbound_qty>0 and pl.short_before_arrival>0 then 'EXPEDITE_INBOUND'
           else 'REVIEW_PURCHASE' end as action_code
    from public.purchase_plan_items_v1(v_shop) pl
    join public.products p on p.id=pl.product_id
    left join public.inventory i on i.shop_id=p.shop_id and i.product_id=p.id
    where pl.bucket='ORDER_NOW'
  )
  select f.product_id,f.product_name,f.severity,f.stock,f.min_stock,f.upc,f.sold_30d::bigint,round(f.forecast_daily,3),
    round(coalesce(f.days_left::numeric,f.days_cover),1),f.lead_days,v_safety,f.lead_days+v_safety,
    f.order_units,f.order_cases,f.supplier_id,f.supplier_name,f.unit_cost,
    f.committed_inbound_qty,greatest(f.committed_inbound_qty-f.no_eta_qty,0),f.pending_po_qty,f.earliest_eta,f.action_code,
    case
      when f.stock=0 and f.action_code='REVIEW_EXISTING_PO' then 'Out of stock. A draft/approval-stage PO already exists; review it instead of creating another.'
      when f.stock=0 and f.action_code='CHECK_ETA' then 'Out of stock. An inbound PO exists but has no expected date; confirm supplier ETA.'
      when f.stock=0 then 'Out of stock with recent demand. Review the purchase plan now.'
      when f.action_code='EXPEDITE_INBOUND' then 'Recorded inbound stock may arrive after current stock runs out; review or expedite the PO.'
      when f.action_code='CHECK_ETA' then 'An inbound PO exists without a reliable expected date; confirm ETA before ordering again.'
      when f.action_code='REVIEW_EXISTING_PO' then 'Reorder point reached, but a draft/approval-stage PO already exists. Review that PO first.'
      else coalesce(f.reason,'Order today so stock arrives before it runs out.')
    end,
    md5(concat_ws('|',f.severity,coalesce(f.days_left,-1)::text,f.action_code,f.order_cases::text,coalesce(f.earliest_eta::text,'NO_ETA')))
  from f
  order by case f.severity when 'CRITICAL' then 1 else 2 end,f.days_left nulls last,f.product_name;
end;
$function$;

create or replace function public.purchase_alert_snapshot_v1(p_claim boolean default false)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid;
  v_enabled boolean:=false;
  v_lead integer:=4;
  v_safety integer:=2;
  v_cands jsonb;
  v_j jsonb;
  v_state public.purchase_alert_states%rowtype;
  v_alerts jsonb:='[]'::jsonb;
  v_active integer:=0;
  v_due integer:=0;
  v_returned integer:=0;
  v_should_notify boolean:=false;
  v_pid uuid;
begin
  v_shop:=public.assert_shop_access();
  perform public.assert_admin();

  select coalesce(ss.smart_purchase_alerts_enabled,false),coalesce(ss.purchase_plan_lead_days,4),coalesce(ss.purchase_plan_safety_days,2)
  into v_enabled,v_lead,v_safety
  from public.shop_settings ss where ss.shop_id=v_shop;
  v_lead:=coalesce(v_lead,4); v_safety:=coalesce(v_safety,2);

  if not coalesce(v_enabled,false) then
    return jsonb_build_object('enabled',false,'active_count',0,'returned_count',0,'due_count',0,
      'delivery_lead_days',v_lead,'safety_stock_days',v_safety,'reminder_hours',1,'alerts','[]'::jsonb);
  end if;

  if p_claim then
    perform pg_advisory_xact_lock(hashtextextended('purchase-alert:'||v_shop::text,0));
  end if;

  -- The planner runs once per snapshot.
  select coalesce(jsonb_agg(to_jsonb(c)),'[]'::jsonb) into v_cands from public.purchase_alert_candidates_v1() c;
  v_active:=jsonb_array_length(v_cands);

  update public.purchase_alert_states s
  set snoozed_until=null,last_condition_signature=null,updated_at=now()
  where s.shop_id=v_shop and s.alert_type='REORDER' and s.last_condition_signature is not null
    and not exists (select 1 from jsonb_array_elements(v_cands) x where (x->>'product_id')::uuid=s.product_id);

  for v_j in select x from jsonb_array_elements(v_cands) x limit 50
  loop
    v_should_notify:=false;
    v_pid:=(v_j->>'product_id')::uuid;
    if p_claim then
      select * into v_state from public.purchase_alert_states
      where shop_id=v_shop and product_id=v_pid and alert_type='REORDER' for update;
      if not found then
        insert into public.purchase_alert_states(shop_id,product_id,alert_type,last_condition_signature,last_notified_at,snoozed_until,last_seen_at,updated_at)
        values(v_shop,v_pid,'REORDER',v_j->>'condition_signature',null,null,now(),now())
        returning * into v_state;
      else
        update public.purchase_alert_states
        set last_condition_signature=v_j->>'condition_signature',last_seen_at=now(),updated_at=now()
        where shop_id=v_shop and product_id=v_pid and alert_type='REORDER'
        returning * into v_state;
      end if;
      v_should_notify:=coalesce(v_state.snoozed_until,'-infinity'::timestamptz)<=now()
        and (v_state.last_notified_at is null or v_state.last_notified_at<=now()-interval '1 hour');
      if v_should_notify then
        update public.purchase_alert_states set last_notified_at=now(),updated_at=now()
        where shop_id=v_shop and product_id=v_pid and alert_type='REORDER';
        v_due:=v_due+1;
      end if;
    end if;
    v_returned:=v_returned+1;
    v_alerts:=v_alerts||jsonb_build_array(jsonb_build_object(
      'product_id',v_pid,'product_name',v_j->>'product_name','priority',v_j->>'priority',
      'current_stock',(v_j->>'current_stock')::integer,'units_per_case',(v_j->>'units_per_case')::integer,
      'units_sold_30d',(v_j->>'units_sold_30d')::bigint,'avg_daily',(v_j->>'avg_daily')::numeric,'days_cover',(v_j->>'days_cover')::numeric,
      'delivery_lead_days',(v_j->>'delivery_lead_days')::integer,'safety_stock_days',(v_j->>'safety_stock_days')::integer,
      'recommended_quantity',(v_j->>'recommended_quantity')::integer,'recommended_cases',(v_j->>'recommended_cases')::integer,
      'best_supplier_id',v_j->>'best_supplier_id','best_supplier_name',v_j->>'best_supplier_name','best_recent_cost',(v_j->>'best_recent_cost')::numeric,
      'committed_inbound_qty',(v_j->>'committed_inbound_qty')::integer,'timely_inbound_qty',(v_j->>'timely_inbound_qty')::integer,
      'pending_po_qty',(v_j->>'pending_po_qty')::integer,'earliest_inbound_date',v_j->>'earliest_inbound_date',
      'action_kind',v_j->>'action_kind','message',v_j->>'message','should_notify',v_should_notify));
  end loop;

  return jsonb_build_object('enabled',true,'active_count',v_active,'returned_count',v_returned,'due_count',v_due,
    'delivery_lead_days',v_lead,'safety_stock_days',v_safety,'reminder_hours',1,'alerts',v_alerts,'engine','purchase_planner');
end;
$function$;
