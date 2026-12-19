-- Run after the V2 assertions and 20261219110000_purchase_plan_need_vs_stock.sql.
do $$
declare plan jsonb; it jsonb; s jsonb;
begin
  perform set_config('wsp.test_shop','00000000-0000-0000-0000-0000000000a1',false);
  perform set_config('wsp.test_role','ADMIN',false);
  plan:=public.predictive_purchase_plan_v1(90);
  s:=plan->'summary';
  -- Steady 750: 120 in stock, 6/day -> needs 84 in 14 days, nothing short.
  select x into it from jsonb_array_elements(plan->'items') x where x->>'product_name'='Steady 750';
  assert (it->>'forecast_14d')::numeric=84 and (it->>'short_14d')::integer=0, 'steady 14d '||it::text;
  assert (it->>'stock_value')::numeric=120*490, 'steady stock value';
  -- Fast 180: 10 in stock, 5/day -> needs 70, short 60, at 85 = 5100.
  select x into it from jsonb_array_elements(plan->'items') x where x->>'product_name'='Fast 180';
  assert (it->>'forecast_14d')::numeric=70 and (it->>'short_14d')::integer=60, 'fast 14d '||it::text;
  -- Drafted 750: like Steady but a 24-unit draft PO counts.
  select x into it from jsonb_array_elements(plan->'items') x where x->>'product_name'='Drafted 750';
  assert (it->>'short_14d')::integer=0, 'drafted short';
  -- Dead stock: no need.
  select x into it from jsonb_array_elements(plan->'items') x where x->>'product_name'='Dead 1000';
  assert (it->>'forecast_14d')::numeric=0 and (it->>'short_14d')::integer=0, 'dead';
  assert (s->>'short_14d_products')::integer=1 and (s->>'short_14d_units')::numeric=60 and (s->>'short_14d_cost')::numeric=5100, 'summary short '||s::text;
  assert (s->>'stock_units')::numeric=(select sum((x->>'current_stock')::numeric) from jsonb_array_elements(plan->'items') x), 'summary stock';
  assert (s->>'need_14d_units')::numeric>0 and (s->>'stock_value')::numeric>0, 'summary need/value';
  assert not has_function_privilege('authenticated','public.purchase_plan_core_v2(uuid,integer)','execute'), 'core still private';
  raise notice 'purchase need vs stock assertions passed';
end $$;
