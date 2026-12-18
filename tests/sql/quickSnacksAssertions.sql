-- Run after the actual candidate migration in the isolated fixture database.
select set_config('wsp.test_shop','00000000-0000-0000-0000-000000000010',false);
insert into public.cashier_shifts(shop_id,cashier_id,status,business_date,opened_at) values(public.assert_shop_access(),auth.uid(),'OPEN',(now() at time zone 'Asia/Kolkata')::date,now()-interval '1 hour');
do $$
declare s uuid:=public.assert_shop_access(); snack10 uuid; snack15 uuid; normal uuid:='00000000-0000-0000-0000-000000000020'; sale uuid; offsale uuid; req uuid; payload jsonb; result jsonb; caught boolean;
begin
  select id into strict snack10 from products where shop_id=s and quick_snack_price=10;
  select id into strict snack15 from products where shop_id=s and quick_snack_price=15;
  perform ensure_quick_snacks_v1();
  if (select count(*) from products where shop_id=s and quick_snack_price is not null)<>2 then raise exception 'default setup is not idempotent'; end if;
  if exists(select 1 from products where quick_snack_price=5) then raise exception '₹5 must not be seeded'; end if;
  payload:=jsonb_build_array(jsonb_build_object('product_id',normal,'quantity',2,'unit_price',100),jsonb_build_object('product_id',snack10,'quantity',2,'unit_price',10),jsonb_build_object('product_id',snack15,'quantity',1,'unit_price',15));
  sale:=complete_sale_v3(payload,'CASH',0);
  if (select grand_total from sales where id=sale)<>235 or (select amount from payments where sale_id=sale and payment_type='PAYMENT')<>235 then raise exception 'mixed bill economics incorrect'; end if;
  if (select quantity from inventory where product_id=normal)<>8 then raise exception 'normal stock not deducted'; end if;
  if (select count(*) from sale_items where sale_id=sale)<>3 then raise exception 'snacks missing from receipt lines'; end if;
  if exists(select 1 from inventory where product_id in(snack10,snack15)) or exists(select 1 from stock_movements where product_id in(snack10,snack15)) then raise exception 'snack stock invented'; end if;
  perform void_sale(sale,'fixture void','CASH');
  if (select quantity from inventory where product_id=normal)<>10 or (select amount from payments where sale_id=sale and payment_type='REFUND')<>235 then raise exception 'mixed void incorrect'; end if;
  result:=sync_offline_sale_v2(gen_random_uuid(),1,gen_random_uuid(),now(),jsonb_build_array(jsonb_build_object('product_id',snack10,'quantity',3,'unit_price',10)),'CASH');
  offsale:=(result->>'sale_id')::uuid;
  if (select grand_total from sales where id=offsale)<>30 or (result->>'reconciliation_required')::boolean then raise exception 'offline snack economics or reconciliation incorrect'; end if;
  insert into sale_return_requests(shop_id,sale_id,status,refund_method,total_refund) values(s,offsale,'PENDING','CASH',30) returning id into req;
  insert into sale_return_items values(req,snack10,3);
  perform approve_return_request(req);
  if (select amount from payments where sale_id=offsale and payment_type='REFUND')<>30 then raise exception 'snack return refund incorrect'; end if;
  if exists(select 1 from inventory where product_id in(snack10,snack15)) or exists(select 1 from stock_movements where product_id in(snack10,snack15)) then raise exception 'return or offline snack stock invented'; end if;
  caught:=false;
  begin
    perform complete_sale_v3(jsonb_build_array(jsonb_build_object('product_id',snack10,'quantity',1,'unit_price',5)),'CASH',0);
  exception when others then
    if sqlerrm not like '%Quick snack price is fixed%' then raise; end if;
    caught:=true;
  end;
  if not caught then raise exception 'price override accepted'; end if;
  caught:=false;
  begin
    perform complete_sale_v3(jsonb_build_array(jsonb_build_object('product_id',normal,'quantity',99,'unit_price',100)),'CASH',0);
  exception when others then
    if sqlerrm not like '%Insufficient stock%' then raise; end if;
    caught:=true;
  end;
  if not caught then raise exception 'tracked stock shortage accepted'; end if;
  caught:=false;
  begin
    insert into inventory(shop_id,product_id,quantity) values(s,snack15,1);
  exception when others then
    if sqlerrm not like '%Quick snacks do not have physical inventory%' then raise; end if;
    caught:=true;
  end;
  if not caught then raise exception 'direct inventory insert accepted'; end if;
  raise notice 'PASS: default setup, mixed sale, normal stock, void, offline sync, return, fixed price and stock guard';
end;
$$;
