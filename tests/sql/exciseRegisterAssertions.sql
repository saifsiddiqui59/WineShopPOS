select set_config('wsp.test_shop','00000000-0000-0000-0000-0000000000a1',false), set_config('wsp.test_role','MANAGER',false);
do $$
declare s uuid:='00000000-0000-0000-0000-0000000000a1'; kf uuid:='00000000-0000-0000-0000-0000000000f1'; bud uuid:='00000000-0000-0000-0000-0000000000f2';
  idle uuid:='00000000-0000-0000-0000-0000000000f3'; snack uuid:='00000000-0000-0000-0000-0000000000f4'; pu uuid:='00000000-0000-0000-0000-0000000000e1'; r record; n int; caught boolean;
begin
  insert into products values (kf,s,'Kingfisher Strong','Kingfisher',650,true,null),(bud,s,'Budweiser','Budweiser',500,true,null),(idle,s,'Tuborg','Tuborg',650,true,null),(snack,s,'Snacks Rs10',null,1,true,10);
  insert into inventory values (s,kf,40),(s,bud,24),(s,idle,12),(s,snack,0);
  insert into purchases values (pu,s,'PUR-7','INV-552');
  -- Kingfisher: 10 before the range; +48 on 17 Dec; sales 3 on 17 Dec (one at 23:50 IST), 15 on 18 Dec; adjustment -0 none; count adjustment +0
  insert into stock_movements(shop_id,product_id,movement_type,quantity_change,quantity_before,quantity_after,reference_type,reference_id,created_at) values
   (s,kf,'PURCHASE',10,0,10,'PURCHASE',pu,'2026-12-10 05:00+00'),
   (s,kf,'PURCHASE',48,10,58,'PURCHASE',pu,'2026-12-17 04:00+00'),
   (s,kf,'SALE',-2,58,56,'SALE',null,'2026-12-17 10:00+00'),
   (s,kf,'SALE',-1,56,55,'SALE',null,'2026-12-17 18:20+00'),
   (s,kf,'SALE',-15,55,40,'SALE',null,'2026-12-18 08:00+00'),
   (s,bud,'PURCHASE',24,0,24,'PURCHASE',pu,'2026-12-18 05:00+00'),
   (s,bud,'ADJUSTMENT',-1,24,23,'ADJUSTMENT',null,'2026-12-18 09:00+00'),
   (s,bud,'RETURN',1,23,24,'SALE_RETURN',null,'2026-12-18 10:00+00');
  -- Summary for 17-18 Dec
  select * into r from excise_stock_register_v1('2026-12-17','2026-12-18') where product_id=kf;
  assert r.business_date is null and r.opening=10 and r.receipts=48 and r.sales=18 and r.other=0 and r.closing=40, row_to_json(r)::text;
  assert r.receipt_refs='INV-552' and r.sales_bulk_litres=11.7 and r.closing_bulk_litres=26, row_to_json(r)::text;
  select * into r from excise_stock_register_v1('2026-12-17','2026-12-18') where product_id=bud;
  assert r.opening=0 and r.receipts=24 and r.sales=0 and r.other=0 and r.closing=24, 'adjustment -1 and return +1 net to zero: '||row_to_json(r)::text;
  select * into r from excise_stock_register_v1('2026-12-17','2026-12-18') where product_id=idle;
  assert r.opening=12 and r.closing=12 and r.receipts=0, 'product with no movements uses current stock';
  select count(*) into n from excise_stock_register_v1('2026-12-17','2026-12-18') where product_id=snack; assert n=0, 'system snack rows excluded';
  -- Daily mode: Kingfisher on 17 Dec (23:50 IST sale stays on 17 Dec) and 18 Dec
  select * into r from excise_stock_register_v1('2026-12-17','2026-12-18',true) where product_id=kf and business_date='2026-12-17';
  assert r.opening=10 and r.receipts=48 and r.sales=3 and r.closing=55, row_to_json(r)::text;
  select * into r from excise_stock_register_v1('2026-12-17','2026-12-18',true) where product_id=kf and business_date='2026-12-18';
  assert r.opening=55 and r.sales=15 and r.closing=40 and r.receipt_refs='', row_to_json(r)::text;
  select * into r from excise_stock_register_v1('2026-12-17','2026-12-18',true) where product_id=bud;
  assert r.other=0 and r.closing=24, row_to_json(r)::text;
  select count(*) into n from excise_stock_register_v1('2026-12-17','2026-12-18',true) where product_id=idle; assert n=0, 'daily mode lists only days with movement';
  -- product first stocked after the period: opening and closing for an earlier period are its pre-movement stock (0), not today's stock
  insert into products values ('00000000-0000-0000-0000-0000000000f5',s,'Late Lager','Late',330,true,null);
  insert into inventory values (s,'00000000-0000-0000-0000-0000000000f5',30);
  insert into stock_movements(shop_id,product_id,movement_type,quantity_change,quantity_before,quantity_after,reference_type,reference_id,created_at)
    values (s,'00000000-0000-0000-0000-0000000000f5','PURCHASE',30,0,30,'PURCHASE',pu,'2026-12-18 05:00+00');
  select * into r from excise_stock_register_v1('2026-12-01','2026-12-10') where product_id='00000000-0000-0000-0000-0000000000f5';
  assert r.opening=0 and r.closing=0 and r.other=0, 'late product: '||row_to_json(r)::text;
  -- every row balances
  select count(*) into n from excise_stock_register_v1('2026-12-01','2026-12-18',true) where opening+receipts-sales+other<>closing; assert n=0;
  perform set_config('wsp.test_role','CASHIER',false);
  caught:=false; begin perform excise_stock_register_v1('2026-12-17','2026-12-18'); exception when others then caught:=true; end; assert caught,'cashier allowed';
  assert not has_function_privilege('anon','public.excise_stock_register_v1(date,date,boolean)','EXECUTE');
end $$;
select 'EXCISE REGISTER SQL TESTS PASS' as result;
