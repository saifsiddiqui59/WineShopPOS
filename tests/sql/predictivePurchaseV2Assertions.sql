-- Run after predictivePurchaseAssertions.sql (fixture + V1 + V2 migrations).
do $$
declare
  t date:=(now() at time zone 'Asia/Kolkata')::date;
  shop_a uuid:='00000000-0000-0000-0000-0000000000a1';
  shop_b uuid:='00000000-0000-0000-0000-0000000000b1';
  shop_c uuid:='00000000-0000-0000-0000-0000000000c1';
  plan jsonb; it jsonb; q jsonb; acc jsonb; caught boolean; ev uuid; v_sale uuid; v_req uuid; v_hot uuid; k integer;
begin
  perform set_config('wsp.test_shop',shop_a::text,false);
  perform set_config('wsp.test_role','ADMIN',false);
  assert public.predictive_purchase_plan_v1(90)->>'engine'='v2', 'wrapper uses the v2 engine';

  -- ---------------- Returns come out of demand ----------------
  -- Steady 750 sells 6/day for 30 days. 12 approved returns today: u7=30, u30=u90=168.
  -- 0.3*30/7 + 0.4*168/30 + 0.3*168/30 = 5.21. A pending return must not count.
  insert into public.sale_return_requests(shop_id,status,reviewed_at) values(shop_a,'APPROVED',now()) returning id into v_req;
  insert into public.sale_return_items(shop_id,return_request_id,product_id,quantity) values(shop_a,v_req,'00000000-0000-0000-0000-0000000000f1',12);
  insert into public.sale_return_requests(id,shop_id,status) values('00000000-0000-0000-0000-0000000000c9',shop_a,'PENDING');
  insert into public.sale_return_items(shop_id,return_request_id,product_id,quantity) values(shop_a,'00000000-0000-0000-0000-0000000000c9','00000000-0000-0000-0000-0000000000f1',100);
  select x into it from jsonb_array_elements(public.predictive_purchase_plan_v1(90)->'items') x where x->>'product_name'='Steady 750';
  assert (it->>'forecast_daily')::numeric=5.21, 'returns netted '||(it->>'forecast_daily');
  assert (it->>'sold_7d')::numeric=30, 'sold_7d net of returns '||(it->>'sold_7d');
  delete from public.sale_return_items; delete from public.sale_return_requests;

  -- ---------------- Next-day forecast ----------------
  select x into it from jsonb_array_elements(public.predictive_purchase_plan_v1(90)->'items') x where x->>'product_name'='Steady 750';
  assert (it->>'forecast_daily')::numeric=6 and (it->>'forecast_next_day')::numeric=6 and (it->>'recent_daily')::numeric=6, 'steady next day';

  -- ---------------- Fast seller is not "hold" ----------------
  -- 560 in stock, sold only in the last 7 days at 10/day. Blended 4.63/day says 121 days (hold);
  -- this week's pace says 56 days, so it is not overstock.
  insert into public.products(shop_id,product_name,purchase_price,units_per_case) values(shop_a,'Hot Seller',100,12) returning id into v_hot;
  insert into public.inventory(shop_id,product_id,quantity) values(shop_a,v_hot,560);
  for k in 0..6 loop
    insert into public.sales(shop_id,created_at) values(shop_a,((t-k)::timestamp+interval '13 hours') at time zone 'Asia/Kolkata') returning id into v_sale;
    insert into public.sale_items(shop_id,sale_id,product_id,quantity) values(shop_a,v_sale,v_hot,10);
  end loop;
  select x into it from jsonb_array_elements(public.predictive_purchase_plan_v1(90)->'items') x where x->>'product_name'='Hot Seller';
  assert (it->>'recent_daily')::numeric=10, 'hot recent '||(it->>'recent_daily');
  assert (it->>'forecast_daily')::numeric=4.63, 'hot blended '||(it->>'forecast_daily');
  assert it->>'bucket'='OK', 'fast seller not held: '||(it->>'bucket');
  update public.inventory set quantity=700 where product_id=v_hot;   -- 70 days even at 10/day
  select x into it from jsonb_array_elements(public.predictive_purchase_plan_v1(90)->'items') x where x->>'product_name'='Hot Seller';
  assert it->>'bucket'='AVOID', 'real overstock still held: '||(it->>'bucket');
  update public.products set active=false where id=v_hot;

  -- ---------------- Forecast accuracy ----------------
  insert into public.purchase_forecast_snapshots(shop_id,snapshot_date,product_id,forecast_units,stock,bucket) values
    (shop_a,t-1,'00000000-0000-0000-0000-0000000000f1',6,120,'ORDER_14D'),
    (shop_a,t-1,'00000000-0000-0000-0000-0000000000f2',10,10,'ORDER_NOW');
  acc:=public.purchase_forecast_accuracy_v2(28);
  -- actual t-1: Steady 6, Fast 5. |0|+|5| over 11 sold.
  assert (acc->>'days_tracked')::integer=1 and (acc->>'products')::integer=2, 'acc counts '||acc::text;
  assert (acc->>'actual_units')::numeric=11 and (acc->>'forecast_units')::numeric=16, 'acc units';
  assert (acc->>'wape')::numeric=0.455 and (acc->>'accuracy_pct')::numeric=54.5 and (acc->>'bias_pct')::numeric=45.5, 'acc metrics '||acc::text;
  assert acc->'worst_products'->0->>'product_name'='Fast 180' and jsonb_array_length(acc->'worst_products')=1, 'worst product';
  assert jsonb_array_length(acc->'by_day')=1, 'by day';
  -- snapshot for tomorrow exists from the migration run, and a re-run upserts
  assert exists(select 1 from public.purchase_forecast_snapshots where shop_id=shop_a and snapshot_date=t+1), 'migration snapshot';
  perform public.snapshot_purchase_forecasts_v2();
  assert (select count(*) from public.purchase_forecast_snapshots where shop_id=shop_a and snapshot_date=t+1
          and product_id='00000000-0000-0000-0000-0000000000f1')=1, 'snapshot upsert';
  perform set_config('wsp.test_role','MANAGER',false);
  perform public.purchase_forecast_accuracy_v2(28);
  perform set_config('wsp.test_role','CASHIER',false);
  caught:=false; begin perform public.purchase_forecast_accuracy_v2(28); exception when others then caught:=true; end;
  assert caught, 'cashier cannot read accuracy';
  perform set_config('wsp.test_role','ADMIN',false);

  -- ---------------- Dry day rush set per dry day (Shop B) ----------------
  perform set_config('wsp.test_shop',shop_b::text,false);
  select id into ev from public.shop_demand_events where shop_id=shop_b and title='Local election';
  -- big rush: eve x2.4 sells 7.2 -> day 4 = 19.2, day 5 dry, day 6 = 22.2 > 20
  perform public.save_demand_event_v1(ev,'Local election','DRY_DAY',t+5,t+5,'HIGH','Collector order');
  assert (select demand_level from public.shop_demand_events where id=ev)='HIGH', 'dry rush stored';
  select x into it from jsonb_array_elements(public.predictive_purchase_plan_v1(90)->'items') x where x->>'product_name'='Dry Beer';
  assert (it->>'stockout_date')::date=t+6, 'big rush '||(it->>'stockout_date');
  -- no rush: day 4 = 15, day 6 = 18, day 7 = 21
  perform public.save_demand_event_v1(ev,'Local election','DRY_DAY',t+5,t+5,'LOWER',null);
  select x into it from jsonb_array_elements(public.predictive_purchase_plan_v1(90)->'items') x where x->>'product_name'='Dry Beer';
  assert (it->>'stockout_date')::date=t+7, 'no rush '||(it->>'stockout_date');
  -- edit moves the date
  perform public.save_demand_event_v1(ev,'Local election','DRY_DAY',t+8,t+8,'NORMAL',null);
  assert (select start_date from public.shop_demand_events where id=ev)=t+8, 'edit date';

  -- learned dry eve: past dry day at t-3, the day before sold 9 against a usual 3
  assert (public.predictive_purchase_plan_v1(90)->'settings'->>'learned_dry_eve_samples')::integer=0, 'no learning yet';
  insert into public.shop_demand_events(shop_id,event_key,title,event_type,start_date,end_date,demand_level,source)
    values(shop_b,'past_dry','Past dry','DRY_DAY',t-3,t-3,'NORMAL','OWNER');
  insert into public.sales(shop_id,created_at) values(shop_b,((t-4)::timestamp+interval '15 hours') at time zone 'Asia/Kolkata') returning id into v_sale;
  insert into public.sale_items(shop_id,sale_id,product_id,quantity) values(shop_b,v_sale,'00000000-0000-0000-0000-0000000000f7',6);
  plan:=public.predictive_purchase_plan_v1(90);
  assert (plan->'settings'->>'learned_dry_eve_multiplier')::numeric=3 and (plan->'settings'->>'learned_dry_eve_samples')::integer=1,
    'learned eve '||(plan->'settings')::text;

  -- ---------------- Festival answer suggested from last time (Shop C) ----------------
  perform set_config('wsp.test_shop',shop_c::text,false);
  insert into public.shop_demand_events(shop_id,event_key,title,event_type,start_date,end_date,demand_level,source)
    values(shop_c,'big_mela','Big Mela','FESTIVAL',t-5,t-5,'UNKNOWN','OWNER');
  insert into public.sales(shop_id,created_at) values(shop_c,((t-5)::timestamp+interval '15 hours') at time zone 'Asia/Kolkata') returning id into v_sale;
  insert into public.sale_items(shop_id,sale_id,product_id,quantity) values(shop_c,v_sale,'00000000-0000-0000-0000-0000000000f8',12);
  perform public.save_demand_event_v1(null,'Big Mela','FESTIVAL',t+10,t+10,null,null);
  plan:=public.predictive_purchase_plan_v1(90);
  select x into q from jsonb_array_elements(plan->'owner_questions') x where x->>'title'='Big Mela';
  -- 18 sold on the day vs 6/day before -> 3.0x -> HIGH
  assert q->>'suggested_level'='HIGH' and (q->>'suggestion_ratio')::numeric=3, 'suggestion '||q::text;
  assert (q->>'suggestion_year')::integer=extract(year from t-5)::integer, 'suggestion year';
  -- the past event itself is never asked about
  assert (select count(*) from jsonb_array_elements(plan->'owner_questions') x where x->>'title'='Big Mela')=1, 'past not asked';
  -- an event with no history gets no suggestion
  perform public.save_demand_event_v1(null,'New Fair','LOCAL_EVENT',t+12,t+12,null,null);
  select x into q from jsonb_array_elements(public.predictive_purchase_plan_v1(90)->'owner_questions') x where x->>'title'='New Fair';
  assert q ? 'suggested_level' and q->>'suggested_level' is null, 'no history no suggestion';

  raise notice 'predictive purchase V2 assertions passed';
end $$;

do $$ begin
  assert not has_table_privilege('authenticated','public.purchase_forecast_snapshots','select'), 'snapshot table';
  assert not has_table_privilege('anon','public.purchase_forecast_snapshots','select'), 'snapshot table anon';
  assert not has_function_privilege('authenticated','public.purchase_plan_core_v2(uuid,integer)','execute'), 'core';
  assert not has_function_privilege('authenticated','public.snapshot_purchase_forecasts_v2()','execute'), 'snapshot fn';
  assert not has_function_privilege('authenticated','public.purchase_shop_units_v2(uuid,date,date)','execute'), 'units fn';
  assert not has_function_privilege('authenticated','public.purchase_event_uplift_v2(uuid,text,date)','execute'), 'uplift fn';
  assert not has_function_privilege('authenticated','public.purchase_learned_dry_eve_v2(uuid)','execute'), 'eve fn';
  assert not has_function_privilege('authenticated','public.purchase_calendar_history_v2()','execute'), 'history fn';
  assert not has_function_privilege('anon','public.purchase_forecast_accuracy_v2(integer)','execute'), 'anon accuracy';
  assert has_function_privilege('authenticated','public.purchase_forecast_accuracy_v2(integer)','execute'), 'auth accuracy';
  assert has_function_privilege('authenticated','public.predictive_purchase_plan_v1(integer)','execute'), 'auth plan';
  assert has_function_privilege('authenticated','public.save_demand_event_v1(uuid,text,text,date,date,text,text)','execute'), 'auth save';
  raise notice 'predictive purchase V2 privilege assertions passed';
end $$;
