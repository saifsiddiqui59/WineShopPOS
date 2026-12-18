-- Run after the fixture, profit_by_product (extracted from the repo) and 20261218213000_invoice_profit_report_v1.sql.
select set_config('wsp.test_shop','00000000-0000-0000-0000-0000000000a1',false), set_config('wsp.test_role','ADMIN',false);
do $$
declare
  a uuid:='00000000-0000-0000-0000-0000000000a1';
  b uuid:='00000000-0000-0000-0000-0000000000b1';
  pa uuid:=gen_random_uuid(); pb uuid:=gen_random_uuid(); psn uuid:=gen_random_uuid(); ploss uuid:=gen_random_uuid();
  inv1 uuid:=gen_random_uuid(); inv2 uuid:=gen_random_uuid(); inv3 uuid:=gen_random_uuid(); inv4 uuid:=gen_random_uuid(); inv5 uuid:=gen_random_uuid(); inv6 uuid:=gen_random_uuid();
  it1a uuid:=gen_random_uuid(); it1b uuid:=gen_random_uuid(); rq uuid:=gen_random_uuid(); rqp uuid:=gen_random_uuid();
  r record; n integer; caught boolean;
  rep_rev numeric; rep_cogs numeric; rep_gp numeric; pbp_rev numeric; pbp_cogs numeric; pbp_gp numeric;
begin
  -- INV-1: bill discount (300 -> 270). Line A has FIFO cost, line B falls back to its cost snapshot.
  insert into sales(id,shop_id,invoice_number,status,subtotal,grand_total,created_at) values(inv1,a,'INV-1','COMPLETED',300,270,now()-interval '3 minutes');
  insert into sale_items(id,shop_id,sale_id,product_id,product_name_snapshot,quantity,unit_price,line_total,fifo_line_cost,fifo_unit_cost,created_at) values(it1a,a,inv1,pa,'Product A',2,100,200,120,60,now()-interval '3 minutes');
  insert into sale_items(id,shop_id,sale_id,product_id,product_name_snapshot,quantity,unit_price,line_total,cost_price_snapshot,created_at) values(it1b,a,inv1,pb,'Product B',1,100,100,40,now()-interval '3 minutes' + interval '1 second');
  -- approved return of 1 x A (refund 90 = 200*0.9/2, cost 60) and a pending one that must be ignored
  insert into sale_return_requests(id,shop_id,sale_id,status,reviewed_at) values(rq,a,inv1,'APPROVED',now());
  insert into sale_return_items(shop_id,return_request_id,sale_item_id,product_id,quantity,line_refund) values(a,rq,it1a,pa,1,90);
  insert into sale_return_requests(id,shop_id,sale_id,status) values(rqp,a,inv1,'PENDING');
  insert into sale_return_items(shop_id,return_request_id,sale_item_id,product_id,quantity,line_refund) values(a,rqp,it1a,pa,1,90);
  -- INV-2: three Rs10 snacks costing Rs8 each
  insert into sales(id,shop_id,invoice_number,status,subtotal,grand_total,created_at) values(inv2,a,'INV-2','COMPLETED',30,30,now()-interval '2 minutes');
  insert into sale_items(shop_id,sale_id,product_id,product_name_snapshot,quantity,unit_price,line_total,fifo_line_cost,fifo_unit_cost) values(a,inv2,psn,'Snacks 10',3,10,30,24,8);
  -- INV-3: voided, must be excluded
  insert into sales(id,shop_id,invoice_number,status,subtotal,grand_total,created_at) values(inv3,a,'INV-3','VOID',500,500,now()-interval '90 seconds');
  insert into sale_items(shop_id,sale_id,product_id,product_name_snapshot,quantity,unit_price,line_total,fifo_line_cost,fifo_unit_cost) values(a,inv3,pa,'Product A',5,100,500,300,60);
  -- INV-4: loss-making
  insert into sales(id,shop_id,invoice_number,status,subtotal,grand_total,created_at) values(inv4,a,'INV-4','COMPLETED',50,50,now()-interval '1 minute');
  insert into sale_items(shop_id,sale_id,product_id,product_name_snapshot,quantity,unit_price,line_total,fifo_line_cost,fifo_unit_cost) values(a,inv4,ploss,'Loss item',1,50,50,70,70);
  -- INV-5: another shop, INV-6: outside the default window
  insert into sales(id,shop_id,invoice_number,status,subtotal,grand_total,created_at) values(inv5,b,'INV-5','COMPLETED',100,100,now());
  insert into sale_items(shop_id,sale_id,product_id,product_name_snapshot,quantity,unit_price,line_total,fifo_line_cost,fifo_unit_cost) values(b,inv5,pa,'Product A',1,100,100,10,10);
  insert into sales(id,shop_id,invoice_number,status,subtotal,grand_total,created_at) values(inv6,a,'INV-6','COMPLETED',100,100,now()-interval '40 days');
  insert into sale_items(shop_id,sale_id,product_id,product_name_snapshot,quantity,unit_price,line_total,fifo_line_cost,fifo_unit_cost) values(a,inv6,pa,'Product A',1,100,100,10,10);

  -- 1. Window, shop and VOID filtering; newest first.
  select count(*) into n from invoice_profit_report_v1();
  if n<>3 then raise exception 'expected 3 invoices, got %', n; end if;
  if (select string_agg(invoice_number,',' order by sold_at desc) from invoice_profit_report_v1())<>'INV-4,INV-2,INV-1' then raise exception 'invoice order or selection wrong'; end if;

  -- 2. INV-1 economics: discount, FIFO plus snapshot fallback, approved return only.
  select * into r from invoice_profit_report_v1() where invoice_number='INV-1';
  if r.selling_value<>300 or r.invoice_discount<>30 or r.net_value<>270 then raise exception 'INV-1 revenue incorrect: % % %', r.selling_value, r.invoice_discount, r.net_value; end if;
  if r.cogs<>160 or r.returns_value<>90 or r.returns_cogs<>60 then raise exception 'INV-1 cost or return incorrect: % % %', r.cogs, r.returns_value, r.returns_cogs; end if;
  if r.net_revenue<>180 or r.net_cogs<>100 or r.gross_profit<>80 or r.margin_pct<>44.44 then raise exception 'INV-1 profit incorrect: % % % %', r.net_revenue, r.net_cogs, r.gross_profit, r.margin_pct; end if;
  if r.line_count<>2 or r.units<>3 then raise exception 'INV-1 counts incorrect'; end if;

  -- 3. Snack invoice: Rs30 sold at Rs24 cost = Rs6 profit.
  select * into r from invoice_profit_report_v1() where invoice_number='INV-2';
  if r.net_revenue<>30 or r.net_cogs<>24 or r.gross_profit<>6 or r.margin_pct<>20 then raise exception 'snack invoice profit incorrect'; end if;

  -- 4. Loss filter, search (no wildcard matching), pagination.
  if (select string_agg(invoice_number,',') from invoice_profit_report_v1(p_loss_only=>true))<>'INV-4' then raise exception 'loss filter incorrect'; end if;
  if (select gross_profit from invoice_profit_report_v1(p_loss_only=>true))<>-20 then raise exception 'loss amount incorrect'; end if;
  if (select count(*) from invoice_profit_report_v1(p_search=>'inv-2'))<>1 then raise exception 'search failed'; end if;
  if (select count(*) from invoice_profit_report_v1(p_search=>'%'))<>0 then raise exception 'search treats a percent sign as a wildcard'; end if;
  select * into r from invoice_profit_report_v1(p_limit=>1,p_offset=>1);
  if r.invoice_number<>'INV-2' or r.total_rows<>3 then raise exception 'pagination incorrect'; end if;

  -- 5. Line drill-down.
  if (select count(*) from invoice_profit_lines_v1(inv1))<>2 then raise exception 'INV-1 should have 2 lines'; end if;
  select * into r from invoice_profit_lines_v1(inv1) where product_name='Product A';
  if r.returned_quantity<>1 or r.returns_value<>90 or r.net_revenue<>90 or r.net_cogs<>60 or r.gross_profit<>30 then raise exception 'line A incorrect'; end if;
  select * into r from invoice_profit_lines_v1(inv1) where product_name='Product B';
  if r.net_value<>90 or r.cogs<>40 or r.gross_profit<>50 then raise exception 'line B incorrect (snapshot fallback)'; end if;
  if (select count(*) from invoice_profit_lines_v1(inv3))<>0 then raise exception 'VOID invoice lines exposed'; end if;
  if (select count(*) from invoice_profit_lines_v1(inv5))<>0 then raise exception 'other shop invoice lines exposed'; end if;

  -- 6. Reconciles with profit_by_product when sale and return fall in the same period.
  select sum(net_revenue),sum(net_cogs),sum(gross_profit) into rep_rev,rep_cogs,rep_gp from invoice_profit_report_v1();
  select sum(revenue),sum(cogs),sum(gross_profit) into pbp_rev,pbp_cogs,pbp_gp from profit_by_product((now() at time zone 'Asia/Kolkata')::date,(now() at time zone 'Asia/Kolkata')::date);
  if rep_rev<>pbp_rev or rep_cogs<>pbp_cogs or rep_gp<>pbp_gp then
    raise exception 'does not reconcile with profit_by_product: invoice % % % vs product % % %', rep_rev,rep_cogs,rep_gp,pbp_rev,pbp_cogs,pbp_gp;
  end if;

  -- 7. Access control and input validation.
  perform set_config('wsp.test_role','MANAGER',false);
  caught:=false; begin perform * from invoice_profit_report_v1(); exception when others then if sqlerrm like '%Owner access required%' then caught:=true; else raise; end if; end;
  if not caught then raise exception 'manager could read invoice profit'; end if;
  caught:=false; begin perform * from invoice_profit_lines_v1(inv1); exception when others then if sqlerrm like '%Owner access required%' then caught:=true; else raise; end if; end;
  if not caught then raise exception 'manager could read invoice lines'; end if;
  perform set_config('wsp.test_role','ADMIN',false);
  caught:=false; begin perform * from invoice_profit_report_v1(current_date,current_date-1); exception when others then if sqlerrm like '%Invalid date range%' then caught:=true; else raise; end if; end;
  if not caught then raise exception 'inverted date range accepted'; end if;
  caught:=false; begin perform * from invoice_profit_report_v1(current_date-400,current_date); exception when others then if sqlerrm like '%too large%' then caught:=true; else raise; end if; end;
  if not caught then raise exception 'oversized date range accepted'; end if;

  -- 8. Privileges: signed-in users only, never anon or PUBLIC.
  if has_function_privilege('anon','public.invoice_profit_report_v1(date,date,text,boolean,integer,integer)','execute')
     or has_function_privilege('anon','public.invoice_profit_lines_v1(uuid)','execute') then raise exception 'anon can execute invoice profit'; end if;
  if not has_function_privilege('authenticated','public.invoice_profit_report_v1(date,date,text,boolean,integer,integer)','execute')
     or not has_function_privilege('authenticated','public.invoice_profit_lines_v1(uuid)','execute') then raise exception 'authenticated cannot execute invoice profit'; end if;

  raise notice 'PASS: invoice profit window, discounts, FIFO and snapshot cost, approved returns, snacks, filters, drill-down, reconciliation, owner-only and privileges';
end;
$$;
