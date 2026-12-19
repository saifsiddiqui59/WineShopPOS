-- Run after predictivePurchaseFixture.sql, the V1 and the V2 purchase planning migrations.
select set_config('wsp.test_shop','00000000-0000-0000-0000-0000000000a1',false), set_config('wsp.test_role','ADMIN',false);
do $$
declare
  t date:=(now() at time zone 'Asia/Kolkata')::date;
  plan jsonb; it jsonb; caught boolean; ev uuid; n integer;
  function_item jsonb;
begin
  perform public.set_supplier_lead_time_v1('00000000-0000-0000-0000-00000000005b',10);
  plan:=public.predictive_purchase_plan_v1(90);

  -- Steady 750: 120 stock, 6/day -> runs out day 20, arrive day 18, order day 14, 84 units = 7 cases.
  select x into it from jsonb_array_elements(plan->'items') x where x->>'product_name'='Steady 750';
  assert (it->>'forecast_daily')::numeric=6, 'steady forecast '||(it->>'forecast_daily');
  assert (it->>'stockout_date')::date=t+20, 'steady stockout '||(it->>'stockout_date');
  assert (it->>'expected_arrival')::date=t+18, 'steady arrival '||(it->>'expected_arrival');
  assert (it->>'order_by')::date=t+14, 'steady order_by '||(it->>'order_by');
  assert it->>'bucket'='ORDER_14D', 'steady bucket '||(it->>'bucket');
  assert (it->>'order_units')::integer=84 and (it->>'order_cases')::integer=7, 'steady qty '||(it->>'order_units');
  assert it->>'supplier_name'='Depot A' and (it->>'unit_cost')::numeric=490, 'steady supplier/cost uses landed cost';
  assert (it->>'estimated_cost')::numeric=84*490, 'steady cost';
  assert it->>'lead_source'='SHOP_DEFAULT', 'steady lead source';
  assert it->>'confidence'='MEDIUM', 'steady confidence '||(it->>'confidence');

  -- Fast 180: 10 stock, 5/day -> out on day 2, before a 4-day delivery: order now, short before arrival.
  select x into it from jsonb_array_elements(plan->'items') x where x->>'product_name'='Fast 180';
  assert it->>'bucket'='ORDER_NOW', 'fast bucket';
  assert (it->>'order_by')::date=t, 'fast order today';
  assert (it->>'expected_arrival')::date=t+4, 'fast arrival';
  assert (it->>'short_before_arrival')::integer=10, 'fast shortfall '||(it->>'short_before_arrival');
  -- need = 16 days * 5 = 80 units, 0 left at arrival -> 2 cases of 48
  assert (it->>'order_cases')::integer=2 and (it->>'order_units')::integer=96, 'fast qty '||(it->>'order_units');
  assert (it->>'unit_cost')::numeric=85, 'fast falls back to invoice price when landed cost is missing';
  assert position('before a 4-day delivery' in it->>'reason')>0, 'fast reason';

  -- Dead stock is AVOID with blocked value from product purchase price.
  select x into it from jsonb_array_elements(plan->'items') x where x->>'product_name'='Dead 1000';
  assert it->>'bucket'='AVOID' and (it->>'blocked_value')::numeric=45000, 'dead stock';
  assert it->>'cost_source'='PRODUCT_PURCHASE_PRICE', 'dead cost source';

  -- Draft PO units are subtracted: 84-24 = 60 -> 5 cases.
  select x into it from jsonb_array_elements(plan->'items') x where x->>'product_name'='Drafted 750';
  assert (it->>'pending_po_qty')::integer=24 and (it->>'order_units')::integer=60, 'drafted qty '||(it->>'order_units');
  assert position('already in a draft/approval PO' in it->>'reason')>0, 'drafted reason';

  -- Supplier lead 10: order by day 18-10 = 8.
  select x into it from jsonb_array_elements(plan->'items') x where x->>'product_name'='Slow Lead 750';
  assert (it->>'lead_days')::integer=10 and it->>'lead_source'='SUPPLIER_SETTING', 'slow lead';
  assert (it->>'order_by')::date=t+8 and it->>'bucket'='ORDER_14D', 'slow lead order_by '||(it->>'order_by');

  -- Quick snacks and other shops never appear.
  assert not exists(select 1 from jsonb_array_elements(plan->'items') x where x->>'product_name' in ('Snacks ₹10','Dry Beer','Festive Rum')), 'isolation/snacks';
  assert (plan->'summary'->>'order_now')::integer=1 and (plan->'summary'->>'order_14d')::integer=3 and (plan->'summary'->>'avoid')::integer=1, 'summary '||(plan->'summary')::text;
  assert (plan->'summary'->>'budget_14d')::numeric=84*490+96*85+60*390+84*300, 'budget '||(plan->'summary'->>'budget_14d');

  -- Settings: cover 7 days shrinks the order; invalid values refused.
  perform public.set_purchase_plan_settings_v1(4,2,7,1.5);
  select x into it from jsonb_array_elements(public.predictive_purchase_plan_v1(90)->'items') x where x->>'product_name'='Steady 750';
  assert (it->>'order_units')::integer=48, 'cover 7 qty '||(it->>'order_units'); -- 9 days*6=54-12=42 -> 4 cases
  perform public.set_purchase_plan_settings_v1(4,2,14,1.5);
  caught:=false; begin perform public.set_purchase_plan_settings_v1(0,2,14,1.5); exception when others then caught:=true; end;
  assert caught, 'lead 0 refused';

  -- Roles: manager reads, cannot change; cashier and no-profile users get nothing.
  perform set_config('wsp.test_role','MANAGER',false);
  plan:=public.predictive_purchase_plan_v1(90);
  caught:=false; begin perform public.set_purchase_plan_settings_v1(4,2,14,1.5); exception when others then caught:=true; end;
  assert caught, 'manager cannot change settings';
  caught:=false; begin perform public.seed_demand_calendar_v1(); exception when others then caught:=true; end;
  assert caught, 'manager cannot seed';
  perform set_config('wsp.test_role','CASHIER',false);
  caught:=false; begin perform public.predictive_purchase_plan_v1(90); exception when others then caught:=true; end;
  assert caught, 'cashier blocked';
  perform set_config('wsp.test_role','',false);
  caught:=false; begin perform public.predictive_purchase_plan_v1(90); exception when others then caught:=true; end;
  assert caught, 'no role blocked';
  perform set_config('wsp.test_role','ADMIN',false);

  -- Calendar seed is idempotent; past dates come only from the fixed history list (V2).
  n:=(public.seed_demand_calendar_v1()->>'added')::integer;
  assert n>0, 'seeded';
  assert (public.seed_demand_calendar_v1()->>'added')::integer=0, 'seed idempotent';
  assert not exists(select 1 from public.shop_demand_events e where e.start_date<t
    and not exists(select 1 from public.purchase_calendar_history_v2() h where h.event_key=e.event_key and h.d=e.start_date)), 'no past seeds';
  assert not exists(select 1 from public.shop_demand_events where event_type='DRY_DAY' and demand_level<>'NORMAL'), 'dry level';

  -- ---------------- Shop B: dry day ----------------
  perform set_config('wsp.test_shop','00000000-0000-0000-0000-0000000000b1',false);
  perform public.save_demand_event_v1(null,'Local election','DRY_DAY',t+5,t+5,null,'Collector order');
  assert (select demand_level from public.shop_demand_events where shop_id='00000000-0000-0000-0000-0000000000b1')='NORMAL', 'dry day defaults to the usual rush';
  select x into it from jsonb_array_elements(public.predictive_purchase_plan_v1(90)->'items') x where x->>'product_name'='Dry Beer';
  -- 3/day, eve x1.5, dry day 0: cum d4=16.5, d5=16.5, d6=19.5, d7=22.5>20 -> out day 7 (day 6 without the calendar).
  assert (it->>'stockout_date')::date=t+7, 'dry stockout '||(it->>'stockout_date');
  -- arrival day 5 is dry -> day 4; minus 4 lead -> today.
  assert (it->>'bucket')='ORDER_NOW' and (it->>'order_by')::date=t, 'dry order_by '||(it->>'order_by');
  assert position('Local election (dry day)' in it->>'reason')>0, 'dry reason '||(it->>'reason');
  -- Eve-of-dry-day stock-up: at x3.0 the eve alone sells 9, cum day 4 = 12+9 = 21 > 20.
  perform public.set_purchase_plan_settings_v1(4,2,14,3.0);
  select x into it from jsonb_array_elements(public.predictive_purchase_plan_v1(90)->'items') x where x->>'product_name'='Dry Beer';
  assert (it->>'stockout_date')::date=t+4, 'eve multiplier '||(it->>'stockout_date');
  perform public.set_purchase_plan_settings_v1(4,2,14,1.5);

  -- ---------------- Shop C: festival question ----------------
  perform set_config('wsp.test_shop','00000000-0000-0000-0000-0000000000c1',false);
  ev:=public.save_demand_event_v1(null,'Temple fair','LOCAL_EVENT',t+3,t+4,null,null);
  plan:=public.predictive_purchase_plan_v1(90);
  assert jsonb_array_length(plan->'owner_questions')=1, 'question asked';
  select x into it from jsonb_array_elements(plan->'items') x where x->>'product_name'='Festive Rum';
  assert (it->>'stockout_date')::date=t+20, 'unknown festival does not change forecast';
  assert position('demand not confirmed' in it->>'reason')>0, 'unknown flagged';
  -- other shop cannot answer it
  perform set_config('wsp.test_shop','00000000-0000-0000-0000-0000000000b1',false);
  caught:=false; begin perform public.answer_demand_event_v1(ev,'HIGH'); exception when others then caught:=true; end;
  assert caught, 'cross-shop answer refused';
  perform set_config('wsp.test_shop','00000000-0000-0000-0000-0000000000c1',false);
  caught:=false; begin perform public.answer_demand_event_v1(ev,'UNKNOWN'); exception when others then caught:=true; end;
  assert caught, 'answer must be a level';
  perform public.answer_demand_event_v1(ev,'HIGH');
  plan:=public.predictive_purchase_plan_v1(90);
  assert jsonb_array_length(plan->'owner_questions')=0, 'question cleared';
  select x into it from jsonb_array_elements(plan->'items') x where x->>'product_name'='Festive Rum';
  -- +0.6*6 on 2 days = 7.2 extra: 6*19+7.2=121.2>120 -> day 18
  assert (it->>'stockout_date')::date=t+18, 'high festival '||(it->>'stockout_date');
  perform public.answer_demand_event_v1(ev,'LOWER');
  select x into it from jsonb_array_elements(public.predictive_purchase_plan_v1(90)->'items') x where x->>'product_name'='Festive Rum';
  -- -0.2*6*2 = -2.4: 6*21-2.4=123.6>120 at day 20 (6*20-2.4=117.6) -> day 20
  assert (it->>'stockout_date')::date=t+20, 'lower festival '||(it->>'stockout_date');
  perform public.delete_demand_event_v1(ev);
  assert not exists(select 1 from public.shop_demand_events where id=ev), 'deleted';
  assert exists(select 1 from public.audit_log where action='DEMAND_EVENT_ANSWERED'), 'audited';
  raise notice 'predictive purchase assertions passed';
end $$;

-- Privileges: no direct table access, helpers not callable, anon has nothing.
do $$ begin
  assert not has_table_privilege('authenticated','public.shop_demand_events','select'), 'table select';
  assert not has_table_privilege('anon','public.shop_demand_events','select'), 'anon select';
  assert not has_function_privilege('authenticated','public.purchase_plan_require_role_v1(boolean)','execute'), 'helper exec';
  assert not has_function_privilege('authenticated','public.purchase_demand_multiplier_v1(text)','execute'), 'mult exec';
  assert not has_function_privilege('anon','public.predictive_purchase_plan_v1(integer)','execute'), 'anon plan';
  assert has_function_privilege('authenticated','public.predictive_purchase_plan_v1(integer)','execute'), 'auth plan';
  assert has_function_privilege('authenticated','public.answer_demand_event_v1(uuid,text)','execute'), 'auth answer';
  raise notice 'predictive purchase privilege assertions passed';
end $$;
