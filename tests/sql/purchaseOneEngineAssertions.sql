-- Run after 20261219190000_purchase_one_engine.sql. Every old screen must agree with the Purchase Planner.
do $$
declare
  shop_a uuid:='00000000-0000-0000-0000-0000000000a1';
  plan jsonb; it jsonb; r record; snap jsonb; n integer; v_id uuid;
begin
  perform set_config('wsp.test_shop',shop_a::text,false);
  perform set_config('wsp.test_role','ADMIN',false);
  plan:=public.predictive_purchase_plan_v1(60);
  select x into it from jsonb_array_elements(plan->'items') x where x->>'bucket'='ORDER_NOW' order by x->>'product_name' limit 1;
  assert it is not null, 'fixture needs an ORDER_NOW product';
  v_id:=(it->>'product_id')::uuid;

  -- Reorder suggestions use the planner quantity and rate.
  select * into r from public.reorder_suggestions(30,7) s where s.product_id=v_id;
  assert r.suggested_bottles>=(it->>'order_units')::integer, 'reorder qty '||r.suggested_bottles||' vs '||(it->>'order_units');
  assert r.avg_daily=round((it->>'forecast_daily')::numeric,2), 'reorder rate';

  -- Purchase Coach REORDER row matches the plan.
  select * into r from public.purchase_coach_v2(30) c where c.product_id=v_id;
  assert r.recommendation_type='REORDER' and r.recommended_quantity=(it->>'order_units')::integer and r.priority='HIGH', 'coach '||coalesce(r.recommendation_type,'none');

  -- Inventory health uses the planner's days left.
  select * into r from public.inventory_health(30,45) h where h.product_id=v_id;
  assert r.avg_daily=round((it->>'forecast_daily')::numeric,2), 'health rate';

  -- Smart Purchase Alerts: exactly the planner's ORDER_NOW list, same cases.
  select count(*) into n from public.purchase_alert_candidates_v1();
  assert n=(select count(*) from jsonb_array_elements(plan->'items') x where x->>'bucket'='ORDER_NOW'), 'alert count '||n;
  select * into r from public.purchase_alert_candidates_v1() c where c.product_id=v_id;
  assert r.recommended_cases=(it->>'order_cases')::integer, 'alert cases';

  insert into public.shop_settings(shop_id,smart_purchase_alerts_enabled) values(shop_a,true)
    on conflict (shop_id) do update set smart_purchase_alerts_enabled=true;
  snap:=public.purchase_alert_snapshot_v1(true);
  assert (snap->>'active_count')::integer=n and (snap->>'due_count')::integer=n, 'snapshot '||snap::text;
  snap:=public.purchase_alert_snapshot_v1(true);
  assert (snap->>'due_count')::integer=0, 'throttled for an hour';
  assert snap->>'engine'='purchase_planner', 'engine marker';

  -- Staff cannot read the alert list.
  perform set_config('wsp.test_role','CASHIER',false);
  begin perform public.purchase_alert_candidates_v1(); assert false, 'cashier blocked'; exception when others then null; end;
  perform set_config('wsp.test_role','ADMIN',false);
  assert not has_function_privilege('authenticated','public.purchase_plan_items_v1(uuid)','execute'), 'helper private';
  raise notice 'purchase one engine assertions passed';
end $$;
