-- F03 snack purchase cost. Run after 20261218210000_snack_purchase_cost_integration.sql
-- in the same disposable fixture database. No hosted credentials or production rows.
select set_config('wsp.test_shop','00000000-0000-0000-0000-000000000010',false);
insert into public.cashier_shifts(shop_id,cashier_id,status,business_date,opened_at) values(public.assert_shop_access(),auth.uid(),'OPEN',(now() at time zone 'Asia/Kolkata')::date,now()-interval '1 hour');
do $$
declare
  s uuid:=public.assert_shop_access();
  s2 uuid:='00000000-0000-0000-0000-000000000011';
  normal uuid:='00000000-0000-0000-0000-000000000020';
  snack10 uuid; snack15 uuid; sale uuid; dup uuid; offsale uuid; req uuid; result jsonb; caught boolean;
  net_cogs numeric; revenue numeric; cogs numeric;
begin
  select id into strict snack10 from products where shop_id=s and quick_snack_price=10;
  select id into strict snack15 from products where shop_id=s and quick_snack_price=15;

  -- 1. Existing snack rows were corrected by the migration.
  if (select purchase_price from products where id=snack10)<>8 then raise exception 'Snacks 10 cost is not 8'; end if;
  if (select purchase_price from products where id=snack15)<>12 then raise exception 'Snacks 15 cost is not 12'; end if;

  -- 2. The contract rejects any other snack cost.
  caught:=false;
  begin update products set purchase_price=0 where id=snack10;
  exception when check_violation then caught:=true; end;
  if not caught then raise exception 'zero snack cost accepted'; end if;
  caught:=false;
  begin update products set purchase_price=8 where id=snack15;
  exception when check_violation then caught:=true; end;
  if not caught then raise exception 'wrong snack cost accepted'; end if;

  -- 3. Mixed bill: billing economics unchanged, snack cost recorded per line.
  sale:=complete_sale_v3(jsonb_build_array(
    jsonb_build_object('product_id',normal,'quantity',2,'unit_price',100),
    jsonb_build_object('product_id',snack10,'quantity',2,'unit_price',10),
    jsonb_build_object('product_id',snack15,'quantity',1,'unit_price',15)),'CASH',0);
  if (select grand_total from sales where id=sale)<>235 or (select amount from payments where sale_id=sale and payment_type='PAYMENT')<>235 then
    raise exception 'snack cost changed billing totals';
  end if;
  if (select fifo_line_cost from sale_items where sale_id=sale and product_id=snack10)<>16
     or (select fifo_unit_cost from sale_items where sale_id=sale and product_id=snack10)<>8 then
    raise exception 'snack 10 line cost is not 8 per unit';
  end if;
  if (select fifo_line_cost from sale_items where sale_id=sale and product_id=snack15)<>12
     or (select fifo_unit_cost from sale_items where sale_id=sale and product_id=snack15)<>12 then
    raise exception 'snack 15 line cost is not 12 per unit';
  end if;
  select sum(line_total), sum(fifo_line_cost) into revenue, cogs from sale_items where sale_id=sale and product_id in (snack10,snack15);
  if revenue-cogs<>7 then raise exception 'snack gross profit should be 7, got %', revenue-cogs; end if;
  if exists(select 1 from inventory where product_id in(snack10,snack15)) or exists(select 1 from stock_movements where product_id in(snack10,snack15)) then
    raise exception 'snack cost created inventory or stock movements';
  end if;
  if (select quantity from inventory where product_id=normal)<>8 then raise exception 'normal stock not deducted'; end if;

  -- 4. Repeated snack lines in one payload are each costed from their own quantity.
  dup:=complete_sale_v3(jsonb_build_array(
    jsonb_build_object('product_id',snack10,'quantity',1,'unit_price',10),
    jsonb_build_object('product_id',snack10,'quantity',3,'unit_price',10)),'CASH',0);
  if (select array_agg(fifo_line_cost order by quantity) from sale_items where sale_id=dup)<>array[8,24]::numeric[] then
    raise exception 'repeated snack lines costed incorrectly';
  end if;

  -- 5. Void: sale is marked VOID (reports exclude VOID) and no stock is invented.
  perform void_sale(sale,'fixture void','CASH');
  if (select status from sales where id=sale)<>'VOID' then raise exception 'void did not mark sale VOID'; end if;
  if exists(select 1 from inventory where product_id in(snack10,snack15)) then raise exception 'void invented snack stock'; end if;

  -- 6. Offline sync records the same cost and needs no reconciliation.
  result:=sync_offline_sale_v2(gen_random_uuid(),101,gen_random_uuid(),now(),
    jsonb_build_array(jsonb_build_object('product_id',snack10,'quantity',3,'unit_price',10)),'CASH');
  offsale:=(result->>'sale_id')::uuid;
  if (select fifo_line_cost from sale_items where sale_id=offsale)<>24 or (select fifo_unit_cost from sale_items where sale_id=offsale)<>8 then
    raise exception 'offline snack cost incorrect';
  end if;
  if (result->>'reconciliation_required')::boolean then raise exception 'offline snack needs reconciliation'; end if;

  -- 7. Approved return keeps the unit cost, so the report reversal (-qty*fifo_unit_cost) nets COGS to zero.
  insert into sale_return_requests(shop_id,sale_id,status,refund_method,total_refund) values(s,offsale,'PENDING','CASH',30) returning id into req;
  insert into sale_return_items values(req,snack10,3);
  perform approve_return_request(req);
  select (select fifo_line_cost from sale_items where sale_id=offsale) - 3*(select fifo_unit_cost from sale_items where sale_id=offsale) into net_cogs;
  if net_cogs<>0 then raise exception 'return does not reverse snack cost, net %', net_cogs; end if;
  if exists(select 1 from inventory where product_id in(snack10,snack15)) or exists(select 1 from stock_movements where product_id in(snack10,snack15)) then
    raise exception 'return invented snack stock';
  end if;

  -- 8. A new shop receives snacks with the correct cost.
  insert into shops values(s2);
  perform set_config('wsp.test_shop',s2::text,false);
  perform ensure_quick_snacks_v1();
  if (select purchase_price from products where shop_id=s2 and quick_snack_price=10)<>8
     or (select purchase_price from products where shop_id=s2 and quick_snack_price=15)<>12 then
    raise exception 'new shop snacks seeded with wrong cost';
  end if;
  perform set_config('wsp.test_shop',s::text,false);

  raise notice 'PASS: snack cost 8/12 in sale, repeated lines, void, offline sync, return reversal, new-shop seed and cost contract';
end;
$$;
