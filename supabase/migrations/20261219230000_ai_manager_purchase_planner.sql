-- AI Manager reads the Purchase Planner (no separate reorder maths).
-- 1. ai_get_reorder_recommendations: same arguments and output keys, now built from purchase_plan_items_v1
--    (festivals, dry days, paydays, supplier delivery time and open POs counted), plus order_by/supplier/reason.
-- 2. ai_get_purchase_order_draft: read-only draft purchase order for a delivery date, grouped by supplier.
--    It never creates a PO; the owner creates and shares it from Purchase Planner.
-- Safe to run more than once.

create or replace function public.ai_get_reorder_recommendations(p_anchor_shop_id uuid, p_scope text, p_history_days integer default 30, p_target_days integer default 7)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare
  v_history integer := greatest(1,least(coalesce(p_history_days,30),180));
  v_target integer := greatest(1,least(coalesce(p_target_days,7),60));
  v_result jsonb;
begin
  with scope as (select * from public.ai_scope_shops(p_anchor_shop_id,p_scope)),
  plan as (
    select sc.shop_name, sc.shop_id, pl.*
    from scope sc cross join lateral public.purchase_plan_items_v1(sc.shop_id) pl
  ),
  final as (
    select pl.shop_name, pl.shop_id, p.id product_id, p.barcode, p.product_name, p.minimum_stock,
      greatest(p.units_per_case,1) units_per_case, coalesce(i.quantity,0)::integer current_stock,
      round(pl.sold_30d)::integer units_sold, round(coalesce(pl.forecast_daily,0),2) avg_daily,
      coalesce(pl.days_left::numeric, pl.days_cover) days_remaining,
      pl.order_units suggested_bottles, pl.order_cases suggested_cases,
      pl.bucket, pl.order_by, pl.supplier_name, pl.reason
    from plan pl
    join public.products p on p.id = pl.product_id and p.shop_id = pl.shop_id and p.active = true
    left join public.inventory i on i.shop_id = p.shop_id and i.product_id = p.id
    where (pl.order_units > 0 and pl.bucket in ('ORDER_NOW','ORDER_7D','ORDER_14D')
           and (pl.order_in_days is null or pl.order_in_days <= v_target + 7))
       or coalesce(i.quantity,0) < coalesce(p.minimum_stock,0)
    order by case pl.bucket when 'ORDER_NOW' then 1 when 'ORDER_7D' then 2 when 'ORDER_14D' then 3 else 4 end,
      pl.order_by nulls last, p.product_name
    limit 30
  )
  select jsonb_build_object('history_days',v_history,'target_days',v_target,'engine','purchase_planner',
    'item_count',count(*)::integer,'items',coalesce(jsonb_agg(to_jsonb(f)),'[]'::jsonb),'source_path','/purchasing/planner')
  into v_result from final f;
  return coalesce(v_result, jsonb_build_object('history_days',v_history,'target_days',v_target,'engine','purchase_planner',
    'item_count',0,'items','[]'::jsonb,'source_path','/purchasing/planner'));
end;
$function$;

revoke all on function public.ai_get_reorder_recommendations(uuid,text,integer,integer) from public, anon;
grant execute on function public.ai_get_reorder_recommendations(uuid,text,integer,integer) to authenticated;

create or replace function public.ai_get_purchase_order_draft(p_anchor_shop_id uuid, p_scope text, p_deliver_by date default null)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_deliver date;
  v_result jsonb;
begin
  v_deliver := least(greatest(coalesce(p_deliver_by, v_today), v_today), v_today + 60);
  with scope as (select * from public.ai_scope_shops(p_anchor_shop_id,p_scope)),
  plan as (
    select sc.shop_name, pl.*
    from scope sc cross join lateral public.purchase_plan_items_v1(sc.shop_id) pl
  ),
  lines as (
    select pl.shop_name, coalesce(pl.supplier_name,'No supplier set') supplier_name, p.product_name,
      pl.order_units units, pl.order_cases cases, pl.unit_cost,
      round(pl.order_units * pl.unit_cost, 2) line_cost, pl.order_by, pl.days_left,
      (pl.days_left is not null and pl.days_left < (v_deliver - v_today)) runs_out_before_delivery
    from plan pl
    join public.products p on p.id = pl.product_id and p.active = true
    where pl.order_units > 0 and pl.bucket in ('ORDER_NOW','ORDER_7D','ORDER_14D','LATER')
      and pl.order_by is not null and pl.order_by <= v_deliver
  ),
  suppliers as (
    select shop_name, supplier_name, count(*)::integer item_count, sum(units)::integer units, sum(cases)::integer cases,
      round(sum(line_cost),2) est_cost,
      jsonb_agg(jsonb_build_object('product',product_name,'units',units,'cases',cases,'unit_cost',unit_cost,
        'line_cost',line_cost,'order_by',order_by,'runs_out_before_delivery',runs_out_before_delivery)
        order by product_name) items
    from lines group by shop_name, supplier_name
  )
  select jsonb_build_object(
    'deliver_by', v_deliver, 'today', v_today, 'engine', 'purchase_planner', 'draft_only', true,
    'supplier_count', (select count(*) from suppliers),
    'item_count', (select count(*) from lines),
    'estimated_total', (select round(sum(line_cost),2) from lines),
    'missing_cost_items', (select count(*) from lines where unit_cost is null),
    'runs_out_before_delivery', (select coalesce(jsonb_agg(jsonb_build_object('product',product_name,'days_left',days_left) order by days_left),'[]'::jsonb) from lines where runs_out_before_delivery),
    'suppliers', (select coalesce(jsonb_agg(to_jsonb(s) order by s.shop_name, s.supplier_name),'[]'::jsonb) from suppliers s),
    'source_path', '/purchasing/planner',
    'note', 'Draft from the Purchase Planner. Nothing is ordered or sent. Open Purchase Planner to create the PO and share it with the supplier.'
  ) into v_result;
  return v_result;
end;
$function$;

revoke all on function public.ai_get_purchase_order_draft(uuid,text,date) from public, anon;
grant execute on function public.ai_get_purchase_order_draft(uuid,text,date) to authenticated;
