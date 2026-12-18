-- F02 Invoice-wise profit report (owner only, read-only, additive).
-- Uses the same revenue and cost rules as public.profit_by_product:
--   revenue per line = line_total scaled to the invoice grand_total (bill discounts reflected),
--   cost per line    = fifo_line_cost, falling back to quantity * cost_price_snapshot,
--   returns          = APPROVED return items (refund and fifo_unit_cost cost), VOID sales excluded.
-- Difference by design: returns are attached to the ORIGINAL invoice, whatever date they were
-- approved on, so each invoice shows its own final profit. profit_by_product books a return on
-- its approval date. The two reports match when sale and return fall in the same period.
-- New functions get no PUBLIC or anon execute; access is limited to signed-in owners (ADMIN).

create or replace function public.invoice_profit_report_v1(
  p_from date default (((now() at time zone 'Asia/Kolkata')::date)-29),
  p_to date default ((now() at time zone 'Asia/Kolkata')::date),
  p_search text default null,
  p_loss_only boolean default false,
  p_limit integer default 500,
  p_offset integer default 0
)
returns table(
  sale_id uuid, invoice_number text, sale_date date, sold_at timestamptz,
  line_count bigint, units bigint,
  selling_value numeric, invoice_discount numeric, net_value numeric,
  returns_value numeric, net_revenue numeric,
  cogs numeric, returns_cogs numeric, net_cogs numeric,
  gross_profit numeric, margin_pct numeric, total_rows bigint
)
language plpgsql
stable security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_shop uuid;
  v_limit integer := least(greatest(coalesce(p_limit,500),1),1000);
  v_offset integer := greatest(coalesce(p_offset,0),0);
  v_search text := nullif(btrim(coalesce(p_search,'')),'');
begin
  v_shop := public.assert_shop_access();
  if public.current_user_role() <> 'ADMIN' then raise exception 'Owner access required'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'Invalid date range'; end if;
  if p_to - p_from > 366 then raise exception 'Date range too large (maximum 367 days)'; end if;

  return query
  with base as (
    select s.id as sid, s.invoice_number as inv, s.created_at as sold,
      (s.created_at at time zone 'Asia/Kolkata')::date as sdate,
      count(si.id) as lines,
      coalesce(sum(si.quantity),0) as qty,
      coalesce(sum(si.line_total),0) as sell,
      coalesce(sum(case when coalesce(s.subtotal,0)>0 then si.line_total*s.grand_total/s.subtotal else si.line_total end),0) as net,
      coalesce(sum(coalesce(si.fifo_line_cost,si.quantity*coalesce(si.cost_price_snapshot,0))),0) as cost
    from public.sales s
    join public.sale_items si on si.sale_id=s.id and si.shop_id=s.shop_id
    where s.shop_id=v_shop
      and s.status<>'VOID'
      and (s.created_at at time zone 'Asia/Kolkata')::date between p_from and p_to
      and (v_search is null or position(lower(v_search) in lower(coalesce(s.invoice_number,'')))>0)
    group by s.id,s.invoice_number,s.created_at
  ), ret as (
    select rr.sale_id as sid,
      coalesce(sum(ri.line_refund),0) as rv,
      coalesce(sum(ri.quantity*coalesce(si.fifo_unit_cost,si.cost_price_snapshot,0)),0) as rc
    from public.sale_return_requests rr
    join public.sale_return_items ri on ri.return_request_id=rr.id and ri.shop_id=rr.shop_id
    join public.sale_items si on si.id=ri.sale_item_id and si.shop_id=ri.shop_id
    where rr.shop_id=v_shop and rr.status='APPROVED'
      and rr.sale_id in (select b.sid from base b)
    group by rr.sale_id
  ), calc as (
    select b.sid, b.inv, b.sdate, b.sold, b.lines, b.qty,
      round(b.sell,2) as sell,
      round(b.net,2) as net,
      round(coalesce(r.rv,0),2) as rv,
      round(b.cost,2) as cost,
      round(coalesce(r.rc,0),2) as rc
    from base b left join ret r on r.sid=b.sid
  ), fin as (
    select c.*, c.net-c.rv as nrev, c.cost-c.rc as ncost, c.net-c.rv-(c.cost-c.rc) as gp
    from calc c
  )
  select f.sid, f.inv, f.sdate, f.sold, f.lines, f.qty,
    f.sell, f.sell-f.net, f.net,
    f.rv, f.nrev,
    f.cost, f.rc, f.ncost,
    f.gp,
    case when f.nrev<>0 then round(f.gp/f.nrev*100,2) else 0 end,
    count(*) over()
  from fin f
  where (not coalesce(p_loss_only,false)) or f.gp<0
  order by f.sold desc, f.sid
  limit v_limit offset v_offset;
end;
$$;

create or replace function public.invoice_profit_lines_v1(p_sale_id uuid)
returns table(
  sale_item_id uuid, product_id uuid, product_name text, barcode text,
  quantity integer, unit_price numeric, selling_value numeric, net_value numeric,
  unit_cost numeric, cogs numeric,
  returned_quantity bigint, returns_value numeric, returns_cogs numeric,
  net_revenue numeric, net_cogs numeric, gross_profit numeric, margin_pct numeric
)
language plpgsql
stable security definer
set search_path = public
as $$
#variable_conflict use_column
declare v_shop uuid;
begin
  v_shop := public.assert_shop_access();
  if public.current_user_role() <> 'ADMIN' then raise exception 'Owner access required'; end if;

  return query
  with lines as (
    select si.id as iid, si.product_id as pid, si.product_name_snapshot as pname, si.barcode_snapshot as bc,
      si.quantity as qty, si.unit_price as up, si.line_total as sell,
      round(case when coalesce(s.subtotal,0)>0 then si.line_total*s.grand_total/s.subtotal else si.line_total end,2) as net,
      coalesce(si.fifo_unit_cost,si.cost_price_snapshot,0) as ucost,
      round(coalesce(si.fifo_line_cost,si.quantity*coalesce(si.cost_price_snapshot,0)),2) as cost,
      si.created_at as made
    from public.sale_items si
    join public.sales s on s.id=si.sale_id and s.shop_id=si.shop_id
    where si.shop_id=v_shop and si.sale_id=p_sale_id and s.status<>'VOID'
  ), ret as (
    select ri.sale_item_id as iid, coalesce(sum(ri.quantity),0) as rq,
      coalesce(sum(ri.line_refund),0) as rv,
      coalesce(sum(ri.quantity*coalesce(si.fifo_unit_cost,si.cost_price_snapshot,0)),0) as rc
    from public.sale_return_items ri
    join public.sale_return_requests rr on rr.id=ri.return_request_id and rr.shop_id=ri.shop_id
    join public.sale_items si on si.id=ri.sale_item_id and si.shop_id=ri.shop_id
    where rr.shop_id=v_shop and rr.status='APPROVED' and rr.sale_id=p_sale_id
    group by ri.sale_item_id
  )
  select l.iid, l.pid, l.pname, l.bc, l.qty, l.up, l.sell, l.net, l.ucost, l.cost,
    coalesce(r.rq,0)::bigint, round(coalesce(r.rv,0),2), round(coalesce(r.rc,0),2),
    l.net-round(coalesce(r.rv,0),2),
    l.cost-round(coalesce(r.rc,0),2),
    (l.net-round(coalesce(r.rv,0),2))-(l.cost-round(coalesce(r.rc,0),2)),
    case when l.net-round(coalesce(r.rv,0),2)<>0
      then round(((l.net-round(coalesce(r.rv,0),2))-(l.cost-round(coalesce(r.rc,0),2)))/(l.net-round(coalesce(r.rv,0),2))*100,2)
      else 0 end
  from lines l left join ret r on r.iid=l.iid
  order by l.made, l.iid;
end;
$$;

revoke all on function public.invoice_profit_report_v1(date,date,text,boolean,integer,integer) from public, anon;
revoke all on function public.invoice_profit_lines_v1(uuid) from public, anon;
grant execute on function public.invoice_profit_report_v1(date,date,text,boolean,integer,integer) to authenticated;
grant execute on function public.invoice_profit_lines_v1(uuid) to authenticated;
