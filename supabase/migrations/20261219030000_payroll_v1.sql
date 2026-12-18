-- F01 Payroll v1 (owner decisions 2026-12-19):
--   * every staff member, with or without an app login
--   * fixed monthly salary OR daily wage x days worked
--   * attendance = absences only (full month unless days are marked absent)
--   * salary advances, deducted from the next salary
--   * money paid counts as a shop expense (category "Salary"): an advance is an expense when it is
--     given, and the salary payment is an expense for the net amount, so the total expense equals
--     the gross salary and the cash records match the money that actually left the shop
--   * payslip (built in the app from payroll_month_v1)
-- Owner (ADMIN) only. Tables are read through RLS; every change goes through the functions below.
-- Additive: new tables and functions only. Existing expense functions and tables are not changed.

create table if not exists public.payroll_employees (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  profile_id uuid references public.profiles(id) on delete set null,
  full_name text not null check (length(trim(full_name)) between 1 and 120),
  phone text,
  job_title text,
  pay_type text not null check (pay_type in ('MONTHLY','DAILY')),
  monthly_salary numeric(12,2) check (monthly_salary is null or monthly_salary >= 0),
  daily_wage numeric(12,2) check (daily_wage is null or daily_wage >= 0),
  joined_on date,
  active boolean not null default true,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payroll_employees_rate_present check (
    (pay_type = 'MONTHLY' and monthly_salary is not null) or (pay_type = 'DAILY' and daily_wage is not null)
  ),
  constraint payroll_employees_profile_unique unique (shop_id, profile_id)
);

create table if not exists public.payroll_absences (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  employee_id uuid not null references public.payroll_employees(id) on delete cascade,
  absent_on date not null,
  note text,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  constraint payroll_absences_one_per_day unique (employee_id, absent_on)
);

create table if not exists public.payroll_advances (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  employee_id uuid not null references public.payroll_employees(id) on delete cascade,
  given_on date not null,
  amount numeric(12,2) not null check (amount > 0),
  payment_method text not null,
  note text,
  expense_id uuid references public.expenses(id),
  status text not null default 'ACTIVE' check (status in ('ACTIVE','VOID')),
  void_reason text,
  voided_by uuid,
  voided_at timestamptz,
  created_by uuid not null,
  created_at timestamptz not null default now()
);

create table if not exists public.payroll_payments (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  employee_id uuid not null references public.payroll_employees(id) on delete cascade,
  pay_month date not null check (extract(day from pay_month) = 1),
  pay_type text not null check (pay_type in ('MONTHLY','DAILY')),
  rate numeric(12,2) not null,
  days_in_month integer not null,
  eligible_days integer not null,
  absent_days integer not null,
  payable_days integer not null,
  gross numeric(12,2) not null check (gross >= 0),
  advance_deduction numeric(12,2) not null check (advance_deduction >= 0),
  net numeric(12,2) not null check (net >= 0),
  payment_method text not null,
  paid_on date not null,
  expense_id uuid references public.expenses(id),
  status text not null default 'PAID' check (status in ('PAID','VOID')),
  void_reason text,
  voided_by uuid,
  voided_at timestamptz,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  constraint payroll_payments_math check (net = gross - advance_deduction)
);

create unique index if not exists payroll_payments_one_paid_per_month
  on public.payroll_payments(employee_id, pay_month) where status = 'PAID';
create index if not exists payroll_employees_shop_idx on public.payroll_employees(shop_id);
create index if not exists payroll_absences_emp_day_idx on public.payroll_absences(employee_id, absent_on);
create index if not exists payroll_advances_emp_idx on public.payroll_advances(employee_id) where status = 'ACTIVE';
create index if not exists payroll_payments_shop_month_idx on public.payroll_payments(shop_id, pay_month);

alter table public.payroll_employees enable row level security;
alter table public.payroll_absences enable row level security;
alter table public.payroll_advances enable row level security;
alter table public.payroll_payments enable row level security;

drop policy if exists payroll_employees_owner_read on public.payroll_employees;
create policy payroll_employees_owner_read on public.payroll_employees for select to authenticated
  using (shop_id = public.current_shop_id() and public.current_user_role() = 'ADMIN');
drop policy if exists payroll_absences_owner_read on public.payroll_absences;
create policy payroll_absences_owner_read on public.payroll_absences for select to authenticated
  using (shop_id = public.current_shop_id() and public.current_user_role() = 'ADMIN');
drop policy if exists payroll_advances_owner_read on public.payroll_advances;
create policy payroll_advances_owner_read on public.payroll_advances for select to authenticated
  using (shop_id = public.current_shop_id() and public.current_user_role() = 'ADMIN');
drop policy if exists payroll_payments_owner_read on public.payroll_payments;
create policy payroll_payments_owner_read on public.payroll_payments for select to authenticated
  using (shop_id = public.current_shop_id() and public.current_user_role() = 'ADMIN');

revoke all on public.payroll_employees, public.payroll_absences, public.payroll_advances, public.payroll_payments from public, anon, authenticated;
grant select on public.payroll_employees, public.payroll_absences, public.payroll_advances, public.payroll_payments to authenticated;

-- ---------------------------------------------------------------- helpers (not callable by users)

create or replace function public.payroll_assert_owner_v1()
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v_shop uuid;
begin
  v_shop := public.assert_shop_access();
  if public.current_user_role() is distinct from 'ADMIN' then
    raise exception 'Owner (Admin) role required for payroll';
  end if;
  return v_shop;
end; $$;

create or replace function public.payroll_today_v1()
returns date language sql stable set search_path = public as $$
  select (now() at time zone 'Asia/Kolkata')::date
$$;

create or replace function public.payroll_salary_category_v1(p_shop uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  select id into v_id from public.expense_categories where shop_id = p_shop and name = 'Salary' and active = true;
  if v_id is null then
    insert into public.expense_categories(shop_id, name, active) values (p_shop, 'Salary', true)
    on conflict (shop_id, name) do update set active = true
    returning id into v_id;
  end if;
  return v_id;
end; $$;

create or replace function public.payroll_check_method_v1(p_method text)
returns text language plpgsql immutable as $$
begin
  if p_method not in ('CASH','UPI','CARD','BANK_TRANSFER','CHEQUE','OTHER') then
    raise exception 'Invalid payment method';
  end if;
  return p_method;
end; $$;

-- Outstanding advance = advances given (not voided) minus what salary payments (not voided) took back.
create or replace function public.payroll_outstanding_advance_v1(p_employee uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select round(
    coalesce((select sum(amount) from public.payroll_advances where employee_id = p_employee and status = 'ACTIVE'), 0)
    - coalesce((select sum(advance_deduction) from public.payroll_payments where employee_id = p_employee and status = 'PAID'), 0)
  , 2)
$$;

-- One employee, one month. Days before the joining date are not paid. Absences are unpaid days.
create or replace function public.payroll_calc_v1(p_employee uuid, p_month date)
returns table(days_in_month integer, eligible_days integer, absent_days integer, payable_days integer,
              rate numeric, gross numeric, outstanding_advance numeric, advance_deduction numeric, net numeric)
language plpgsql stable security definer set search_path = public as $$
declare
  e public.payroll_employees;
  m_start date := date_trunc('month', p_month)::date;
  m_end date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
  v_from date;
begin
  select * into e from public.payroll_employees where id = p_employee;
  if not found then raise exception 'Employee not found'; end if;
  days_in_month := (m_end - m_start) + 1;
  v_from := greatest(m_start, coalesce(e.joined_on, m_start));
  eligible_days := greatest(0, (m_end - v_from) + 1);
  select count(*)::integer into absent_days from public.payroll_absences a
    where a.employee_id = p_employee and a.absent_on between v_from and m_end;
  payable_days := greatest(0, eligible_days - absent_days);
  if e.pay_type = 'MONTHLY' then
    rate := e.monthly_salary;
    gross := round(e.monthly_salary * payable_days / days_in_month, 2);
  else
    rate := e.daily_wage;
    gross := round(e.daily_wage * payable_days, 2);
  end if;
  outstanding_advance := greatest(0, public.payroll_outstanding_advance_v1(p_employee));
  advance_deduction := least(outstanding_advance, gross);
  net := gross - advance_deduction;
  return next;
end; $$;

-- ---------------------------------------------------------------- owner functions

create or replace function public.payroll_save_employee_v1(
  p_id uuid, p_full_name text, p_pay_type text, p_monthly_salary numeric, p_daily_wage numeric,
  p_phone text default null, p_job_title text default null, p_joined_on date default null,
  p_profile_id uuid default null, p_active boolean default true)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_shop uuid := public.payroll_assert_owner_v1(); v_id uuid;
begin
  if nullif(trim(p_full_name), '') is null then raise exception 'Name is required'; end if;
  if p_pay_type not in ('MONTHLY','DAILY') then raise exception 'Choose monthly salary or daily wage'; end if;
  if p_pay_type = 'MONTHLY' and coalesce(p_monthly_salary, -1) < 0 then raise exception 'Enter the monthly salary'; end if;
  if p_pay_type = 'DAILY' and coalesce(p_daily_wage, -1) < 0 then raise exception 'Enter the daily wage'; end if;
  if p_profile_id is not null and not exists (select 1 from public.profiles where id = p_profile_id and shop_id = v_shop) then
    raise exception 'That app user is not in this shop';
  end if;
  if p_id is null then
    insert into public.payroll_employees(shop_id, profile_id, full_name, phone, job_title, pay_type, monthly_salary, daily_wage, joined_on, active, created_by)
    values (v_shop, p_profile_id, trim(p_full_name), nullif(trim(p_phone), ''), nullif(trim(p_job_title), ''), p_pay_type,
            case when p_pay_type = 'MONTHLY' then p_monthly_salary end, case when p_pay_type = 'DAILY' then p_daily_wage end,
            p_joined_on, coalesce(p_active, true), auth.uid())
    returning id into v_id;
    perform public.write_audit(v_shop, 'PAYROLL_EMPLOYEE_ADDED', 'payroll_employee', v_id::text, null, null, jsonb_build_object('pay_type', p_pay_type));
  else
    update public.payroll_employees set profile_id = p_profile_id, full_name = trim(p_full_name), phone = nullif(trim(p_phone), ''),
      job_title = nullif(trim(p_job_title), ''), pay_type = p_pay_type,
      monthly_salary = case when p_pay_type = 'MONTHLY' then p_monthly_salary end,
      daily_wage = case when p_pay_type = 'DAILY' then p_daily_wage end,
      joined_on = p_joined_on, active = coalesce(p_active, true), updated_at = now()
    where id = p_id and shop_id = v_shop
    returning id into v_id;
    if v_id is null then raise exception 'Employee not found'; end if;
    perform public.write_audit(v_shop, 'PAYROLL_EMPLOYEE_UPDATED', 'payroll_employee', v_id::text, null, null, jsonb_build_object('pay_type', p_pay_type, 'active', p_active));
  end if;
  return v_id;
end; $$;

create or replace function public.payroll_set_absence_v1(p_employee_id uuid, p_date date, p_absent boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_shop uuid := public.payroll_assert_owner_v1();
begin
  if not exists (select 1 from public.payroll_employees where id = p_employee_id and shop_id = v_shop) then raise exception 'Employee not found'; end if;
  if p_date is null or p_date > public.payroll_today_v1() then raise exception 'Absence date cannot be in the future'; end if;
  if exists (select 1 from public.payroll_payments where employee_id = p_employee_id and status = 'PAID'
             and pay_month = date_trunc('month', p_date)::date) then
    raise exception 'Salary for that month is already paid. Void the payment first to change attendance.';
  end if;
  if p_absent then
    insert into public.payroll_absences(shop_id, employee_id, absent_on, note, created_by)
    values (v_shop, p_employee_id, p_date, nullif(trim(p_note), ''), auth.uid())
    on conflict (employee_id, absent_on) do update set note = excluded.note;
  else
    delete from public.payroll_absences where employee_id = p_employee_id and absent_on = p_date;
  end if;
end; $$;

create or replace function public.payroll_add_advance_v1(p_employee_id uuid, p_amount numeric, p_given_on date, p_payment_method text, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_shop uuid := public.payroll_assert_owner_v1(); e public.payroll_employees; v_exp uuid; v_id uuid;
begin
  select * into e from public.payroll_employees where id = p_employee_id and shop_id = v_shop;
  if not found then raise exception 'Employee not found'; end if;
  if coalesce(p_amount, 0) <= 0 then raise exception 'Advance amount must be positive'; end if;
  perform public.payroll_check_method_v1(p_payment_method);
  insert into public.expenses(shop_id, category_id, expense_date, amount, description, payment_method, reference_number, status, entered_by)
  values (v_shop, public.payroll_salary_category_v1(v_shop), coalesce(p_given_on, public.payroll_today_v1()), round(p_amount, 2),
          'Salary advance - ' || e.full_name, p_payment_method, 'PAYROLL-ADVANCE', 'ACTIVE', auth.uid())
  returning id into v_exp;
  insert into public.payroll_advances(shop_id, employee_id, given_on, amount, payment_method, note, expense_id, created_by)
  values (v_shop, p_employee_id, coalesce(p_given_on, public.payroll_today_v1()), round(p_amount, 2), p_payment_method, nullif(trim(p_note), ''), v_exp, auth.uid())
  returning id into v_id;
  perform public.write_audit(v_shop, 'PAYROLL_ADVANCE_GIVEN', 'payroll_advance', v_id::text, null, null, jsonb_build_object('amount', p_amount, 'employee_id', p_employee_id));
  return v_id;
end; $$;

create or replace function public.payroll_void_advance_v1(p_advance_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_shop uuid := public.payroll_assert_owner_v1(); a public.payroll_advances;
begin
  if nullif(trim(p_reason), '') is null then raise exception 'Reason is required'; end if;
  select * into a from public.payroll_advances where id = p_advance_id and shop_id = v_shop and status = 'ACTIVE' for update;
  if not found then raise exception 'Active advance not found'; end if;
  if public.payroll_outstanding_advance_v1(a.employee_id) < a.amount then
    raise exception 'Part of this advance was already taken back from a salary. Void that salary payment first.';
  end if;
  update public.payroll_advances set status = 'VOID', void_reason = trim(p_reason), voided_by = auth.uid(), voided_at = now() where id = a.id;
  if a.expense_id is not null then
    update public.expenses set status = 'VOID', voided_by = auth.uid(), void_reason = 'Payroll advance voided: ' || trim(p_reason), voided_at = now()
    where id = a.expense_id and status = 'ACTIVE';
  end if;
  perform public.write_audit(v_shop, 'PAYROLL_ADVANCE_VOIDED', 'payroll_advance', a.id::text, null, null, jsonb_build_object('reason', p_reason));
end; $$;

-- The month sheet: every active employee, plus anyone paid that month.
create or replace function public.payroll_month_v1(p_month date)
returns table(employee_id uuid, full_name text, job_title text, phone text, pay_type text, active boolean,
              rate numeric, days_in_month integer, eligible_days integer, absent_days integer, payable_days integer,
              gross numeric, outstanding_advance numeric, advance_deduction numeric, net numeric,
              payment_id uuid, paid_on date, payment_method text)
language plpgsql stable security definer set search_path = public as $$
declare v_shop uuid := public.payroll_assert_owner_v1(); m date := date_trunc('month', p_month)::date; e record; c record; p public.payroll_payments;
begin
  for e in select * from public.payroll_employees pe where pe.shop_id = v_shop
           and (pe.active or exists (select 1 from public.payroll_payments pp where pp.employee_id = pe.id and pp.pay_month = m and pp.status = 'PAID'))
           order by pe.active desc, pe.full_name loop
    select * into p from public.payroll_payments pp where pp.employee_id = e.id and pp.pay_month = m and pp.status = 'PAID';
    employee_id := e.id; full_name := e.full_name; job_title := e.job_title; phone := e.phone; pay_type := e.pay_type; active := e.active;
    if p.id is not null then
      -- paid: show exactly what was paid
      rate := p.rate; days_in_month := p.days_in_month; eligible_days := p.eligible_days; absent_days := p.absent_days;
      payable_days := p.payable_days; gross := p.gross; advance_deduction := p.advance_deduction; net := p.net;
      outstanding_advance := greatest(0, public.payroll_outstanding_advance_v1(e.id));
      payment_id := p.id; paid_on := p.paid_on; payment_method := p.payment_method;
    else
      select * into c from public.payroll_calc_v1(e.id, m);
      rate := c.rate; days_in_month := c.days_in_month; eligible_days := c.eligible_days; absent_days := c.absent_days;
      payable_days := c.payable_days; gross := c.gross; outstanding_advance := c.outstanding_advance;
      advance_deduction := c.advance_deduction; net := c.net;
      payment_id := null; paid_on := null; payment_method := null;
    end if;
    return next;
    p := null;
  end loop;
end; $$;

create or replace function public.payroll_pay_v1(p_employee_id uuid, p_month date, p_payment_method text, p_paid_on date default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_shop uuid := public.payroll_assert_owner_v1(); e public.payroll_employees; m date := date_trunc('month', p_month)::date;
        c record; v_exp uuid; v_id uuid; v_paid date := coalesce(p_paid_on, public.payroll_today_v1());
begin
  select * into e from public.payroll_employees where id = p_employee_id and shop_id = v_shop for update;
  if not found then raise exception 'Employee not found'; end if;
  if m > date_trunc('month', public.payroll_today_v1())::date then raise exception 'Cannot pay a future month'; end if;
  if v_paid > public.payroll_today_v1() then raise exception 'Paid date cannot be in the future'; end if;
  perform public.payroll_check_method_v1(p_payment_method);
  if exists (select 1 from public.payroll_payments where employee_id = e.id and pay_month = m and status = 'PAID') then
    raise exception 'Salary for this month is already paid';
  end if;
  select * into c from public.payroll_calc_v1(e.id, m);
  if c.net > 0 then
    insert into public.expenses(shop_id, category_id, expense_date, amount, description, payment_method, reference_number, status, entered_by)
    values (v_shop, public.payroll_salary_category_v1(v_shop), v_paid, c.net,
            'Salary ' || to_char(m, 'Mon YYYY') || ' - ' || e.full_name, p_payment_method, 'PAYROLL-' || to_char(m, 'YYYY-MM'), 'ACTIVE', auth.uid())
    returning id into v_exp;
  end if;
  insert into public.payroll_payments(shop_id, employee_id, pay_month, pay_type, rate, days_in_month, eligible_days, absent_days, payable_days,
                                      gross, advance_deduction, net, payment_method, paid_on, expense_id, created_by)
  values (v_shop, e.id, m, e.pay_type, c.rate, c.days_in_month, c.eligible_days, c.absent_days, c.payable_days,
          c.gross, c.advance_deduction, c.net, p_payment_method, v_paid, v_exp, auth.uid())
  returning id into v_id;
  perform public.write_audit(v_shop, 'PAYROLL_SALARY_PAID', 'payroll_payment', v_id::text, null, null,
    jsonb_build_object('employee_id', e.id, 'month', m, 'gross', c.gross, 'advance_deduction', c.advance_deduction, 'net', c.net));
  return v_id;
end; $$;

create or replace function public.payroll_void_payment_v1(p_payment_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v_shop uuid := public.payroll_assert_owner_v1(); p public.payroll_payments;
begin
  if nullif(trim(p_reason), '') is null then raise exception 'Reason is required'; end if;
  select * into p from public.payroll_payments where id = p_payment_id and shop_id = v_shop and status = 'PAID' for update;
  if not found then raise exception 'Paid salary not found'; end if;
  update public.payroll_payments set status = 'VOID', void_reason = trim(p_reason), voided_by = auth.uid(), voided_at = now() where id = p.id;
  if p.expense_id is not null then
    update public.expenses set status = 'VOID', voided_by = auth.uid(), void_reason = 'Payroll salary voided: ' || trim(p_reason), voided_at = now()
    where id = p.expense_id and status = 'ACTIVE';
  end if;
  perform public.write_audit(v_shop, 'PAYROLL_SALARY_VOIDED', 'payroll_payment', p.id::text, null, null, jsonb_build_object('reason', p_reason));
end; $$;

-- Function access: helpers are internal; owner functions are for signed-in users (each checks ADMIN).
revoke all on function public.payroll_assert_owner_v1() from public, anon, authenticated;
revoke all on function public.payroll_today_v1() from public, anon, authenticated;
revoke all on function public.payroll_salary_category_v1(uuid) from public, anon, authenticated;
revoke all on function public.payroll_check_method_v1(text) from public, anon, authenticated;
revoke all on function public.payroll_outstanding_advance_v1(uuid) from public, anon, authenticated;
revoke all on function public.payroll_calc_v1(uuid, date) from public, anon, authenticated;
revoke all on function public.payroll_save_employee_v1(uuid, text, text, numeric, numeric, text, text, date, uuid, boolean) from public, anon;
revoke all on function public.payroll_set_absence_v1(uuid, date, boolean, text) from public, anon;
revoke all on function public.payroll_add_advance_v1(uuid, numeric, date, text, text) from public, anon;
revoke all on function public.payroll_void_advance_v1(uuid, text) from public, anon;
revoke all on function public.payroll_month_v1(date) from public, anon;
revoke all on function public.payroll_pay_v1(uuid, date, text, date) from public, anon;
revoke all on function public.payroll_void_payment_v1(uuid, text) from public, anon;
grant execute on function public.payroll_save_employee_v1(uuid, text, text, numeric, numeric, text, text, date, uuid, boolean) to authenticated;
grant execute on function public.payroll_set_absence_v1(uuid, date, boolean, text) to authenticated;
grant execute on function public.payroll_add_advance_v1(uuid, numeric, date, text, text) to authenticated;
grant execute on function public.payroll_void_advance_v1(uuid, text) to authenticated;
grant execute on function public.payroll_month_v1(date) to authenticated;
grant execute on function public.payroll_pay_v1(uuid, date, text, date) to authenticated;
grant execute on function public.payroll_void_payment_v1(uuid, text) to authenticated;
