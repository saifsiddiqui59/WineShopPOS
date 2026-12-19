-- Purchase planner: payday week and more of the India calendar.
-- 1. Payday week (1st-5th of the month) is learned from each shop's own sales and used in the forecast.
-- 2. Calendar adds Navratri / Garba-Dandiya, Ganpati visarjan and the IPL season (2027).
--    Existing shops get the new dates right away. Nothing is deleted. Safe to run more than once.

-- ------------------------------------------------------------------
-- Payday week: do the 1st-5th of the month sell more than other days, in this shop?
-- Uses the last 90 days of net sales (dry days left out). Needs 8 weeks of history and
-- 8 payday days; otherwise neutral. The other days are scaled down so the monthly total stays right.
-- ------------------------------------------------------------------
create or replace function public.purchase_payday_uplift_v2(p_shop uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_today date:=(now() at time zone 'Asia/Kolkata')::date;
  v_first date;
  v_from date;
  v_pay_avg numeric; v_other_avg numeric; v_all_avg numeric;
  v_pay_n integer; v_all_n integer;
  v_p numeric; v_o numeric; v_share numeric;
begin
  select min((s.created_at at time zone 'Asia/Kolkata')::date) into v_first
  from public.sales s where s.shop_id=p_shop and s.status<>'VOID';
  if v_first is null or v_today-v_first<56 then
    return jsonb_build_object('payday_multiplier',1,'other_multiplier',1,'samples',0,'status','LEARNING');
  end if;
  v_from:=greatest(v_first,v_today-90);

  with dd as (
    select g::date as d from generate_series(v_from,v_today-1,interval '1 day') g
    where not exists(select 1 from public.shop_demand_events e
                     where e.shop_id=p_shop and e.event_type='DRY_DAY' and g::date between e.start_date and e.end_date)
  ),
  u as (
    select x.d,sum(x.units) as units from (
      select (s.created_at at time zone 'Asia/Kolkata')::date as d,si.quantity::numeric as units
      from public.sale_items si join public.sales s on s.id=si.sale_id
      where s.shop_id=p_shop and s.status<>'VOID' and s.created_at>=(v_from::timestamp at time zone 'Asia/Kolkata')
      union all
      select (coalesce(rr.reviewed_at,rr.created_at) at time zone 'Asia/Kolkata')::date,-ri.quantity::numeric
      from public.sale_return_items ri join public.sale_return_requests rr on rr.id=ri.return_request_id
      where rr.shop_id=p_shop and rr.status='APPROVED'
        and coalesce(rr.reviewed_at,rr.created_at)>=(v_from::timestamp at time zone 'Asia/Kolkata')
    ) x group by 1
  ),
  t as (select dd.d,(extract(day from dd.d)<=5) as pay,coalesce(u.units,0) as units from dd left join u on u.d=dd.d)
  select avg(units) filter (where pay),avg(units) filter (where not pay),avg(units),
         count(*) filter (where pay),count(*)
  into v_pay_avg,v_other_avg,v_all_avg,v_pay_n,v_all_n
  from t;

  if coalesce(v_pay_n,0)<8 or coalesce(v_all_avg,0)<=0 then
    return jsonb_build_object('payday_multiplier',1,'other_multiplier',1,'samples',coalesce(v_pay_n,0),'status','LEARNING');
  end if;

  v_p:=v_pay_avg/v_all_avg;
  if v_p<1.08 then
    return jsonb_build_object('payday_multiplier',1,'other_multiplier',1,'samples',v_pay_n,'status','NO_EFFECT',
      'payday_avg',round(v_pay_avg,2),'other_avg',round(v_other_avg,2));
  end if;
  v_p:=least(v_p,1.5);
  v_share:=v_pay_n::numeric/v_all_n;
  v_o:=greatest((1-v_share*v_p)/(1-v_share),0.7);
  return jsonb_build_object('payday_multiplier',round(v_p,3),'other_multiplier',round(v_o,3),'samples',v_pay_n,
    'status','LEARNED','payday_avg',round(v_pay_avg,2),'other_avg',round(v_other_avg,2));
end;
$function$;

revoke all on function public.purchase_payday_uplift_v2(uuid) from public, anon, authenticated;

create or replace function public.purchase_plan_core_v2(p_shop uuid, p_horizon_days integer default 90)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid;
  v_today date:=(now() at time zone 'Asia/Kolkata')::date;
  v_horizon integer:=least(greatest(coalesce(p_horizon_days,90),30),180);
  v_lead integer:=4;
  v_safety integer:=2;
  v_cover integer:=14;
  v_eve numeric:=1.50;
  v_hist_start date;
  v_items jsonb;
  v_summary jsonb;
  v_questions jsonb;
  v_events jsonb;
  v_learned_eve jsonb;
  v_pay jsonb;
  v_pay_m numeric:=1;
  v_other_m numeric:=1;
begin
  v_shop:=p_shop;
  if v_shop is null then raise exception 'shop required'; end if;

  select coalesce(ss.purchase_plan_lead_days,4),coalesce(ss.purchase_plan_safety_days,2),
         coalesce(ss.purchase_plan_cover_days,14),coalesce(ss.purchase_plan_dry_eve_multiplier,1.50)
  into v_lead,v_safety,v_cover,v_eve
  from public.shop_settings ss where ss.shop_id=v_shop;
  v_lead:=coalesce(v_lead,4); v_safety:=coalesce(v_safety,2); v_cover:=coalesce(v_cover,14); v_eve:=coalesce(v_eve,1.50);

  select min((s.created_at at time zone 'Asia/Kolkata')::date) into v_hist_start
  from public.sales s where s.shop_id=v_shop and s.status<>'VOID';
  v_hist_start:=coalesce(v_hist_start,v_today);

  -- Payday week (1st-5th): learned from this shop's own sales; neutral until there is enough history.
  v_pay:=public.purchase_payday_uplift_v2(v_shop);
  v_pay_m:=coalesce((v_pay->>'payday_multiplier')::numeric,1);
  v_other_m:=coalesce((v_pay->>'other_multiplier')::numeric,1);

  with
  ev as (
    select e.* from public.shop_demand_events e
    where e.shop_id=v_shop and e.end_date>=v_today-90 and e.start_date<=v_today+v_horizon+90
  ),
  days as (
    select g::date as d,
      exists(select 1 from ev where ev.event_type='DRY_DAY' and g::date between ev.start_date and ev.end_date) as is_dry,
      exists(select 1 from ev where ev.event_type='DRY_DAY' and (g::date+1) between ev.start_date and ev.end_date) as next_dry,
      (extract(day from g)<=5) as is_payday,
      -- Rush on the day before a dry day; the owner can set it per dry day.
      (select max(case ev.demand_level when 'LOWER' then 1::numeric
                                       when 'MODERATE' then least(v_eve*1.25,4)
                                       when 'HIGH' then least(v_eve*1.6,4)
                                       else v_eve end)
       from ev where ev.event_type='DRY_DAY' and (g::date+1) between ev.start_date and ev.end_date) as eve_mult,
      (select coalesce(max(public.purchase_demand_multiplier_v1(ev.demand_level)) filter (where public.purchase_demand_multiplier_v1(ev.demand_level)>=1),
                       min(public.purchase_demand_multiplier_v1(ev.demand_level)),1)
       from ev where ev.event_type<>'DRY_DAY' and g::date between ev.start_date and ev.end_date) as fest_mult
    from generate_series(v_today-90,v_today+v_horizon+v_cover+v_safety+31,interval '1 day') g
  ),
  daily_units as (
    -- Net units: sales minus approved customer returns (dated when approved).
    select x.d, x.product_id, sum(x.units)::numeric as units
    from (
      select (s.created_at at time zone 'Asia/Kolkata')::date as d, si.product_id, si.quantity::numeric as units
      from public.sale_items si
      join public.sales s on s.id=si.sale_id
      where s.shop_id=v_shop and s.status<>'VOID'
        and s.created_at>=((v_today-90)::timestamp at time zone 'Asia/Kolkata')
      union all
      select (coalesce(rr.reviewed_at,rr.created_at) at time zone 'Asia/Kolkata')::date, ri.product_id, -ri.quantity::numeric
      from public.sale_return_items ri
      join public.sale_return_requests rr on rr.id=ri.return_request_id
      where rr.shop_id=v_shop and rr.status='APPROVED'
        and coalesce(rr.reviewed_at,rr.created_at)>=((v_today-90)::timestamp at time zone 'Asia/Kolkata')
    ) x
    group by 1,2
  ),
  open_days as (
    select
      count(*) filter (where d>=greatest(v_today-6,v_hist_start)) as od7,
      count(*) filter (where d>=greatest(v_today-29,v_hist_start)) as od30,
      count(*) filter (where d>=greatest(v_today-89,v_hist_start)) as od90
    from days where d<=v_today and not is_dry
  ),
  -- Shop-level weekday shape; used only once 8 weeks of history exist.
  shop_daily as (
    select dd.d, coalesce(sum(u.units),0) as units
    from days dd left join daily_units u on u.d=dd.d
    where dd.d between greatest(v_today-89,v_hist_start) and v_today-1 and not dd.is_dry
    group by dd.d
  ),
  dow as (
    select extract(isodow from sd.d)::integer as dw,
      case when (select count(*) from shop_daily)>=56 and (select avg(units) from shop_daily)>0
        then least(greatest(avg(sd.units)/(select avg(units) from shop_daily),0.6),1.6)
        else 1 end as factor
    from shop_daily sd group by 1
  ),
  day_mult as (
    select dd.d, dd.is_dry, dd.next_dry, dd.eve_mult, dd.fest_mult,
      case when dd.is_dry then 0::numeric
        else coalesce(w.factor,1)*dd.fest_mult*coalesce(dd.eve_mult,1)
             *(case when dd.is_payday then v_pay_m else v_other_m end)
      end as mult
    from days dd left join dow w on w.dw=extract(isodow from dd.d)::integer
  ),
  prod as (
    select p.id as product_id,p.product_name,p.brand,p.size_ml,
      greatest(coalesce(p.units_per_case,1),1)::integer as upc,
      coalesce(p.minimum_stock,0) as minimum_stock,
      coalesce(p.purchase_price,0)::numeric as list_cost,
      coalesce(i.quantity,0)::integer as stock
    from public.products p
    left join public.inventory i on i.shop_id=p.shop_id and i.product_id=p.id
    where p.shop_id=v_shop and p.active=true and p.quick_snack_price is null
  ),
  -- Out-of-stock days: a day with no sales while the shelf was empty is not "no demand".
  -- End-of-day stock comes from the nightly snapshot (taken just before midnight) when there is one,
  -- otherwise it is rebuilt backwards from today's stock, later net sales and later received lots.
  recv as (
    select l.product_id,(l.received_at at time zone 'Asia/Kolkata')::date as d,sum(l.received_quantity)::numeric as qty
    from public.inventory_receipt_lots l
    where l.shop_id=v_shop and l.received_at>=((v_today-90)::timestamp at time zone 'Asia/Kolkata')
    group by 1,2
  ),
  pd as (
    select pr.product_id,dd.d,dd.is_dry,pr.stock,
      coalesce(u.units,0) as units,coalesce(rc.qty,0) as recv_qty,fs.stock as snap_stock
    from prod pr
    cross join days dd
    left join daily_units u on u.product_id=pr.product_id and u.d=dd.d
    left join recv rc on rc.product_id=pr.product_id and rc.d=dd.d
    left join public.purchase_forecast_snapshots fs on fs.shop_id=v_shop and fs.product_id=pr.product_id and fs.snapshot_date=dd.d+1
    where dd.d between greatest(v_today-89,v_hist_start) and v_today
  ),
  pd2 as (
    select pd.*,
      pd.stock+coalesce(sum(pd.units) over w,0)-coalesce(sum(pd.recv_qty) over w,0) as rebuilt_stock
    from pd
    window w as (partition by pd.product_id order by pd.d desc rows between unbounded preceding and 1 preceding)
  ),
  oos as (
    select product_id,
      count(*) filter (where d>=v_today-6) as o7,
      count(*) filter (where d>=v_today-29) as o30,
      count(*) as o90
    from pd2
    where not is_dry and units<=0 and coalesce(snap_stock,rebuilt_stock)<=0
    group by product_id
  ),
  vel as (
    select pr.product_id,
      coalesce(sum(u.units) filter (where u.d>=v_today-6),0) as u7,
      coalesce(sum(u.units) filter (where u.d>=v_today-29),0) as u30,
      coalesce(sum(u.units),0) as u90
    from prod pr left join daily_units u on u.product_id=pr.product_id
    group by pr.product_id
  ),
  avail as (
    select v.*,
      greatest(o.od7-coalesce(x.o7,0),0) as a7,
      greatest(o.od30-coalesce(x.o30,0),0) as a30,
      greatest(o.od90-coalesce(x.o90,0),0) as a90,
      coalesce(x.o30,0) as oos_30
    from vel v cross join open_days o left join oos x on x.product_id=v.product_id
  ),
  avail2 as (
    -- Rates over in-stock days only; a window that was mostly out of stock falls back to the longer one.
    select a.*, greatest(a.u90/greatest(a.a90,1),0) as r90 from avail a
  ),
  avail3 as (
    select a.*, case when a.a30>=7 then greatest(a.u30/a.a30,0) else a.r90 end as r30 from avail2 a
  ),
  rate as (
    select a.*,
      0.3*a.r7+0.4*a.r30+0.3*a.r90 as base_daily,
      a.r7 as recent_daily,
      a.a90 as od90,
      case when a.a90>=60 and a.u90>=10 then 'HIGH'
           when a.a90>=21 and a.u90>=5 then 'MEDIUM'
           else 'LOW' end as confidence
    from (select a3.*, case when a3.a7>=3 then greatest(a3.u7/a3.a7,0) else a3.r30 end as r7 from avail3 a3) a
  ),
  po_lines as (
    select poi.product_id,po.status,po.expected_date,po.supplier_id,
      greatest(poi.ordered_quantity-poi.received_quantity,0)::integer as outstanding
    from public.purchase_order_items poi
    join public.purchase_orders po on po.id=poi.purchase_order_id
    where po.shop_id=v_shop
      and po.status in ('DRAFT','APPROVAL_PENDING','APPROVED','SENT','PARTIALLY_RECEIVED')
      and poi.ordered_quantity>poi.received_quantity
  ),
  po_sum as (
    select product_id,
      coalesce(sum(outstanding) filter (where status in ('DRAFT','APPROVAL_PENDING','APPROVED')),0)::integer as pending_qty,
      coalesce(sum(outstanding) filter (where status in ('SENT','PARTIALLY_RECEIVED') and expected_date is null),0)::integer as no_eta_qty,
      coalesce(sum(outstanding) filter (where status in ('SENT','PARTIALLY_RECEIVED')),0)::integer as committed_qty,
      min(expected_date) filter (where status in ('SENT','PARTIALLY_RECEIVED')) as earliest_eta
    from po_lines group by product_id
  ),
  inbound_by_day as (
    -- Sent POs without a date are assumed to arrive after the shop lead time.
    select product_id, greatest(coalesce(expected_date,v_today+v_lead),v_today) as d, sum(outstanding)::numeric as qty
    from po_lines where status in ('SENT','PARTIALLY_RECEIVED')
    group by 1,2
  ),
  cost_hist as (
    select pi.product_id,p.supplier_id,
      avg(coalesce(pi.landed_unit_cost,pi.purchase_price))::numeric as avg_cost,
      max(p.invoice_date) as last_date
    from public.purchase_items pi
    join public.purchases p on p.id=pi.purchase_id
    where p.shop_id=v_shop and p.invoice_date>=v_today-180 and p.supplier_id is not null
    group by 1,2
  ),
  best_supplier as (
    select distinct on (ch.product_id) ch.product_id,ch.supplier_id,ch.avg_cost
    from cost_hist ch
    join public.suppliers sp on sp.id=ch.supplier_id and sp.active=true
    order by ch.product_id,ch.avg_cost,ch.last_date desc,ch.supplier_id
  ),
  learned_lead as (
    select x.supplier_id,
      percentile_disc(0.5) within group (order by x.days) as median_days,
      count(*) as samples
    from (
      select po.supplier_id,
        (min(pu.invoice_date)-(coalesce(po.approved_at,po.created_at) at time zone 'Asia/Kolkata')::date) as days
      from public.purchase_orders po
      join public.purchases pu on pu.purchase_order_id=po.id and pu.shop_id=po.shop_id
      where po.shop_id=v_shop and po.created_at>=now()-interval '365 days'
      group by po.id,po.supplier_id,po.approved_at,po.created_at
    ) x
    where x.days between 0 and 60
    group by x.supplier_id
  ),
  base as (
    select pr.*,r.u7,r.u30,r.u90,r.base_daily,r.recent_daily,r.confidence,r.oos_30,
      coalesce(ps.pending_qty,0) as pending_qty,
      coalesce(ps.committed_qty,0) as committed_qty,
      coalesce(ps.no_eta_qty,0) as no_eta_qty,
      ps.earliest_eta,
      bs.supplier_id,sp.supplier_name,sp.mobile as supplier_mobile,
      coalesce(round(bs.avg_cost,2),nullif(pr.list_cost,0)) as unit_cost,
      case when bs.avg_cost is not null then 'RECENT_PURCHASES' when pr.list_cost>0 then 'PRODUCT_PURCHASE_PRICE' else 'UNKNOWN' end as cost_source,
      coalesce(sp.lead_time_days,
               case when ll.samples>=2 then least(greatest(ll.median_days,1),30) end,
               v_lead) as lead_days,
      case when sp.lead_time_days is not null then 'SUPPLIER_SETTING'
           when ll.samples>=2 then 'LEARNED_FROM_POS'
           else 'SHOP_DEFAULT' end as lead_source
    from prod pr
    join rate r on r.product_id=pr.product_id
    left join po_sum ps on ps.product_id=pr.product_id
    left join best_supplier bs on bs.product_id=pr.product_id
    left join public.suppliers sp on sp.id=bs.supplier_id
    left join learned_lead ll on ll.supplier_id=bs.supplier_id
  ),
  sim as (
    select b.product_id,dm.d,dm.is_dry,
      b.base_daily*dm.mult as demand,
      sum(b.base_daily*dm.mult) over w as cum_demand,
      b.stock+coalesce(sum(coalesce(ib.qty,0)) over w,0) as available
    from base b
    join day_mult dm on dm.d>=v_today
    left join inbound_by_day ib on ib.product_id=b.product_id and ib.d=dm.d
    where b.base_daily>0
    window w as (partition by b.product_id order by dm.d rows between unbounded preceding and current row)
  ),
  stockout as (
    select s.product_id,min(s.d) filter (where s.cum_demand>s.available and s.d<=v_today+v_horizon) as stockout_date
    from sim s group by s.product_id
  ),
  timing as (
    select b.*,so.stockout_date,
      -- latest open (non-dry) day at least safety days before the stockout
      (select max(dm.d) from day_mult dm
        where dm.d<=so.stockout_date-v_safety and dm.d>=v_today and not dm.is_dry) as need_arrival
    from base b left join stockout so on so.product_id=b.product_id
  ),
  timing2 as (
    select t.*,
      case when t.stockout_date is null then null
        else coalesce(t.need_arrival,v_today)-t.lead_days
          -(select count(*) from day_mult dm
             where dm.is_dry and dm.d>=coalesce(t.need_arrival,v_today)-t.lead_days and dm.d<coalesce(t.need_arrival,v_today))::integer
      end as order_by_raw
    from timing t
  ),
  timing3 as (
    select t.*,
      case when t.order_by_raw is null then null else greatest(t.order_by_raw,v_today) end as order_by,
      case when t.stockout_date is null then null
        else greatest(coalesce(t.need_arrival,v_today),v_today+t.lead_days) end as arrival
    from timing2 t
  ),
  -- Per-product totals in one pass each (joins, not per-row lookups, so 1,000+ products stay fast).
  sim_at as (
    select t.product_id,
      greatest(s.available-s.cum_demand,0) as stock_at_arrival,
      greatest(s.cum_demand-s.available,0) as short_before_arrival
    from timing3 t join sim s on s.product_id=t.product_id and s.d=t.arrival-1
  ),
  sim_win as (
    select t.product_id,sum(s.demand) as window_demand
    from timing3 t join sim s on s.product_id=t.product_id and s.d>=t.arrival and s.d<t.arrival+v_cover+v_safety
    group by t.product_id
  ),
  inb_win as (
    select t.product_id,sum(ib.qty) as window_inbound
    from timing3 t join inbound_by_day ib on ib.product_id=t.product_id and ib.d>=t.arrival and ib.d<t.arrival+v_cover+v_safety
    group by t.product_id
  ),
  -- Stock today versus what the next 14 days are expected to sell.
  sim_14 as (
    select s.product_id,sum(s.demand) as need_14d from sim s where s.d<v_today+14 group by s.product_id
  ),
  inb_14 as (
    select ib.product_id,sum(ib.qty) as inbound_14d from inbound_by_day ib where ib.d<v_today+14 group by ib.product_id
  ),
  qty as (
    select t.*,
      coalesce(sa.stock_at_arrival,t.stock::numeric) as stock_at_arrival,
      coalesce(sa.short_before_arrival,0) as short_before_arrival,
      coalesce(sw.window_demand,0) as window_demand,
      coalesce(iw.window_inbound,0) as window_inbound,
      coalesce(s14.need_14d,0) as need_14d,
      coalesce(i14.inbound_14d,0) as inbound_14d,
      (select string_agg(distinct e.title||case when e.event_type='DRY_DAY' then ' (dry day)'
                                              when e.demand_level='UNKNOWN' then ' (demand not confirmed)'
                                              else ' ('||lower(e.demand_level)||' demand)' end, ', ')
       from ev e where t.stockout_date is not null
         and e.end_date>=v_today and e.start_date<t.arrival+v_cover+v_safety) as events_in_window
    from timing3 t
    left join sim_at sa on sa.product_id=t.product_id
    left join sim_win sw on sw.product_id=t.product_id
    left join inb_win iw on iw.product_id=t.product_id
    left join sim_14 s14 on s14.product_id=t.product_id
    left join inb_14 i14 on i14.product_id=t.product_id
  ),
  final as (
    select q.*,
      case when q.stockout_date is null then 0
        else greatest(ceil(q.window_demand-q.stock_at_arrival-q.window_inbound-q.pending_qty),0)::integer end as need_units,
      case when q.base_daily>0 then round(q.stock/q.base_daily,1) end as days_cover,
      greatest(ceil(q.need_14d-q.stock-q.inbound_14d-q.pending_qty),0)::integer as short_14d
    from qty q
  ),
  classified as (
    select f.*,
      case when f.need_units<=0 then 0 else ceil(f.need_units::numeric/f.upc)::integer end as order_cases,
      (select dm.mult from day_mult dm where dm.d=v_today+1) as next_mult,
      case
        when f.u30=0 and f.stock>0 then 'AVOID'
        when f.base_daily>0 and f.stock/greatest(f.base_daily,f.recent_daily)>60 and f.stockout_date is null then 'AVOID'
        when f.stockout_date is null then 'OK'
        when f.order_by<=v_today then 'ORDER_NOW'
        when f.order_by<=v_today+7 then 'ORDER_7D'
        when f.order_by<=v_today+14 then 'ORDER_14D'
        else 'LATER'
      end as bucket
    from final f
    where f.base_daily>0 or f.stock>0
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'product_id',c.product_id,'product_name',c.product_name,'brand',c.brand,'size_ml',c.size_ml,
      'units_per_case',c.upc,'current_stock',c.stock,'minimum_stock',c.minimum_stock,
      'sold_7d',c.u7,'sold_30d',c.u30,'sold_90d',c.u90,
      'forecast_daily',round(c.base_daily,2),'recent_daily',round(c.recent_daily,2),
      'forecast_next_day',round(c.base_daily*coalesce(c.next_mult,1),2),'confidence',c.confidence,
      'days_cover',c.days_cover,'stockout_date',c.stockout_date,
      'days_left',case when c.stockout_date is not null then c.stockout_date-v_today end,
      'order_by',c.order_by,'order_in_days',case when c.order_by is not null then c.order_by-v_today end,
      'expected_arrival',c.arrival,'lead_days',c.lead_days,'lead_source',c.lead_source,
      'short_before_arrival',ceil(c.short_before_arrival)::integer,
      'pending_po_qty',c.pending_qty,'committed_inbound_qty',c.committed_qty,
      'no_eta_qty',c.no_eta_qty,'earliest_eta',c.earliest_eta,
      'order_units',c.order_cases*c.upc,'order_cases',c.order_cases,
      'supplier_id',c.supplier_id,'supplier_name',c.supplier_name,'supplier_mobile',c.supplier_mobile,
      'unit_cost',c.unit_cost,'cost_source',c.cost_source,
      'estimated_cost',case when c.unit_cost is not null then round(c.order_cases*c.upc*c.unit_cost,2) end,
      'blocked_value',case when c.bucket='AVOID' and c.unit_cost is not null then round(c.stock*c.unit_cost,2) end,
      'forecast_14d',round(c.need_14d,1),'short_14d',c.short_14d,'out_of_stock_days_30',c.oos_30,
      'stock_value',case when c.unit_cost is not null then round(c.stock*c.unit_cost,2) end,
      'bucket',c.bucket,
      'events',c.events_in_window,
      'reason',case
        when c.bucket='AVOID' and c.u30=0 then 'No sales in 30 days. Do not buy more until it moves.'
        when c.bucket='AVOID' then 'More than 60 days of stock on hand. Hold purchases.'
        when c.bucket='OK' then 'Stock lasts beyond the planning window.'
        when c.short_before_arrival>0 then
          format('Runs out on %s, before a %s-day delivery can arrive. Order today and ask the supplier to rush it.',
                 to_char(c.stockout_date,'DD Mon'),c.lead_days)
        else format('Runs out around %s. Order by %s so it arrives %s with %s safety day(s).',
                 to_char(c.stockout_date,'DD Mon'),to_char(c.order_by,'DD Mon'),
                 to_char(c.arrival,'DD Mon'),v_safety)
      end
        ||case when c.pending_qty>0 then format(' %s unit(s) already in a draft/approval PO are counted.',c.pending_qty) else '' end
        ||case when c.no_eta_qty>0 then format(' %s sent unit(s) have no expected date; confirm with the supplier.',c.no_eta_qty) else '' end
        ||case when c.events_in_window is not null and c.bucket not in ('OK','AVOID') then ' Includes: '||c.events_in_window||'.' else '' end
        ||case when c.confidence='LOW' and c.bucket not in ('OK','AVOID') then ' Little sales history yet; check the quantity.' else '' end
        ||case when c.oos_30>0 and c.bucket<>'AVOID' then format(' Was out of stock %s of the last 30 days; the forecast counts only days it was on the shelf.',c.oos_30) else '' end
    ) order by
      case c.bucket when 'ORDER_NOW' then 1 when 'ORDER_7D' then 2 when 'ORDER_14D' then 3 when 'LATER' then 4 when 'AVOID' then 5 else 6 end,
      c.order_by nulls last, c.days_cover nulls last, c.product_name),'[]'::jsonb)
  into v_items
  from (select * from classified order by
          case bucket when 'ORDER_NOW' then 1 when 'ORDER_7D' then 2 when 'ORDER_14D' then 3 when 'LATER' then 4 when 'AVOID' then 5 else 6 end,
          order_by nulls last, product_name
        limit 1000) c;

  select jsonb_build_object(
    'order_now',count(*) filter (where x->>'bucket'='ORDER_NOW'),
    'order_7d',count(*) filter (where x->>'bucket'='ORDER_7D'),
    'order_14d',count(*) filter (where x->>'bucket'='ORDER_14D'),
    'later',count(*) filter (where x->>'bucket'='LATER'),
    'ok',count(*) filter (where x->>'bucket'='OK'),
    'avoid',count(*) filter (where x->>'bucket'='AVOID'),
    'budget_14d',coalesce(round(sum((x->>'estimated_cost')::numeric) filter (where x->>'bucket' in ('ORDER_NOW','ORDER_7D','ORDER_14D')),2),0),
    'budget_30d',coalesce(round(sum((x->>'estimated_cost')::numeric) filter (where (x->>'order_in_days')::integer<=30),2),0),
    'blocked_value',coalesce(round(sum((x->>'blocked_value')::numeric),2),0),
    'missing_cost',count(*) filter (where x->>'bucket' in ('ORDER_NOW','ORDER_7D','ORDER_14D') and x->>'unit_cost' is null),
    'missing_supplier',count(*) filter (where x->>'bucket' in ('ORDER_NOW','ORDER_7D','ORDER_14D') and x->>'supplier_id' is null),
    'stock_units',coalesce(sum((x->>'current_stock')::numeric),0),
    'stock_value',coalesce(round(sum((x->>'stock_value')::numeric),2),0),
    'need_14d_units',coalesce(round(sum((x->>'forecast_14d')::numeric),1),0),
    'short_14d_units',coalesce(sum((x->>'short_14d')::numeric),0),
    'short_14d_products',count(*) filter (where (x->>'short_14d')::integer>0),
    'short_14d_cost',coalesce(round(sum((x->>'short_14d')::numeric*(x->>'unit_cost')::numeric) filter (where (x->>'short_14d')::integer>0),2),0)
  ) into v_summary
  from jsonb_array_elements(v_items) x;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id',e.id,'title',e.title,'event_type',e.event_type,'start_date',e.start_date,'end_date',e.end_date,
      'notes',e.notes,'days_away',e.start_date-v_today,
      'suggested_level',u->>'level','suggestion_ratio',(u->>'ratio')::numeric,
      'suggestion_title',u->>'title','suggestion_year',(u->>'year')::integer) order by e.start_date),'[]'::jsonb)
  into v_questions
  from public.shop_demand_events e
  left join lateral (select public.purchase_event_uplift_v2(v_shop,e.event_key,e.start_date) as u) lu on true
  where e.shop_id=v_shop and e.event_type<>'DRY_DAY' and e.demand_level='UNKNOWN'
    and e.end_date>=v_today and e.start_date<=v_today+45;

  v_learned_eve:=public.purchase_learned_dry_eve_v2(v_shop);

  select coalesce(jsonb_agg(jsonb_build_object(
      'id',e.id,'title',e.title,'event_type',e.event_type,'start_date',e.start_date,'end_date',e.end_date,
      'demand_level',e.demand_level,'days_away',e.start_date-v_today) order by e.start_date),'[]'::jsonb)
  into v_events
  from public.shop_demand_events e
  where e.shop_id=v_shop and e.end_date>=v_today and e.start_date<=v_today+45;

  return jsonb_build_object(
    'generated_on',v_today,
    'history_start',v_hist_start,
    'history_days',v_today-v_hist_start+1,
    'settings',jsonb_build_object('lead_days',v_lead,'safety_days',v_safety,'cover_days',v_cover,
      'dry_eve_multiplier',v_eve,'horizon_days',v_horizon,
      'learned_dry_eve_multiplier',(v_learned_eve->>'multiplier')::numeric,
      'learned_dry_eve_samples',coalesce((v_learned_eve->>'samples')::integer,0),
      'payday_multiplier',v_pay_m,
      'payday_samples',coalesce((v_pay->>'samples')::integer,0),
      'payday_status',v_pay->>'status'),
    'summary',v_summary,
    'owner_questions',v_questions,
    'upcoming_events',v_events,
    'items',v_items,
    'engine','v2'
  );
end;
$function$;

revoke all on function public.purchase_plan_core_v2(uuid,integer) from public, anon, authenticated;

create or replace function public.purchase_calendar_history_v2()
returns table(event_key text,title text,event_type text,d date,notes text)
language sql
immutable
set search_path to 'public'
as $function$
  values
    ('independence_day','Independence Day','DRY_DAY',date '2026-08-15','National dry day'),
    ('ganesh_chaturthi','Ganesh Chaturthi','FESTIVAL',date '2026-09-14',null),
    ('gandhi_jayanti','Gandhi Jayanti','DRY_DAY',date '2026-10-02','National dry day'),
    ('dussehra','Dussehra','FESTIVAL',date '2026-10-20','Some states observe 21 Oct'),
    ('navratri','Navratri / Garba-Dandiya nights','FESTIVAL',date '2026-10-11','9 nights to 19 Oct'),
    ('diwali','Diwali','FESTIVAL',date '2026-11-08',null);
$function$;

revoke all on function public.purchase_calendar_history_v2() from public, anon, authenticated;

create or replace function public.seed_demand_calendar_v1()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid;
  v_today date:=(now() at time zone 'Asia/Kolkata')::date;
  v_count integer:=0;
  v_past integer:=0;
begin
  v_shop:=public.purchase_plan_require_role_v1(true);

  insert into public.shop_demand_events(shop_id,event_key,title,event_type,start_date,end_date,demand_level,source,notes,created_by)
  select v_shop,c.event_key,c.title,c.event_type,c.d,coalesce(c.e,c.d),
         case when c.event_type='DRY_DAY' then 'NORMAL' else 'UNKNOWN' end,
         'INDIA_CALENDAR',c.notes,auth.uid()
  from (values
    ('christmas','Christmas','FESTIVAL',date '2026-12-25',null,null::date),
    ('new_years_eve','New Year''s Eve','FESTIVAL',date '2026-12-31',null,null::date),
    ('republic_day','Republic Day','DRY_DAY',date '2027-01-26','National dry day',null::date),
    ('eid_ul_fitr','Eid ul-Fitr','FESTIVAL',date '2027-03-10','Date can move by a day with the moon',null::date),
    ('holi','Holi','FESTIVAL',date '2027-03-22','Some states observe 23 Mar; several states declare Holi a dry day',null::date),
    ('ram_navami','Ram Navami','FESTIVAL',date '2027-04-15',null,null::date),
    ('independence_day','Independence Day','DRY_DAY',date '2027-08-15','National dry day',null::date),
    ('ganesh_chaturthi','Ganesh Chaturthi','FESTIVAL',date '2027-09-04',null,null::date),
    ('ipl_league','IPL season (league, first half)','LOCAL_EVENT',date '2027-03-27','Match nights sell more; MODERATE is usually right',date '2027-04-25'),
    ('ipl_league','IPL season (league, second half)','LOCAL_EVENT',date '2027-04-26','Match nights sell more; MODERATE is usually right',date '2027-05-24'),
    ('ipl_final','IPL playoffs and final','LOCAL_EVENT',date '2027-05-25','Final on 30 May',date '2027-05-30'),
    ('anant_chaturdashi','Ganpati visarjan (Anant Chaturdashi)','FESTIVAL',date '2027-09-14','Many districts declare this a dry day: change it to a dry day if yours does',null),
    ('navratri','Navratri / Garba-Dandiya nights','FESTIVAL',date '2027-09-30','9 nights; dates can shift by a day',date '2027-10-08'),
    ('gandhi_jayanti','Gandhi Jayanti','DRY_DAY',date '2027-10-02','National dry day',null::date),
    ('dussehra','Dussehra','FESTIVAL',date '2027-10-09','Some states observe 10 Oct',null::date),
    ('diwali','Diwali','FESTIVAL',date '2027-10-29','Kerala and Tamil Nadu observe 28 Oct',null::date),
    ('christmas','Christmas','FESTIVAL',date '2027-12-25',null,null::date),
    ('new_years_eve','New Year''s Eve','FESTIVAL',date '2027-12-31',null,null::date)
  ) as c(event_key,title,event_type,d,notes,e)
  where c.d>=v_today
  on conflict (shop_id,event_key,start_date) do nothing;
  get diagnostics v_count=row_count;

  -- Past dates are kept only as history (never asked about, never change the forecast ahead).
  insert into public.shop_demand_events(shop_id,event_key,title,event_type,start_date,end_date,demand_level,source,notes,created_by)
  select v_shop,h.event_key,h.title,h.event_type,h.d,h.d,
         case when h.event_type='DRY_DAY' then 'NORMAL' else 'UNKNOWN' end,'INDIA_CALENDAR',h.notes,auth.uid()
  from public.purchase_calendar_history_v2() h
  where h.d<v_today
  on conflict (shop_id,event_key,start_date) do nothing;
  get diagnostics v_past=row_count;

  perform public.write_audit(v_shop,'DEMAND_CALENDAR_SEEDED','demand_event',v_shop::text,null,null,
    jsonb_build_object('added',v_count,'history_added',v_past));
  return jsonb_build_object('added',v_count,'history_added',v_past);
end;
$function$;

revoke all on function public.seed_demand_calendar_v1() from public, anon;
grant execute on function public.seed_demand_calendar_v1() to authenticated;

-- Add the new dates for shops that already use the India calendar (owner-added events are left alone).
insert into public.shop_demand_events(shop_id,event_key,title,event_type,start_date,end_date,demand_level,source,notes)
select s.shop_id,c.event_key,c.title,c.event_type,c.d,c.e,'UNKNOWN','INDIA_CALENDAR',c.notes
from (select distinct shop_id from public.shop_demand_events where source='INDIA_CALENDAR') s
cross join (values
  ('ipl_league','IPL season (league, first half)','LOCAL_EVENT',date '2027-03-27',date '2027-04-25','Match nights sell more; MODERATE is usually right'),
  ('ipl_league','IPL season (league, second half)','LOCAL_EVENT',date '2027-04-26',date '2027-05-24','Match nights sell more; MODERATE is usually right'),
  ('ipl_final','IPL playoffs and final','LOCAL_EVENT',date '2027-05-25',date '2027-05-30','Final on 30 May'),
  ('anant_chaturdashi','Ganpati visarjan (Anant Chaturdashi)','FESTIVAL',date '2027-09-14',date '2027-09-14','Many districts declare this a dry day: change it to a dry day if yours does'),
  ('navratri','Navratri / Garba-Dandiya nights','FESTIVAL',date '2027-09-30',date '2027-10-08','9 nights; dates can shift by a day')
) as c(event_key,title,event_type,d,e,notes)
where c.d>=(now() at time zone 'Asia/Kolkata')::date
on conflict (shop_id,event_key,start_date) do nothing;
