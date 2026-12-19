-- Maharashtra FL/BR-II (beer shop) excise stock register: brand- and pack-wise account in bottles and bulk
-- litres, built from the stock ledger (stock_movements). Read-only, additive. Owner or manager.
-- Summary mode (p_daily = false): one row per product for the whole range.
-- Daily mode (p_daily = true): one row per product per India business date that had any stock movement.
-- opening + receipts - sales + other = closing, where "other" is every non-purchase, non-sale change
-- (customer returns, adjustments, counts, transfers), so the register always balances with real stock.
create or replace function public.excise_stock_register_v1(p_from date, p_to date, p_daily boolean default false)
returns table(business_date date, product_id uuid, product_name text, brand text, size_ml integer,
              opening bigint, receipts bigint, sales bigint, other bigint, closing bigint,
              receipt_refs text, sales_bulk_litres numeric, closing_bulk_litres numeric)
language plpgsql stable security definer set search_path = public as $$
declare v_shop uuid;
begin
  v_shop := public.assert_shop_access();
  perform public.assert_manager_or_admin();
  if p_from is null or p_to is null or p_to < p_from then raise exception 'Invalid date range'; end if;
  if p_to - p_from > 370 then raise exception 'Date range too long (max about one year)'; end if;
  return query
  with mv as (
    select m.product_id, (m.created_at at time zone 'Asia/Kolkata')::date d, m.created_at, m.movement_type,
           m.quantity_change::bigint qc, m.quantity_before::bigint qb, m.quantity_after::bigint qa, m.reference_type, m.reference_id
    from public.stock_movements m where m.shop_id = v_shop
  ), days as (
    -- the periods to report: the whole range, or each date with a movement per product
    select distinct case when p_daily then mv.d end pd, mv.product_id from mv where mv.d between p_from and p_to
    union
    select null::date, p.id from public.products p
      where p.shop_id = v_shop and p.active and not p_daily and p.quick_snack_price is null
  ), per as (
    select dy.pd, dy.product_id,
      coalesce(dy.pd, p_from) f, coalesce(dy.pd, p_to) t
    from days dy
  ), calc as (
    select per.pd, per.product_id,
      coalesce(
        (select x.qa from mv x where x.product_id = per.product_id and x.d < per.f order by x.created_at desc limit 1),
        (select x.qb from mv x where x.product_id = per.product_id and x.d >= per.f order by x.created_at limit 1),
        (select i.quantity::bigint from public.inventory i where i.shop_id = v_shop and i.product_id = per.product_id),
        0) op,
      coalesce((select sum(x.qc) from mv x where x.product_id = per.product_id and x.d between per.f and per.t and x.movement_type = 'PURCHASE' and x.qc > 0), 0)::bigint rc,
      coalesce((select -sum(x.qc) from mv x where x.product_id = per.product_id and x.d between per.f and per.t and x.movement_type = 'SALE'), 0)::bigint sl,
      (select string_agg(distinct coalesce(nullif(pu.invoice_number, ''), pu.purchase_number), ', ')
         from mv x join public.purchases pu on pu.id = x.reference_id
         where x.product_id = per.product_id and x.d between per.f and per.t and x.reference_type = 'PURCHASE') refs,
      coalesce(
        (select x.qa from mv x where x.product_id = per.product_id and x.d <= per.t order by x.created_at desc limit 1),
        (select x.qb from mv x where x.product_id = per.product_id and x.d > per.t order by x.created_at limit 1),
        (select i.quantity::bigint from public.inventory i where i.shop_id = v_shop and i.product_id = per.product_id),
        0) cl
    from per
  )
  select c.pd, c.product_id, pr.product_name, coalesce(pr.brand, ''), pr.size_ml,
    c.op, c.rc, c.sl, (c.cl - c.op - c.rc + c.sl)::bigint, c.cl, coalesce(c.refs, ''),
    round(c.sl * coalesce(pr.size_ml, 0) / 1000.0, 3), round(c.cl * coalesce(pr.size_ml, 0) / 1000.0, 3)
  from calc c join public.products pr on pr.id = c.product_id and pr.shop_id = v_shop
  where pr.quick_snack_price is null
  order by c.pd nulls first, coalesce(pr.brand, ''), pr.product_name, pr.size_ml;
end; $$;
revoke all on function public.excise_stock_register_v1(date, date, boolean) from public, anon;
grant execute on function public.excise_stock_register_v1(date, date, boolean) to authenticated;
