-- Run after all earlier purchase assertions and 20261219130000_purchase_plan_stockout_correction.sql.
do $$
declare
  t date:=(now() at time zone 'Asia/Kolkata')::date;
  shop_a uuid:='00000000-0000-0000-0000-0000000000a1';
  v_p uuid; v_q uuid; v_sale uuid; k integer; it jsonb;
begin
  perform set_config('wsp.test_shop',shop_a::text,false);
  perform set_config('wsp.test_role','ADMIN',false);

  -- Sold Out: 6/day for days t-29..t-15, then empty shelf for 15 days. Stock now 0.
  insert into public.products(shop_id,product_name,purchase_price,units_per_case) values(shop_a,'Sold Out',200,12) returning id into v_p;
  insert into public.inventory(shop_id,product_id,quantity) values(shop_a,v_p,0);
  for k in 15..29 loop
    insert into public.sales(shop_id,created_at) values(shop_a,((t-k)::timestamp+interval '14 hours') at time zone 'Asia/Kolkata') returning id into v_sale;
    insert into public.sale_items(shop_id,sale_id,product_id,quantity) values(shop_a,v_sale,v_p,6);
  end loop;
  select x into it from jsonb_array_elements(public.predictive_purchase_plan_v1(90)->'items') x where x->>'product_name'='Sold Out';
  -- 90 sold over 15 in-stock days = 6/day (without the correction it was 2.1/day).
  assert (it->>'forecast_daily')::numeric=6, 'sold out forecast '||(it->>'forecast_daily');
  assert (it->>'out_of_stock_days_30')::integer=15, 'oos days '||(it->>'out_of_stock_days_30');
  assert it->>'bucket'='ORDER_NOW', 'sold out must be ordered now: '||(it->>'bucket');
  assert position('out of stock 15 of the last 30 days' in it->>'reason')>0, 'reason '||(it->>'reason');

  -- Restocked: same sales, but 100 received on t-14 and stock 100 now -> never out of stock, so slow days are real demand.
  insert into public.products(shop_id,product_name,purchase_price,units_per_case) values(shop_a,'Restocked',200,12) returning id into v_q;
  insert into public.inventory(shop_id,product_id,quantity) values(shop_a,v_q,100);
  insert into public.inventory_receipt_lots(shop_id,product_id,received_at,received_quantity) values(shop_a,v_q,((t-14)::timestamp+interval '9 hours') at time zone 'Asia/Kolkata',100);
  for k in 15..29 loop
    insert into public.sales(shop_id,created_at) values(shop_a,((t-k)::timestamp+interval '14 hours') at time zone 'Asia/Kolkata') returning id into v_sale;
    insert into public.sale_items(shop_id,sale_id,product_id,quantity) values(shop_a,v_sale,v_q,6);
  end loop;
  -- rebuilt end-of-day stock on t-15 = 100 - 100 = 0 but it sold that day; from t-14 on it holds 100: zero days are real demand.
  select x into it from jsonb_array_elements(public.predictive_purchase_plan_v1(90)->'items') x where x->>'product_name'='Restocked';
  assert (it->>'out_of_stock_days_30')::integer=0, 'restocked oos '||(it->>'out_of_stock_days_30');
  assert (it->>'forecast_daily')::numeric=2.1, 'restocked forecast '||(it->>'forecast_daily');

  -- A nightly snapshot saying the shelf had stock overrides the rebuilt estimate.
  -- Snapshot dated D is taken just before midnight of D-1: rows t-14..t-8 cover the ends of t-15..t-9,
  -- so t-14..t-9 were on the shelf and only t-8..t (9 days) stay out of stock.
  insert into public.purchase_forecast_snapshots(shop_id,snapshot_date,product_id,forecast_units,stock,bucket)
    select shop_a,d::date,v_p,0,24,'OK' from generate_series(t-14,t-8,interval '1 day') d
    on conflict (shop_id,snapshot_date,product_id) do update set stock=24;
  select x into it from jsonb_array_elements(public.predictive_purchase_plan_v1(90)->'items') x where x->>'product_name'='Sold Out';
  assert (it->>'out_of_stock_days_30')::integer=9, 'snapshot override '||(it->>'out_of_stock_days_30');

  -- Steady products are unchanged.
  select x into it from jsonb_array_elements(public.predictive_purchase_plan_v1(90)->'items') x where x->>'product_name'='Steady 750';
  assert (it->>'forecast_daily')::numeric=6 and (it->>'out_of_stock_days_30')::integer=0, 'steady unchanged';
  update public.products set active=false where id in (v_p,v_q);
  raise notice 'purchase stockout correction assertions passed';
end $$;
