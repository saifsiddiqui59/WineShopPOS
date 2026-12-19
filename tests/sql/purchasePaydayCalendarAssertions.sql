-- Run after all earlier purchase assertions and 20261219150000_purchase_plan_payday_calendar.sql.
do $$
declare
  t date:=(now() at time zone 'Asia/Kolkata')::date;
  shop_c uuid:='00000000-0000-0000-0000-0000000000c3';
  v_p uuid; v_sale uuid; k integer; d date; plan jsonb; pay jsonb; n integer;
begin
  -- A shop with no history is neutral (learning).
  insert into public.shops(id,name) values(shop_c,'Payday Shop') on conflict do nothing;
  pay:=public.purchase_payday_uplift_v2(shop_c);
  assert pay->>'status'='LEARNING' and (pay->>'payday_multiplier')::numeric=1, 'no history neutral '||pay::text;

  -- 70 days of sales: 12/day on the 1st-5th, 4/day on other days.
  insert into public.products(shop_id,product_name,purchase_price,units_per_case) values(shop_c,'Payday Beer',100,24) returning id into v_p;
  insert into public.inventory(shop_id,product_id,quantity) values(shop_c,v_p,200);
  for k in 1..70 loop
    d:=t-k;
    insert into public.sales(shop_id,created_at) values(shop_c,(d::timestamp+interval '14 hours') at time zone 'Asia/Kolkata') returning id into v_sale;
    insert into public.sale_items(shop_id,sale_id,product_id,quantity) values(shop_c,v_sale,v_p,case when extract(day from d)<=5 then 12 else 4 end);
  end loop;
  pay:=public.purchase_payday_uplift_v2(shop_c);
  assert pay->>'status'='LEARNED', 'learned '||pay::text;
  assert (pay->>'payday_multiplier')::numeric=1.5, 'capped at 1.5 '||pay::text;
  assert (pay->>'other_multiplier')::numeric between 0.85 and 0.95, 'other days scaled down '||pay::text;

  perform set_config('wsp.test_shop',shop_c::text,false);
  perform set_config('wsp.test_role','ADMIN',false);
  plan:=public.predictive_purchase_plan_v1(90);
  assert (plan->'settings'->>'payday_multiplier')::numeric=1.5, 'plan uses payday '||(plan->'settings')::text;
  assert plan->'settings'->>'payday_status'='LEARNED', 'plan payday status';

  -- A flat seller shows no payday effect.
  update public.sale_items set quantity=6 where shop_id=shop_c;
  pay:=public.purchase_payday_uplift_v2(shop_c);
  assert pay->>'status'='NO_EFFECT' and (pay->>'payday_multiplier')::numeric=1, 'flat seller '||pay::text;

  -- Calendar: Navratri, IPL and Ganpati visarjan are seeded (multi-day events keep their end date).
  perform public.seed_demand_calendar_v1();
  if t<=date '2027-09-30' then
    select count(*) into n from public.shop_demand_events where shop_id=shop_c and event_key='navratri' and start_date=date '2027-09-30' and end_date=date '2027-10-08';
    assert n=1, 'navratri seeded';
    select count(*) into n from public.shop_demand_events where shop_id=shop_c and event_key='anant_chaturdashi';
    assert n=1, 'visarjan seeded';
  end if;
  if t<=date '2027-03-27' then
    select count(*) into n from public.shop_demand_events where shop_id=shop_c and event_key in ('ipl_league','ipl_final') and event_type='LOCAL_EVENT';
    assert n=3, 'ipl seeded '||n;
  end if;
  assert (public.seed_demand_calendar_v1()->>'added')::integer=0, 'seed still idempotent';
  raise notice 'purchase payday and calendar assertions passed';
end $$;
