-- F04: per-cashier performance for the owner (read-only, additive, ADMIN only).
-- For each person who billed or ran a shift in the India business-date range:
-- bills, gross sales, approved returns, net sales, average bill, discounts, voided bills, closed shifts and
-- total / largest cash difference. Same sale rules as the rest of the app: VOID sales are excluded from sales,
-- approved return requests count on the date they were approved.
create or replace function public.owner_staff_performance_v1(p_from date, p_to date)
returns table(cashier_id uuid, full_name text, role text, bills bigint, gross_sales numeric, returns_value numeric,
              net_sales numeric, avg_bill numeric, discounts numeric, void_bills bigint, void_value numeric,
              shifts_closed bigint, cash_difference numeric, worst_cash_difference numeric)
language plpgsql stable security definer set search_path = public as $$
declare v_shop uuid;
begin
  v_shop := public.assert_shop_access();
  if public.current_user_role() is distinct from 'ADMIN' then raise exception 'Owner (Admin) role required'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'Invalid date range'; end if;
  if p_to - p_from > 370 then raise exception 'Date range too long (max about one year)'; end if;
  return query
  with s as (
    select x.cashier_id,
      count(*) filter (where x.status <> 'VOID') bills,
      coalesce(sum(x.grand_total) filter (where x.status <> 'VOID'), 0) gross_sales,
      coalesce(sum(x.discount) filter (where x.status <> 'VOID'), 0) discounts,
      count(*) filter (where x.status = 'VOID') void_bills,
      coalesce(sum(x.grand_total) filter (where x.status = 'VOID'), 0) void_value
    from public.sales x
    where x.shop_id = v_shop and (x.created_at at time zone 'Asia/Kolkata')::date between p_from and p_to
    group by x.cashier_id
  ), r as (
    select x.cashier_id, coalesce(sum(rr.total_refund), 0) returns_value
    from public.sale_return_requests rr join public.sales x on x.id = rr.sale_id
    where rr.shop_id = v_shop and rr.status = 'APPROVED'
      and (coalesce(rr.reviewed_at, rr.created_at) at time zone 'Asia/Kolkata')::date between p_from and p_to
    group by x.cashier_id
  ), sh as (
    select c.cashier_id, count(*) shifts_closed, coalesce(sum(c.cash_difference), 0) cash_difference,
      (array_agg(c.cash_difference order by abs(coalesce(c.cash_difference, 0)) desc))[1] worst
    from public.cashier_shifts c
    where c.shop_id = v_shop and c.status = 'CLOSED' and c.business_date between p_from and p_to
    group by c.cashier_id
  ), ids as (
    select s.cashier_id from s union select r.cashier_id from r union select sh.cashier_id from sh
  )
  select i.cashier_id, coalesce(p.full_name, 'Unknown user'), coalesce(p.role, ''),
    coalesce(s.bills, 0), round(coalesce(s.gross_sales, 0), 2), round(coalesce(r.returns_value, 0), 2),
    round(coalesce(s.gross_sales, 0) - coalesce(r.returns_value, 0), 2),
    case when coalesce(s.bills, 0) > 0 then round(s.gross_sales / s.bills, 2) else 0 end,
    round(coalesce(s.discounts, 0), 2), coalesce(s.void_bills, 0), round(coalesce(s.void_value, 0), 2),
    coalesce(sh.shifts_closed, 0), round(coalesce(sh.cash_difference, 0), 2), round(coalesce(sh.worst, 0), 2)
  from ids i
  left join s on s.cashier_id = i.cashier_id
  left join r on r.cashier_id = i.cashier_id
  left join sh on sh.cashier_id = i.cashier_id
  left join public.profiles p on p.id = i.cashier_id and p.shop_id = v_shop
  where i.cashier_id is not null
  order by 7 desc, 2;
end; $$;
revoke all on function public.owner_staff_performance_v1(date, date) from public, anon;
grant execute on function public.owner_staff_performance_v1(date, date) to authenticated;
