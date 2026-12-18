-- Run after payrollFixture.sql and 20261219030000_payroll_v1.sql.
select set_config('wsp.test_shop','00000000-0000-0000-0000-0000000000a1',false), set_config('wsp.test_role','ADMIN',false);
do $$
declare
  a uuid:='00000000-0000-0000-0000-0000000000a1'; b uuid:='00000000-0000-0000-0000-0000000000b1';
  nov date:='2026-11-01';
  ravi uuid; sita uuid; other uuid; adv uuid; adv2 uuid; pay_ravi uuid; pay_sita uuid; pay2 uuid;
  r record; n integer; caught boolean; v numeric;
begin
  -- Monthly Rs30,000, two absences in a 30-day month: 30000*28/30 = 28,000
  ravi := public.payroll_save_employee_v1(null,'Ravi','MONTHLY',30000,null,'9000000000','Counter',null,'00000000-0000-0000-0000-000000000001',true);
  -- Daily Rs500, joined 11 Nov (20 eligible days), one absence: 19*500 = 9,500
  sita := public.payroll_save_employee_v1(null,'Sita','DAILY',null,500,null,'Helper','2026-11-11',null,true);
  perform public.payroll_set_absence_v1(ravi,'2026-11-03',true,'sick');
  perform public.payroll_set_absence_v1(ravi,'2026-11-04',true,null);
  perform public.payroll_set_absence_v1(ravi,'2026-11-04',true,'again');      -- same day twice counts once
  perform public.payroll_set_absence_v1(sita,'2026-11-05',true,null);         -- before joining: ignored
  perform public.payroll_set_absence_v1(sita,'2026-11-20',true,null);
  perform public.payroll_set_absence_v1(ravi,'2026-11-10',true,null);
  perform public.payroll_set_absence_v1(ravi,'2026-11-10',false,null);        -- un-marked again

  select * into r from public.payroll_calc_v1(ravi,nov);
  assert r.days_in_month=30 and r.eligible_days=30 and r.absent_days=2 and r.payable_days=28 and r.gross=28000, format('ravi calc %s', row_to_json(r));
  select * into r from public.payroll_calc_v1(sita,nov);
  assert r.eligible_days=20 and r.absent_days=1 and r.payable_days=19 and r.gross=9500, format('sita calc %s', row_to_json(r));

  -- Advance Rs5,000 to Ravi: an expense now, deducted from the salary later
  adv := public.payroll_add_advance_v1(ravi,5000,'2026-11-05','CASH','festival');
  select count(*) into n from expenses where shop_id=a and status='ACTIVE' and amount=5000 and reference_number='PAYROLL-ADVANCE' and description='Salary advance - Ravi';
  assert n=1, 'advance expense missing';
  assert public.payroll_outstanding_advance_v1(ravi)=5000;

  -- Month sheet shows both, unpaid
  select count(*) into n from public.payroll_month_v1(nov) where payment_id is null;
  assert n=2, format('sheet rows %s', n);
  select * into r from public.payroll_month_v1(nov) where employee_id=ravi;
  assert r.gross=28000 and r.advance_deduction=5000 and r.net=23000, format('sheet ravi %s', row_to_json(r));

  -- Pay Ravi: net 23,000 expense; total Salary expense for Ravi = 28,000 = gross
  pay_ravi := public.payroll_pay_v1(ravi,nov,'UPI','2026-12-01');
  select coalesce(sum(amount),0) into v from expenses where shop_id=a and status='ACTIVE' and description like '%Ravi';
  assert v=28000, format('ravi salary expense total %s', v);
  select count(*) into n from expenses where status='ACTIVE' and description='Salary Nov 2026 - Ravi' and amount=23000 and reference_number='PAYROLL-2026-11' and payment_method='UPI';
  assert n=1, 'salary expense row wrong';
  assert public.payroll_outstanding_advance_v1(ravi)=0;

  -- Cannot pay twice, cannot change attendance of a paid month, cannot void a recovered advance
  caught:=false; begin perform public.payroll_pay_v1(ravi,nov,'CASH'); exception when others then caught:=true; end; assert caught,'double pay allowed';
  caught:=false; begin perform public.payroll_set_absence_v1(ravi,'2026-11-15',true,null); exception when others then caught:=true; end; assert caught,'paid month attendance changed';
  caught:=false; begin perform public.payroll_void_advance_v1(adv,'mistake'); exception when others then caught:=true; end; assert caught,'recovered advance voided';

  -- Advance bigger than the salary: Sita advance 12,000 vs gross 9,500 -> net 0, no salary expense, 2,500 carries over
  adv2 := public.payroll_add_advance_v1(sita,12000,'2026-11-25','CASH',null);
  pay_sita := public.payroll_pay_v1(sita,nov,'CASH','2026-12-01');
  select * into r from payroll_payments where id=pay_sita;
  assert r.gross=9500 and r.advance_deduction=9500 and r.net=0 and r.expense_id is null, format('sita pay %s', row_to_json(r));
  assert public.payroll_outstanding_advance_v1(sita)=2500;

  -- Paid rows in the sheet show what was paid
  select * into r from public.payroll_month_v1(nov) where employee_id=ravi;
  assert r.payment_id=pay_ravi and r.net=23000 and r.paid_on='2026-12-01' and r.payment_method='UPI';

  -- Void Ravi's payment: payment and its expense are voided, advance is owed again, he can be paid again
  perform public.payroll_void_payment_v1(pay_ravi,'wrong amount');
  select status into r from expenses where description='Salary Nov 2026 - Ravi';
  assert r.status='VOID', 'salary expense not voided';
  assert public.payroll_outstanding_advance_v1(ravi)=5000;
  perform public.payroll_set_absence_v1(ravi,'2026-11-15',true,null);        -- allowed again after void
  pay2 := public.payroll_pay_v1(ravi,nov,'CASH','2026-12-02');
  select net into v from payroll_payments where id=pay2; assert v=30000*27/30-5000, format('repay net %s', v);

  -- Future month and future dates are refused
  caught:=false; begin perform public.payroll_pay_v1(ravi,(date_trunc('month',now())+interval '1 month')::date,'CASH'); exception when others then caught:=true; end; assert caught,'future month paid';
  caught:=false; begin perform public.payroll_set_absence_v1(ravi,(now()+interval '3 days')::date,true,null); exception when others then caught:=true; end; assert caught,'future absence';
  caught:=false; begin perform public.payroll_pay_v1(sita,'2026-10-01','CASH',(now()+interval '2 days')::date); exception when others then caught:=true; end; assert caught,'future paid date';
  caught:=false; begin perform public.payroll_add_advance_v1(ravi,100,null,'BITCOIN',null); exception when others then caught:=true; end; assert caught,'bad method';
  caught:=false; begin perform public.payroll_save_employee_v1(null,'X','MONTHLY',null,null); exception when others then caught:=true; end; assert caught,'monthly without salary';
  caught:=false; begin perform public.payroll_save_employee_v1(null,'X','DAILY',null,500,null,null,null,'00000000-0000-0000-0000-000000000002',true); exception when others then caught:=true; end; assert caught,'other shop profile linked';

  -- Void an unrecovered advance (Sita's: 2,500 still owed, but 9,500 recovered -> refused); a fresh one can be voided
  caught:=false; begin perform public.payroll_void_advance_v1(adv2,'x'); exception when others then caught:=true; end; assert caught,'partly recovered advance voided';
  adv := public.payroll_add_advance_v1(ravi,700,'2026-12-01','CASH',null);
  perform public.payroll_void_advance_v1(adv,'typo');
  select count(*) into n from expenses e join payroll_advances pa on pa.expense_id=e.id where pa.id=adv and e.status='VOID' and pa.status='VOID';
  assert n=1, 'advance void did not void expense';

  -- Shop isolation: Shop B cannot see or change Shop A
  perform set_config('wsp.test_shop',b::text,false);
  select count(*) into n from public.payroll_month_v1(nov); assert n=0, 'shop B sees shop A';
  caught:=false; begin perform public.payroll_set_absence_v1(ravi,'2026-11-02',true,null); exception when others then caught:=true; end; assert caught,'cross-shop absence';
  caught:=false; begin perform public.payroll_pay_v1(sita,'2026-10-01','CASH'); exception when others then caught:=true; end; assert caught,'cross-shop pay';
  other := public.payroll_save_employee_v1(null,'B staff','MONTHLY',10000,null);
  perform public.payroll_add_advance_v1(other,100,'2026-11-01','CASH',null);
  select count(*) into n from expense_categories where shop_id=b and name='Salary'; assert n=1, 'salary category not created';

end $$;

-- Owner only: managers and cashiers are refused by every payroll function.
do $$
declare role_name text; caught boolean;
begin
  foreach role_name in array array['MANAGER','CASHIER'] loop
    perform set_config('wsp.test_role',role_name,false);
    caught:=false; begin perform public.payroll_month_v1('2026-11-01'); exception when others then caught:=true; end; assert caught, role_name||' read payroll';
    caught:=false; begin perform public.payroll_save_employee_v1(null,'Y','MONTHLY',1,null); exception when others then caught:=true; end; assert caught, role_name||' added employee';
  end loop;
  perform set_config('wsp.test_role','ADMIN',false);
end $$;

-- Privileges: no anonymous access; internal helpers are not callable by signed-in users.
do $$
begin
  assert not has_function_privilege('anon','public.payroll_month_v1(date)','EXECUTE'), 'anon can read payroll';
  assert not has_function_privilege('anon','public.payroll_pay_v1(uuid,date,text,date)','EXECUTE'), 'anon can pay';
  assert has_function_privilege('authenticated','public.payroll_pay_v1(uuid,date,text,date)','EXECUTE'), 'owner cannot pay';
  assert not has_function_privilege('authenticated','public.payroll_calc_v1(uuid,date)','EXECUTE'), 'helper exposed';
  assert not has_function_privilege('authenticated','public.payroll_salary_category_v1(uuid)','EXECUTE'), 'helper exposed';
  assert not has_table_privilege('anon','public.payroll_payments','SELECT'), 'anon reads payments';
  assert not has_table_privilege('authenticated','public.payroll_payments','INSERT'), 'direct insert allowed';
  assert (select relrowsecurity from pg_class where oid='public.payroll_payments'::regclass), 'RLS off';
end $$;
select 'PAYROLL SQL TESTS PASS' as result;
