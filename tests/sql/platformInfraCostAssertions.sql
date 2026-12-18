-- Run after the fixture and 20261218220000_platform_infra_cost_tracking_v1.sql.
do $$
declare
  owner_id uuid:='00000000-0000-0000-0000-0000000000f1';
  other_id uuid:='00000000-0000-0000-0000-0000000000f2';
  m date:=(date_trunc('month', now() at time zone 'Asia/Kolkata') - interval '1 month')::date;   -- last month (IST)
  m2 date:=(m - interval '1 month')::date;
  mstart timestamptz:=(m::timestamp at time zone 'Asia/Kolkata');
  sa uuid:='00000000-0000-0000-0000-0000000000a1'; sb uuid:='00000000-0000-0000-0000-0000000000b1'; sc uuid:='00000000-0000-0000-0000-0000000000c1';
  e_a uuid; e_void uuid; r record; n integer; caught boolean; q text;
begin
  insert into saas_platform_admins(user_id) values(owner_id);
  insert into subscription_plans values('BASIC',999),('PRO',2499);
  insert into shops(id,name,plan_code,subscription_status,created_at) values
    (sa,'Shop A','BASIC','ACTIVE', mstart - interval '200 days'),
    (sb,'Shop B','PRO','TRIALING', mstart - interval '200 days'),
    (sc,'Shop C','BASIC','ACTIVE', mstart + interval '40 days');   -- created after month m
  insert into saas_shop_subscriptions values(sa,'BASIC','ACTIVE'),(sb,'PRO','TRIALING'),(sc,'BASIC','ACTIVE');
  -- usage in m: A = 3 sales (+1 void ignored), 1 AI request, 2 scans; B = 1 sale, 3 AI requests, 0 scans
  insert into sales(shop_id,status,created_at) select sa,'COMPLETED',mstart+interval '2 days' from generate_series(1,3);
  insert into sales(shop_id,status,created_at) values(sa,'VOID',mstart+interval '3 days'),(sb,'COMPLETED',mstart+interval '4 days');
  insert into ai_activity_logs(shop_id,created_at) values(sa,mstart+interval '1 day');
  insert into ai_activity_logs(shop_id,created_at) select sb,mstart+interval '1 day' from generate_series(1,3);
  insert into invoice_ingestions(shop_id,created_at) select sa,mstart+interval '1 day' from generate_series(1,2);

  -- 1. Locked down: no direct table access; functions never for anon or PUBLIC.
  if has_table_privilege('anon','public.platform_infra_cost_entries','select') or has_table_privilege('authenticated','public.platform_infra_cost_entries','select')
     or has_table_privilege('authenticated','public.platform_infra_cost_entries','insert') or has_table_privilege('authenticated','public.platform_infra_cost_entries','update') then
    raise exception 'cost table is directly accessible'; end if;
  if not (select relrowsecurity from pg_class where oid='public.platform_infra_cost_entries'::regclass) then raise exception 'RLS not enabled'; end if;
  if has_function_privilege('anon','public.platform_infra_cost_add_v1(date,uuid,text,numeric,text,text,text)','execute')
     or has_function_privilege('anon','public.platform_infra_cost_by_shop_v1(date,date)','execute')
     or has_function_privilege('anon','public.platform_infra_cost_void_v1(uuid,text)','execute')
     or has_function_privilege('anon','public.platform_infra_cost_entries_v1(date)','execute') then raise exception 'anon can execute cost functions'; end if;
  if not has_function_privilege('authenticated','public.platform_infra_cost_by_shop_v1(date,date)','execute') then raise exception 'authenticated cannot execute report'; end if;

  -- 2. A signed-in user who is not a platform admin (for example a shop owner) is refused by every function.
  perform set_config('wsp.test_user',other_id::text,false);
  for r in select unnest(array[
      'select public.platform_infra_cost_add_v1(current_date,null,''OTHER'',10)',
      'select public.platform_infra_cost_void_v1(gen_random_uuid(),''some reason'')',
      'select * from public.platform_infra_cost_entries_v1()',
      'select * from public.platform_infra_cost_by_shop_v1()']) as stmt loop
    caught:=false;
    begin execute r.stmt;
    exception when others then if sqlerrm like '%PLATFORM_ADMIN_REQUIRED%' then caught:=true; else raise; end if; end;
    if not caught then raise exception 'non-admin ran: %', r.stmt; end if;
  end loop;

  -- 3. Input validation (as the platform admin).
  perform set_config('wsp.test_user',owner_id::text,false);
  for r in select * from (values
      ('select public.platform_infra_cost_add_v1((date_trunc(''month'',now())+interval ''1 month'')::date,null,''OTHER'',10)','cannot be in the future'),
      ('select public.platform_infra_cost_add_v1(null,null,''OTHER'',10)','Cost month is required'),
      ('select public.platform_infra_cost_add_v1(current_date-60,null,''OTHER'',0)','greater than zero'),
      ('select public.platform_infra_cost_add_v1(current_date-60,null,''OTHER'',null)','greater than zero'),
      ('select public.platform_infra_cost_add_v1(current_date-60,null,''BOGUS'',10)','Unknown cost category'),
      ('select public.platform_infra_cost_add_v1(current_date-60,null,''OTHER'',10,null,''BOGUS'')','Unknown allocation basis'),
      ('select public.platform_infra_cost_add_v1(current_date-60,gen_random_uuid(),''OTHER'',10)','Shop not found'),
      ('select public.platform_infra_cost_void_v1(gen_random_uuid(),''ab'')','reason is required'),
      ('select public.platform_infra_cost_void_v1(gen_random_uuid(),''valid reason'')','not found or already voided'),
      ('select * from public.platform_infra_cost_by_shop_v1(current_date,current_date-90)','Invalid month range'),
      ('select * from public.platform_infra_cost_by_shop_v1(current_date-1000,current_date)','Range too large')
    ) as v(stmt,expected) loop
    caught:=false;
    begin execute r.stmt;
    exception when others then if sqlerrm like '%'||r.expected||'%' then caught:=true; else raise; end if; end;
    if not caught then raise exception 'validation missed (%): %', r.expected, r.stmt; end if;
  end loop;

  -- 4. Enter costs for month m. Rounding case: 100.01 split two ways.
  e_a := platform_infra_cost_add_v1(m, sa, 'database', 100, 'Database share', null, 'BILL-1');
  perform platform_infra_cost_add_v1(m, sb, 'HOSTING', 50.50);
  perform platform_infra_cost_add_v1(m, null, 'HOSTING', 100.01, 'Shared hosting', 'EQUAL');
  perform platform_infra_cost_add_v1(m, null, 'DATABASE', 400, null, 'SALES');
  perform platform_infra_cost_add_v1(m, null, 'AI', 80, null, 'AI_REQUESTS');
  perform platform_infra_cost_add_v1(m, null, 'OCR', 90, null, 'INVOICE_SCANS');
  e_void := platform_infra_cost_add_v1(m, sa, 'OTHER', 999, 'entered by mistake');
  perform platform_infra_cost_void_v1(e_void, 'entered by mistake');
  if (select category from platform_infra_cost_entries where id=e_a)<>'DATABASE' or (select allocation_basis from platform_infra_cost_entries where id=e_a)<>'EQUAL' then
    raise exception 'category or basis not normalised'; end if;
  if (select created_by from platform_infra_cost_entries where id=e_a)<>owner_id then raise exception 'created_by not recorded'; end if;
  perform platform_infra_cost_add_v1(m2, null, 'HOSTING', 60, null, 'SALES');   -- no sales in m2: equal split fallback

  -- 5. Per-shop report for month m.
  select count(*) into n from platform_infra_cost_by_shop_v1(m);
  if n<>2 then raise exception 'shop C must not appear in a month before it existed, got % rows', n; end if;
  select * into r from platform_infra_cost_by_shop_v1(m) where shop_name='Shop A';
  if r.plan_revenue<>999 or r.direct_cost<>100 or r.shared_cost<>460 or r.total_cost<>560 or r.margin<>439 or r.margin_pct<>43.94
     or r.sales_count<>3 or r.ai_requests<>1 or r.invoice_scans<>2 then
    raise exception 'Shop A wrong: rev % direct % shared % total % margin % pct % usage % % %', r.plan_revenue,r.direct_cost,r.shared_cost,r.total_cost,r.margin,r.margin_pct,r.sales_count,r.ai_requests,r.invoice_scans; end if;
  select * into r from platform_infra_cost_by_shop_v1(m) where shop_name='Shop B';
  if r.plan_revenue<>0 or r.direct_cost<>50.50 or r.shared_cost<>210.01 or r.total_cost<>260.51 or r.margin<>-260.51 or r.margin_pct is not null
     or r.sales_count<>1 or r.ai_requests<>3 or r.invoice_scans<>0 then
    raise exception 'Shop B wrong: rev % direct % shared % total % margin % pct % usage % % %', r.plan_revenue,r.direct_cost,r.shared_cost,r.total_cost,r.margin,r.margin_pct,r.sales_count,r.ai_requests,r.invoice_scans; end if;
  -- allocation is exact: shared costs and direct costs all land on a shop, voided entries do not
  if (select sum(shared_cost) from platform_infra_cost_by_shop_v1(m))<>670.01 then raise exception 'shared costs not fully allocated'; end if;
  if (select sum(total_cost) from platform_infra_cost_by_shop_v1(m))<>820.51 then raise exception 'total cost does not match entries'; end if;

  -- 6. Zero-usage fallback to an equal split.
  select * into r from platform_infra_cost_by_shop_v1(m2) where shop_name='Shop A';
  if r.shared_cost<>30 then raise exception 'zero-usage fallback wrong: %', r.shared_cost; end if;
  if (select sum(shared_cost) from platform_infra_cost_by_shop_v1(m2))<>60 then raise exception 'fallback not fully allocated'; end if;
  if (select count(*) from platform_infra_cost_by_shop_v1(m2,m))<>4 then raise exception 'two-month range should list 2 shops x 2 months'; end if;

  -- 7. A direct entry for a shop in a month before it existed is listed but takes no shared cost.
  perform platform_infra_cost_add_v1(m, sc, 'SUPPORT', 10);
  select count(*) into n from platform_infra_cost_by_shop_v1(m);
  if n<>3 then raise exception 'shop with a direct entry should be listed, got % rows', n; end if;
  select * into r from platform_infra_cost_by_shop_v1(m) where shop_name='Shop C';
  if r.direct_cost<>10 or r.shared_cost<>0 or r.total_cost<>10 then raise exception 'Shop C wrong'; end if;
  select * into r from platform_infra_cost_by_shop_v1(m) where shop_name='Shop A';
  if r.shared_cost<>460 then raise exception 'direct entry for Shop C changed Shop A shared cost'; end if;

  -- 8. Entry list shows voided entries with the reason.
  select count(*) into n from platform_infra_cost_entries_v1(m);
  if n<>8 then raise exception 'entry list should show 8 entries including the voided one, got %', n; end if;
  select * into r from platform_infra_cost_entries_v1(m) where voided;
  if r.void_reason<>'entered by mistake' or r.amount<>999 or r.shop_name<>'Shop A' then raise exception 'voided entry not shown correctly'; end if;

  -- 9. Entries are append-only: no edit, no delete, no re-void.
  caught:=false; begin update platform_infra_cost_entries set amount=1 where id=e_a; exception when others then if sqlerrm like '%cannot be edited%' then caught:=true; else raise; end if; end;
  if not caught then raise exception 'entry amount was editable'; end if;
  caught:=false; begin delete from platform_infra_cost_entries where id=e_a; exception when others then if sqlerrm like '%cannot be deleted%' then caught:=true; else raise; end if; end;
  if not caught then raise exception 'entry was deletable'; end if;
  caught:=false; begin update platform_infra_cost_entries set void_reason='changed' where id=e_void; exception when others then if sqlerrm like '%cannot be edited%' then caught:=true; else raise; end if; end;
  if not caught then raise exception 'voided entry was editable'; end if;
  caught:=false; begin perform platform_infra_cost_void_v1(e_void,'second void'); exception when others then if sqlerrm like '%already voided%' then caught:=true; else raise; end if; end;
  if not caught then raise exception 'entry voided twice'; end if;

  raise notice 'PASS: locked-down ledger, admin-only access, validation, exact shared-cost allocation (equal, sales, AI, scans, zero-usage), direct costs, voiding and append-only entries';
end;
$$;
