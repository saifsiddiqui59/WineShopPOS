select set_config('wsp.test_shop','00000000-0000-0000-0000-0000000000a1',false), set_config('wsp.test_role','ADMIN',false);
do $$
declare a uuid:='00000000-0000-0000-0000-00000000000a'; b uuid:='00000000-0000-0000-0000-00000000000b'; shopa uuid:='00000000-0000-0000-0000-0000000000a1'; s1 uuid; r record; n int; caught boolean;
begin
  -- Asha: 3 bills (one at 23:30 IST on 18 Dec = still 18 Dec), one void, one approved return
  insert into sales(id,shop_id,cashier_id,status,grand_total,discount,created_at) values (gen_random_uuid(),shopa,a,'COMPLETED',1000,50,'2026-12-18 05:00+00') returning id into s1;
  insert into sales(shop_id,cashier_id,status,grand_total,discount,created_at) values (shopa,a,'PARTIAL_RETURN',500,0,'2026-12-18 18:00+00'),
    (shopa,a,'COMPLETED',300,0,'2026-12-18 18:00+00'::timestamptz - interval '1 hour'),
    (shopa,a,'VOID',700,0,'2026-12-18 06:00+00'),
    (shopa,a,'COMPLETED',999,0,'2026-12-18 19:00+00'); -- 00:30 IST on 19 Dec: outside the 18 Dec range
  insert into sale_return_requests(shop_id,sale_id,status,total_refund,created_at,reviewed_at) values (shopa,s1,'APPROVED',200,'2026-12-18 07:00+00','2026-12-18 08:00+00'),(shopa,s1,'PENDING',90,'2026-12-18 07:00+00',null);
  insert into cashier_shifts(shop_id,cashier_id,status,cash_difference,business_date) values (shopa,a,'CLOSED',-150,'2026-12-18'),(shopa,a,'CLOSED',40,'2026-12-18'),(shopa,a,'OPEN',999,'2026-12-18');
  -- Bilal: only a shift; other shop's data must not appear
  insert into cashier_shifts(shop_id,cashier_id,status,cash_difference,business_date) values (shopa,b,'CLOSED',0,'2026-12-18');
  insert into sales(shop_id,cashier_id,status,grand_total,created_at) values ('00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-00000000000c','COMPLETED',5000,'2026-12-18 05:00+00');

  select * into r from owner_staff_performance_v1('2026-12-18','2026-12-18') where cashier_id=a;
  assert r.bills=3 and r.gross_sales=1800 and r.returns_value=200 and r.net_sales=1600 and r.avg_bill=600 and r.discounts=50, row_to_json(r)::text;
  assert r.void_bills=1 and r.void_value=700 and r.shifts_closed=2 and r.cash_difference=-110 and r.worst_cash_difference=-150, row_to_json(r)::text;
  select * into r from owner_staff_performance_v1('2026-12-18','2026-12-18') where cashier_id=b;
  assert r.bills=0 and r.shifts_closed=1 and r.net_sales=0, row_to_json(r)::text;
  select count(*) into n from owner_staff_performance_v1('2026-12-18','2026-12-18'); assert n=2, 'other shop leaked';
  perform set_config('wsp.test_role','MANAGER',false);
  caught:=false; begin perform owner_staff_performance_v1('2026-12-18','2026-12-18'); exception when others then caught:=true; end; assert caught,'manager allowed';
  perform set_config('wsp.test_role','ADMIN',false);
  caught:=false; begin perform owner_staff_performance_v1('2026-12-19','2026-12-18'); exception when others then caught:=true; end; assert caught,'bad range';
  assert not has_function_privilege('anon','public.owner_staff_performance_v1(date,date)','EXECUTE');
end $$;
select 'STAFF PERFORMANCE SQL TESTS PASS' as result;
