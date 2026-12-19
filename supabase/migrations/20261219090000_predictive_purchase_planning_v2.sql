-- Predictive purchase planning V2
--  * returns are taken out of demand
--  * overstock ("hold") is judged against the faster of the blended and last-7-day pace
--  * festival answers are suggested from how the same festival sold last time
--  * a learned dry-day-eve multiplier is shown as a suggestion
--  * a nightly snapshot of tomorrow's forecast, and an accuracy report against what really sold
-- Additive only: one new table, new functions, predictive_purchase_plan_v1 becomes a thin wrapper
-- with the same signature and grants. Safe to run more than once.

-- ------------------------------------------------------------------
-- Net units sold by the whole shop over a date range (sales minus approved returns)
-- ------------------------------------------------------------------
create or replace function public.purchase_shop_units_v2(p_shop uuid, p_from date, p_to date)
returns numeric
language sql
stable
security definer
set search_path to 'public'
as $function$
  select coalesce((
    select sum(si.quantity) from public.sale_items si join public.sales s on s.id=si.sale_id
    where s.shop_id=p_shop and s.status<>'VOID'
      and s.created_at>=(p_from::timestamp at time zone 'Asia/Kolkata')
      and s.created_at<((p_to+1)::timestamp at time zone 'Asia/Kolkata')),0)
  - coalesce((
    select sum(ri.quantity) from public.sale_return_items ri
    join public.sale_return_requests rr on rr.id=ri.return_request_id
    where rr.shop_id=p_shop and rr.status='APPROVED'
      and coalesce(rr.reviewed_at,rr.created_at)>=(p_from::timestamp at time zone 'Asia/Kolkata')
      and coalesce(rr.reviewed_at,rr.created_at)<((p_to+1)::timestamp at time zone 'Asia/Kolkata')),0);
$function$;

-- ------------------------------------------------------------------
-- How did the last occurrence of this festival sell, versus the 4 weeks before it?
-- ------------------------------------------------------------------
create or replace function public.purchase_event_uplift_v2(p_shop uuid, p_event_key text, p_before date)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_today date:=(now() at time zone 'Asia/Kolkata')::date;
  r record;
  v_hist date;
  v_from date;
  v_base_days integer;
  v_base numeric;
  v_event numeric;
  v_ratio numeric;
begin
  select e.* into r from public.shop_demand_events e
  where e.shop_id=p_shop and e.event_key=p_event_key and e.event_type<>'DRY_DAY'
    and e.end_date<least(p_before,v_today)
  order by e.start_date desc limit 1;
  if not found then return null; end if;

  select min((s.created_at at time zone 'Asia/Kolkata')::date) into v_hist
  from public.sales s where s.shop_id=p_shop and s.status<>'VOID';
  if v_hist is null or v_hist>r.start_date-14 then return null; end if;

  v_from:=greatest(r.start_date-28,v_hist);
  -- dry days in the baseline had no sales by law; leave them out of the average
  select (r.start_date-v_from)-count(*) into v_base_days
  from public.shop_demand_events d
  cross join lateral generate_series(greatest(d.start_date,v_from),least(d.end_date,r.start_date-1),interval '1 day') g
  where d.shop_id=p_shop and d.event_type='DRY_DAY' and d.start_date<=r.start_date-1 and d.end_date>=v_from;
  if v_base_days<14 then return null; end if;

  v_base:=public.purchase_shop_units_v2(p_shop,v_from,r.start_date-1)/v_base_days;
  if v_base<=0 then return null; end if;
  v_event:=public.purchase_shop_units_v2(p_shop,r.start_date,r.end_date)/(r.end_date-r.start_date+1);
  v_ratio:=round(v_event/v_base,2);

  return jsonb_build_object(
    'ratio',v_ratio,
    'level',case when v_ratio<0.9 then 'LOWER' when v_ratio<1.15 then 'NORMAL'
                 when v_ratio<1.45 then 'MODERATE' else 'HIGH' end,
    'title',r.title,
    'year',extract(year from r.start_date)::integer);
end;
$function$;

-- ------------------------------------------------------------------
-- How much more sold on the day before past dry days (last 365 days)?
-- ------------------------------------------------------------------
create or replace function public.purchase_learned_dry_eve_v2(p_shop uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_today date:=(now() at time zone 'Asia/Kolkata')::date;
  v_hist date;
  r record;
  v_base numeric;
  v_eve numeric;
  v_sum numeric:=0;
  v_n integer:=0;
begin
  select min((s.created_at at time zone 'Asia/Kolkata')::date) into v_hist
  from public.sales s where s.shop_id=p_shop and s.status<>'VOID';
  if v_hist is null then return jsonb_build_object('multiplier',null,'samples',0); end if;

  for r in
    select distinct e.start_date from public.shop_demand_events e
    where e.shop_id=p_shop and e.event_type='DRY_DAY'
      and e.start_date<v_today and e.start_date>=v_today-365
      and e.start_date-1>=v_hist+14
  loop
    v_base:=public.purchase_shop_units_v2(p_shop,r.start_date-15,r.start_date-2)/14.0;
    continue when v_base<=0;
    v_eve:=public.purchase_shop_units_v2(p_shop,r.start_date-1,r.start_date-1);
    v_sum:=v_sum+v_eve/v_base;
    v_n:=v_n+1;
  end loop;

  return jsonb_build_object(
    'multiplier',case when v_n>0 then least(greatest(round(v_sum/v_n,2),1),3) end,
    'samples',v_n);
end;
$function$;

-- ------------------------------------------------------------------
-- The plan engine, by shop. Internal: called by the wrapper and the nightly snapshot.
-- ------------------------------------------------------------------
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

  with
  ev as (
    select e.* from public.shop_demand_events e
    where e.shop_id=v_shop and e.end_date>=v_today-90 and e.start_date<=v_today+v_horizon+90
  ),
  days as (
    select g::date as d,
      exists(select 1 from ev where ev.event_type='DRY_DAY' and g::date between ev.start_date and ev.end_date) as is_dry,
      exists(select 1 from ev where ev.event_type='DRY_DAY' and (g::date+1) between ev.start_date and ev.end_date) as next_dry,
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
  vel as (
    select pr.product_id,
      coalesce(sum(u.units) filter (where u.d>=v_today-6),0) as u7,
      coalesce(sum(u.units) filter (where u.d>=v_today-29),0) as u30,
      coalesce(sum(u.units),0) as u90
    from prod pr left join daily_units u on u.product_id=pr.product_id
    group by pr.product_id
  ),
  rate as (
    select v.*,
      greatest(0.3*v.u7/greatest(o.od7,1)+0.4*v.u30/greatest(o.od30,1)+0.3*v.u90/greatest(o.od90,1),0) as base_daily,
      greatest(v.u7/greatest(o.od7,1),0) as recent_daily,
      o.od90,
      case when o.od90>=60 and v.u90>=10 then 'HIGH'
           when o.od90>=21 and v.u90>=5 then 'MEDIUM'
           else 'LOW' end as confidence
    from vel v cross join open_days o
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
    select pr.*,r.u7,r.u30,r.u90,r.base_daily,r.recent_daily,r.confidence,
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
  qty as (
    select t.*,
      coalesce((select greatest(s.available-s.cum_demand,0) from sim s
                where s.product_id=t.product_id and s.d=t.arrival-1),t.stock::numeric) as stock_at_arrival,
      coalesce((select greatest(s.cum_demand-s.available,0) from sim s
                where s.product_id=t.product_id and s.d=t.arrival-1),0) as short_before_arrival,
      coalesce((select sum(s.demand) from sim s
                where s.product_id=t.product_id and s.d>=t.arrival and s.d<t.arrival+v_cover+v_safety),0) as window_demand,
      coalesce((select sum(ib.qty) from inbound_by_day ib
                where ib.product_id=t.product_id and ib.d>=t.arrival and ib.d<t.arrival+v_cover+v_safety),0) as window_inbound,
      (select string_agg(distinct e.title||case when e.event_type='DRY_DAY' then ' (dry day)'
                                              when e.demand_level='UNKNOWN' then ' (demand not confirmed)'
                                              else ' ('||lower(e.demand_level)||' demand)' end, ', ')
       from ev e where t.stockout_date is not null
         and e.end_date>=v_today and e.start_date<t.arrival+v_cover+v_safety) as events_in_window
    from timing3 t
  ),
  final as (
    select q.*,
      case when q.stockout_date is null then 0
        else greatest(ceil(q.window_demand-q.stock_at_arrival-q.window_inbound-q.pending_qty),0)::integer end as need_units,
      case when q.base_daily>0 then round(q.stock/q.base_daily,1) end as days_cover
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
    'missing_supplier',count(*) filter (where x->>'bucket' in ('ORDER_NOW','ORDER_7D','ORDER_14D') and x->>'supplier_id' is null)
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
      'learned_dry_eve_samples',coalesce((v_learned_eve->>'samples')::integer,0)),
    'summary',v_summary,
    'owner_questions',v_questions,
    'upcoming_events',v_events,
    'items',v_items,
    'engine','v2'
  );
end;
$function$;

-- ------------------------------------------------------------------
-- Public entry point keeps its name, arguments and grants
-- ------------------------------------------------------------------
create or replace function public.predictive_purchase_plan_v1(p_horizon_days integer default 90)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
begin
  return public.purchase_plan_core_v2(public.purchase_plan_require_role_v1(false),p_horizon_days);
end;
$function$;

revoke all on function public.predictive_purchase_plan_v1(integer) from public, anon;
grant execute on function public.predictive_purchase_plan_v1(integer) to authenticated;

-- ------------------------------------------------------------------
-- Owner-edited dry days can carry their own day-before rush
-- ------------------------------------------------------------------
create or replace function public.save_demand_event_v1(
  p_id uuid,
  p_title text,
  p_event_type text,
  p_start_date date,
  p_end_date date default null,
  p_demand_level text default 'UNKNOWN',
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid;
  v_id uuid;
  v_end date:=coalesce(p_end_date,p_start_date);
  v_level text:=upper(coalesce(nullif(btrim(p_demand_level),''),'UNKNOWN'));
  v_type text:=upper(coalesce(btrim(p_event_type),''));
  v_key text;
begin
  v_shop:=public.purchase_plan_require_role_v1(true);
  if v_type not in ('DRY_DAY','FESTIVAL','LOCAL_EVENT') then raise exception 'DEMAND_EVENT_TYPE_INVALID'; end if;
  if v_level not in ('UNKNOWN','LOWER','NORMAL','MODERATE','HIGH') then raise exception 'DEMAND_EVENT_LEVEL_INVALID'; end if;
  if p_title is null or length(btrim(p_title)) not between 1 and 80 then raise exception 'DEMAND_EVENT_TITLE_INVALID'; end if;
  if p_start_date is null or v_end<p_start_date or v_end>p_start_date+30 then raise exception 'DEMAND_EVENT_DATES_INVALID'; end if;
  -- For a dry day the level is the rush the day before: LOWER none, NORMAL usual, MODERATE more, HIGH big.
  if v_type='DRY_DAY' and v_level='UNKNOWN' then v_level:='NORMAL'; end if;
  v_key:=left(regexp_replace(lower(btrim(p_title)),'[^a-z0-9]+','_','g'),60);

  if p_id is null then
    insert into public.shop_demand_events(shop_id,event_key,title,event_type,start_date,end_date,
      demand_level,source,notes,answered_by,answered_at,created_by)
    values(v_shop,v_key,btrim(p_title),v_type,p_start_date,v_end,v_level,'OWNER',nullif(btrim(p_notes),''),
      case when v_level<>'UNKNOWN' then auth.uid() end,
      case when v_level<>'UNKNOWN' then now() end,auth.uid())
    on conflict (shop_id,event_key,start_date) do update
    set title=excluded.title,event_type=excluded.event_type,end_date=excluded.end_date,
        demand_level=excluded.demand_level,notes=excluded.notes,
        answered_by=excluded.answered_by,answered_at=excluded.answered_at,updated_at=now()
    returning id into v_id;
  else
    update public.shop_demand_events
    set title=btrim(p_title),event_type=v_type,start_date=p_start_date,end_date=v_end,
        demand_level=v_level,notes=nullif(btrim(p_notes),''),
        answered_by=case when v_level<>'UNKNOWN' then auth.uid() end,
        answered_at=case when v_level<>'UNKNOWN' then now() end,
        updated_at=now()
    where id=p_id and shop_id=v_shop
    returning id into v_id;
    if v_id is null then raise exception 'DEMAND_EVENT_NOT_FOUND'; end if;
  end if;

  perform public.write_audit(v_shop,'DEMAND_EVENT_SAVED','demand_event',v_id::text,null,null,
    jsonb_build_object('title',btrim(p_title),'type',v_type,'start',p_start_date,'end',v_end,'level',v_level));
  return v_id;
end;
$function$;

revoke all on function public.save_demand_event_v1(uuid,text,text,date,date,text,text) from public, anon;
grant execute on function public.save_demand_event_v1(uuid,text,text,date,date,text,text) to authenticated;

-- ------------------------------------------------------------------
-- Past India calendar, so last year's festivals and dry days can be learned from
-- ------------------------------------------------------------------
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
  select v_shop,c.event_key,c.title,c.event_type,c.d,c.d,
         case when c.event_type='DRY_DAY' then 'NORMAL' else 'UNKNOWN' end,
         'INDIA_CALENDAR',c.notes,auth.uid()
  from (values
    ('christmas','Christmas','FESTIVAL',date '2026-12-25',null),
    ('new_years_eve','New Year''s Eve','FESTIVAL',date '2026-12-31',null),
    ('republic_day','Republic Day','DRY_DAY',date '2027-01-26','National dry day'),
    ('eid_ul_fitr','Eid ul-Fitr','FESTIVAL',date '2027-03-10','Date can move by a day with the moon'),
    ('holi','Holi','FESTIVAL',date '2027-03-22','Some states observe 23 Mar; several states declare Holi a dry day'),
    ('ram_navami','Ram Navami','FESTIVAL',date '2027-04-15',null),
    ('independence_day','Independence Day','DRY_DAY',date '2027-08-15','National dry day'),
    ('ganesh_chaturthi','Ganesh Chaturthi','FESTIVAL',date '2027-09-04',null),
    ('gandhi_jayanti','Gandhi Jayanti','DRY_DAY',date '2027-10-02','National dry day'),
    ('dussehra','Dussehra','FESTIVAL',date '2027-10-09','Some states observe 10 Oct'),
    ('diwali','Diwali','FESTIVAL',date '2027-10-29','Kerala and Tamil Nadu observe 28 Oct'),
    ('christmas','Christmas','FESTIVAL',date '2027-12-25',null),
    ('new_years_eve','New Year''s Eve','FESTIVAL',date '2027-12-31',null)
  ) as c(event_key,title,event_type,d,notes)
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

-- Shops that already use the calendar get the history now.
insert into public.shop_demand_events(shop_id,event_key,title,event_type,start_date,end_date,demand_level,source,notes)
select s.shop_id,h.event_key,h.title,h.event_type,h.d,h.d,
       case when h.event_type='DRY_DAY' then 'NORMAL' else 'UNKNOWN' end,'INDIA_CALENDAR',h.notes
from (select distinct shop_id from public.shop_demand_events where source='INDIA_CALENDAR') s
cross join public.purchase_calendar_history_v2() h
where h.d<(now() at time zone 'Asia/Kolkata')::date
on conflict (shop_id,event_key,start_date) do nothing;

-- ------------------------------------------------------------------
-- Forecast accuracy: snapshot tomorrow's forecast every night, compare with what sold
-- ------------------------------------------------------------------
create table if not exists public.purchase_forecast_snapshots (
  shop_id uuid not null references public.shops(id) on delete cascade,
  snapshot_date date not null,
  product_id uuid not null references public.products(id) on delete cascade,
  forecast_units numeric(12,2) not null check (forecast_units>=0),
  stock integer not null default 0,
  bucket text,
  created_at timestamptz not null default now(),
  primary key (shop_id,snapshot_date,product_id)
);
alter table public.purchase_forecast_snapshots enable row level security;
revoke all on table public.purchase_forecast_snapshots from public, anon, authenticated;

create or replace function public.snapshot_purchase_forecasts_v2()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_target date:=(now() at time zone 'Asia/Kolkata')::date+1;
  v_shop uuid;
  v_plan jsonb;
  v_rows integer:=0;
  v_n integer;
begin
  for v_shop in select distinct p.shop_id from public.products p where p.active=true loop
    begin
      v_plan:=public.purchase_plan_core_v2(v_shop,30);
      insert into public.purchase_forecast_snapshots(shop_id,snapshot_date,product_id,forecast_units,stock,bucket)
      select v_shop,v_target,(x->>'product_id')::uuid,greatest(coalesce((x->>'forecast_next_day')::numeric,0),0),
             coalesce((x->>'current_stock')::integer,0),x->>'bucket'
      from jsonb_array_elements(v_plan->'items') x
      on conflict (shop_id,snapshot_date,product_id) do update
        set forecast_units=excluded.forecast_units,stock=excluded.stock,bucket=excluded.bucket,created_at=now();
      get diagnostics v_n=row_count;
      v_rows:=v_rows+v_n;
    exception when others then
      raise warning 'forecast snapshot failed for shop %: %',v_shop,sqlerrm;
    end;
  end loop;
  return v_rows;
end;
$function$;

revoke all on function public.snapshot_purchase_forecasts_v2() from public, anon, authenticated;
revoke all on function public.purchase_plan_core_v2(uuid,integer) from public, anon, authenticated;
revoke all on function public.purchase_shop_units_v2(uuid,date,date) from public, anon, authenticated;
revoke all on function public.purchase_event_uplift_v2(uuid,text,date) from public, anon, authenticated;
revoke all on function public.purchase_learned_dry_eve_v2(uuid) from public, anon, authenticated;

create or replace function public.purchase_forecast_accuracy_v2(p_days integer default 28)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid;
  v_today date:=(now() at time zone 'Asia/Kolkata')::date;
  v_days integer:=least(greatest(coalesce(p_days,28),7),90);
  v_result jsonb;
begin
  v_shop:=public.purchase_plan_require_role_v1(false);

  with snap as (
    select fs.snapshot_date as d, fs.product_id, fs.forecast_units as f
    from public.purchase_forecast_snapshots fs
    where fs.shop_id=v_shop and fs.snapshot_date between v_today-v_days and v_today-1
  ),
  actual as (
    select x.d,x.product_id,sum(x.units) as a
    from (
      select (s.created_at at time zone 'Asia/Kolkata')::date as d, si.product_id, si.quantity::numeric as units
      from public.sale_items si join public.sales s on s.id=si.sale_id
      where s.shop_id=v_shop and s.status<>'VOID'
        and s.created_at>=((v_today-v_days)::timestamp at time zone 'Asia/Kolkata')
        and s.created_at<(v_today::timestamp at time zone 'Asia/Kolkata')
      union all
      select (coalesce(rr.reviewed_at,rr.created_at) at time zone 'Asia/Kolkata')::date, ri.product_id, -ri.quantity::numeric
      from public.sale_return_items ri join public.sale_return_requests rr on rr.id=ri.return_request_id
      where rr.shop_id=v_shop and rr.status='APPROVED'
        and coalesce(rr.reviewed_at,rr.created_at)>=((v_today-v_days)::timestamp at time zone 'Asia/Kolkata')
        and coalesce(rr.reviewed_at,rr.created_at)<(v_today::timestamp at time zone 'Asia/Kolkata')
    ) x group by 1,2
  ),
  joined as (
    select s.d,s.product_id,s.f,greatest(coalesce(a.a,0),0) as a
    from snap s left join actual a on a.d=s.d and a.product_id=s.product_id
  ),
  per_product as (
    select j.product_id,p.product_name,sum(j.f) as f,sum(j.a) as a,sum(abs(j.f-j.a)) as abs_err,count(*) as days
    from joined j join public.products p on p.id=j.product_id
    group by j.product_id,p.product_name
  ),
  per_day as (
    select d,sum(f) as f,sum(a) as a from joined group by d
  ),
  tot as (
    select coalesce(sum(f),0) as f,coalesce(sum(a),0) as a,coalesce(sum(abs(f-a)),0) as abs_err,
           count(distinct d) as days,count(distinct product_id) as products
    from joined
  )
  select jsonb_build_object(
    'days_requested',v_days,
    'days_tracked',t.days,
    'products',t.products,
    'forecast_units',round(t.f,1),
    'actual_units',round(t.a,1),
    'wape',case when t.a>0 then round(t.abs_err/t.a,3) end,
    'accuracy_pct',case when t.a>0 then round(greatest(0,1-t.abs_err/t.a)*100,1) end,
    'bias_pct',case when t.a>0 then round((t.f-t.a)/t.a*100,1) end,
    'first_snapshot',(select min(snapshot_date) from public.purchase_forecast_snapshots where shop_id=v_shop),
    'by_day',coalesce((select jsonb_agg(jsonb_build_object('date',d,'forecast',round(f,1),'actual',round(a,1)) order by d) from per_day),'[]'::jsonb),
    'worst_products',coalesce((select jsonb_agg(jsonb_build_object('product_id',product_id,'product_name',product_name,
        'forecast',round(f,1),'actual',round(a,1),'error',round(abs_err,1),'days',days) order by abs_err desc, product_name)
      from (select * from per_product where abs_err>0 order by abs_err desc, product_name limit 8) w),'[]'::jsonb)
  ) into v_result
  from tot t;

  return v_result;
end;
$function$;

revoke all on function public.purchase_forecast_accuracy_v2(integer) from public, anon;
grant execute on function public.purchase_forecast_accuracy_v2(integer) to authenticated;

-- Nightly at 23:50 India time (18:20 UTC), when pg_cron is installed.
do $do$
begin
  if exists(select 1 from pg_extension where extname='pg_cron') then
    perform cron.unschedule(j.jobid) from cron.job j where j.jobname='wsp-purchase-forecast-snapshot';
    perform cron.schedule('wsp-purchase-forecast-snapshot','20 18 * * *','select public.snapshot_purchase_forecasts_v2()');
  end if;
end
$do$;

-- First snapshot now, so tomorrow already has a forecast to check.
select public.snapshot_purchase_forecasts_v2();
