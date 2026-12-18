-- Predictive Purchase Planning V1 (PP01-PP07, PP08 budget, PP09 draft PO input).
-- Additive only: 2 new columns groups, 1 new table, new functions. Existing Smart
-- Purchase Alerts V1 (purchase_alert_*) and purchase_coach_v2 are not changed.
--
-- What it answers for every active, stock-tracked product:
--   how much stock is there, how fast it sells, the day it runs out, the last day
--   to order (supplier lead time + safety days, skipping dry days when the depot
--   is shut), how many cases to order, from whom, at what cost, and why.
-- Demand calendar: dry days (shop shut, sales 0, the day before sells more) and
-- festivals/local events (owner tells the app whether demand goes up or down).
-- All maths is plain SQL; no AI calls, no scheduled jobs, no new paid service.

-- ------------------------------------------------------------------
-- Settings (separate from the V1 alert columns, which V1 resets to 4/2)
-- ------------------------------------------------------------------
alter table public.shop_settings
  add column if not exists purchase_plan_lead_days integer not null default 4,
  add column if not exists purchase_plan_safety_days integer not null default 2,
  add column if not exists purchase_plan_cover_days integer not null default 14,
  add column if not exists purchase_plan_dry_eve_multiplier numeric(4,2) not null default 1.50;

do $$
begin
  if not exists (select 1 from pg_constraint where conname='shop_settings_purchase_plan_lead_days_check') then
    alter table public.shop_settings add constraint shop_settings_purchase_plan_lead_days_check
      check (purchase_plan_lead_days between 1 and 30);
  end if;
  if not exists (select 1 from pg_constraint where conname='shop_settings_purchase_plan_safety_days_check') then
    alter table public.shop_settings add constraint shop_settings_purchase_plan_safety_days_check
      check (purchase_plan_safety_days between 0 and 14);
  end if;
  if not exists (select 1 from pg_constraint where conname='shop_settings_purchase_plan_cover_days_check') then
    alter table public.shop_settings add constraint shop_settings_purchase_plan_cover_days_check
      check (purchase_plan_cover_days between 3 and 60);
  end if;
  if not exists (select 1 from pg_constraint where conname='shop_settings_purchase_plan_dry_eve_check') then
    alter table public.shop_settings add constraint shop_settings_purchase_plan_dry_eve_check
      check (purchase_plan_dry_eve_multiplier between 1.00 and 3.00);
  end if;
end;
$$;

alter table public.suppliers
  add column if not exists lead_time_days integer;

do $$
begin
  if not exists (select 1 from pg_constraint where conname='suppliers_lead_time_days_check') then
    alter table public.suppliers add constraint suppliers_lead_time_days_check
      check (lead_time_days is null or lead_time_days between 1 and 30);
  end if;
end;
$$;

-- ------------------------------------------------------------------
-- Demand calendar
-- ------------------------------------------------------------------
create table if not exists public.shop_demand_events (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  event_key text not null,
  title text not null,
  event_type text not null,
  start_date date not null,
  end_date date not null,
  demand_level text not null default 'UNKNOWN',
  source text not null default 'OWNER',
  notes text,
  answered_by uuid,
  answered_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shop_demand_events_type_check check (event_type in ('DRY_DAY','FESTIVAL','LOCAL_EVENT')),
  constraint shop_demand_events_level_check check (demand_level in ('UNKNOWN','LOWER','NORMAL','MODERATE','HIGH')),
  constraint shop_demand_events_source_check check (source in ('OWNER','INDIA_CALENDAR')),
  constraint shop_demand_events_dates_check check (end_date >= start_date and end_date <= start_date + 30),
  constraint shop_demand_events_title_check check (length(btrim(title)) between 1 and 80),
  constraint shop_demand_events_unique unique (shop_id,event_key,start_date)
);

create index if not exists idx_shop_demand_events_shop_dates
  on public.shop_demand_events(shop_id,start_date,end_date);

alter table public.shop_demand_events enable row level security;
revoke all on table public.shop_demand_events from public, anon, authenticated;
-- No direct table access: every read/write goes through the functions below.

-- ------------------------------------------------------------------
-- Helpers (not callable by app users)
-- ------------------------------------------------------------------
create or replace function public.purchase_plan_require_role_v1(p_admin_only boolean)
returns uuid
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid;
  v_role text;
begin
  v_shop:=public.assert_shop_access();
  v_role:=coalesce(public.current_user_role(),'');
  if p_admin_only and v_role<>'ADMIN' then
    raise exception 'Admin role required';
  end if;
  if not p_admin_only and v_role not in ('ADMIN','MANAGER') then
    raise exception 'Manager or Admin role required';
  end if;
  return v_shop;
end;
$function$;

revoke all on function public.purchase_plan_require_role_v1(boolean) from public, anon, authenticated;

create or replace function public.purchase_demand_multiplier_v1(p_level text)
returns numeric
language sql
immutable
set search_path to 'public'
as $function$
  select case p_level
    when 'LOWER' then 0.80
    when 'MODERATE' then 1.30
    when 'HIGH' then 1.60
    else 1.00
  end::numeric;
$function$;

revoke all on function public.purchase_demand_multiplier_v1(text) from public, anon, authenticated;

-- ------------------------------------------------------------------
-- Settings RPCs
-- ------------------------------------------------------------------
create or replace function public.purchase_plan_settings_v1()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid;
  v_row record;
begin
  v_shop:=public.purchase_plan_require_role_v1(false);
  select ss.purchase_plan_lead_days as lead_days,
         ss.purchase_plan_safety_days as safety_days,
         ss.purchase_plan_cover_days as cover_days,
         ss.purchase_plan_dry_eve_multiplier as dry_eve_multiplier
  into v_row
  from public.shop_settings ss where ss.shop_id=v_shop;
  return jsonb_build_object(
    'lead_days',coalesce(v_row.lead_days,4),
    'safety_days',coalesce(v_row.safety_days,2),
    'cover_days',coalesce(v_row.cover_days,14),
    'dry_eve_multiplier',coalesce(v_row.dry_eve_multiplier,1.50),
    'can_manage',coalesce(public.current_user_role(),'')='ADMIN'
  );
end;
$function$;

revoke all on function public.purchase_plan_settings_v1() from public, anon;
grant execute on function public.purchase_plan_settings_v1() to authenticated;

create or replace function public.set_purchase_plan_settings_v1(
  p_lead_days integer,
  p_safety_days integer,
  p_cover_days integer,
  p_dry_eve_multiplier numeric default 1.50
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid;
begin
  v_shop:=public.purchase_plan_require_role_v1(true);
  if p_lead_days is null or p_lead_days not between 1 and 30 then raise exception 'PLAN_LEAD_DAYS_INVALID'; end if;
  if p_safety_days is null or p_safety_days not between 0 and 14 then raise exception 'PLAN_SAFETY_DAYS_INVALID'; end if;
  if p_cover_days is null or p_cover_days not between 3 and 60 then raise exception 'PLAN_COVER_DAYS_INVALID'; end if;
  if p_dry_eve_multiplier is null or p_dry_eve_multiplier not between 1 and 3 then raise exception 'PLAN_DRY_EVE_INVALID'; end if;

  insert into public.shop_settings(shop_id,purchase_plan_lead_days,purchase_plan_safety_days,
    purchase_plan_cover_days,purchase_plan_dry_eve_multiplier,updated_at)
  values(v_shop,p_lead_days,p_safety_days,p_cover_days,round(p_dry_eve_multiplier,2),now())
  on conflict (shop_id) do update
  set purchase_plan_lead_days=excluded.purchase_plan_lead_days,
      purchase_plan_safety_days=excluded.purchase_plan_safety_days,
      purchase_plan_cover_days=excluded.purchase_plan_cover_days,
      purchase_plan_dry_eve_multiplier=excluded.purchase_plan_dry_eve_multiplier,
      updated_at=now();

  perform public.write_audit(v_shop,'PURCHASE_PLAN_SETTINGS_SAVED','shop_settings',v_shop::text,null,null,
    jsonb_build_object('lead_days',p_lead_days,'safety_days',p_safety_days,'cover_days',p_cover_days,
      'dry_eve_multiplier',round(p_dry_eve_multiplier,2)));
  return public.purchase_plan_settings_v1();
end;
$function$;

revoke all on function public.set_purchase_plan_settings_v1(integer,integer,integer,numeric) from public, anon;
grant execute on function public.set_purchase_plan_settings_v1(integer,integer,integer,numeric) to authenticated;

create or replace function public.set_supplier_lead_time_v1(p_supplier_id uuid, p_lead_time_days integer)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid;
begin
  v_shop:=public.purchase_plan_require_role_v1(false);
  if p_lead_time_days is not null and p_lead_time_days not between 1 and 30 then
    raise exception 'SUPPLIER_LEAD_TIME_INVALID';
  end if;
  update public.suppliers set lead_time_days=p_lead_time_days, updated_at=now()
  where id=p_supplier_id and shop_id=v_shop;
  if not found then raise exception 'Invalid supplier'; end if;
  perform public.write_audit(v_shop,'SUPPLIER_LEAD_TIME_SET','supplier',p_supplier_id::text,null,null,
    jsonb_build_object('lead_time_days',p_lead_time_days));
end;
$function$;

revoke all on function public.set_supplier_lead_time_v1(uuid,integer) from public, anon;
grant execute on function public.set_supplier_lead_time_v1(uuid,integer) to authenticated;

-- ------------------------------------------------------------------
-- Calendar RPCs
-- ------------------------------------------------------------------
create or replace function public.demand_events_v1(p_from date default null, p_to date default null)
returns table(
  id uuid, event_key text, title text, event_type text, start_date date, end_date date,
  demand_level text, demand_multiplier numeric, source text, notes text,
  needs_owner_answer boolean, answered_at timestamptz
)
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid;
  v_today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
  v_shop:=public.purchase_plan_require_role_v1(false);
  return query
  select e.id,e.event_key,e.title,e.event_type,e.start_date,e.end_date,e.demand_level,
         case when e.event_type='DRY_DAY' then 0::numeric else public.purchase_demand_multiplier_v1(e.demand_level) end,
         e.source,e.notes,
         (e.event_type<>'DRY_DAY' and e.demand_level='UNKNOWN'),
         e.answered_at
  from public.shop_demand_events e
  where e.shop_id=v_shop
    and e.end_date>=coalesce(p_from,v_today)
    and e.start_date<=coalesce(p_to,v_today+180)
  order by e.start_date,e.title;
end;
$function$;

revoke all on function public.demand_events_v1(date,date) from public, anon;
grant execute on function public.demand_events_v1(date,date) to authenticated;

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
  if v_type='DRY_DAY' then v_level:='NORMAL'; end if;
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

create or replace function public.answer_demand_event_v1(p_id uuid, p_demand_level text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid;
  v_level text:=upper(coalesce(btrim(p_demand_level),''));
begin
  v_shop:=public.purchase_plan_require_role_v1(true);
  if v_level not in ('LOWER','NORMAL','MODERATE','HIGH') then raise exception 'DEMAND_EVENT_LEVEL_INVALID'; end if;
  update public.shop_demand_events
  set demand_level=v_level,answered_by=auth.uid(),answered_at=now(),updated_at=now()
  where id=p_id and shop_id=v_shop and event_type<>'DRY_DAY';
  if not found then raise exception 'DEMAND_EVENT_NOT_FOUND'; end if;
  perform public.write_audit(v_shop,'DEMAND_EVENT_ANSWERED','demand_event',p_id::text,null,null,
    jsonb_build_object('level',v_level));
end;
$function$;

revoke all on function public.answer_demand_event_v1(uuid,text) from public, anon;
grant execute on function public.answer_demand_event_v1(uuid,text) to authenticated;

create or replace function public.delete_demand_event_v1(p_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid;
  v_title text;
begin
  v_shop:=public.purchase_plan_require_role_v1(true);
  delete from public.shop_demand_events where id=p_id and shop_id=v_shop returning title into v_title;
  if v_title is null then raise exception 'DEMAND_EVENT_NOT_FOUND'; end if;
  perform public.write_audit(v_shop,'DEMAND_EVENT_DELETED','demand_event',p_id::text,null,null,
    jsonb_build_object('title',v_title));
end;
$function$;

revoke all on function public.delete_demand_event_v1(uuid) from public, anon;
grant execute on function public.delete_demand_event_v1(uuid) to authenticated;

-- Adds the India calendar from today onwards. National dry days are the three
-- observed in every state; festival dates are the most common state date and
-- arrive as UNKNOWN demand so the owner is asked. Owners add state/district dry
-- days (elections, Holi, Muharram, local orders) themselves. Existing rows are
-- never overwritten, so owner answers survive a re-run.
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
  perform public.write_audit(v_shop,'DEMAND_CALENDAR_SEEDED','demand_event',v_shop::text,null,null,
    jsonb_build_object('added',v_count));
  return jsonb_build_object('added',v_count);
end;
$function$;

revoke all on function public.seed_demand_calendar_v1() from public, anon;
grant execute on function public.seed_demand_calendar_v1() to authenticated;

-- ------------------------------------------------------------------
-- The plan
-- ------------------------------------------------------------------
create or replace function public.predictive_purchase_plan_v1(p_horizon_days integer default 90)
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
begin
  v_shop:=public.purchase_plan_require_role_v1(false);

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
      (select coalesce(max(public.purchase_demand_multiplier_v1(ev.demand_level)) filter (where public.purchase_demand_multiplier_v1(ev.demand_level)>=1),
                       min(public.purchase_demand_multiplier_v1(ev.demand_level)),1)
       from ev where ev.event_type<>'DRY_DAY' and g::date between ev.start_date and ev.end_date) as fest_mult
    from generate_series(v_today-90,v_today+v_horizon+v_cover+v_safety+31,interval '1 day') g
  ),
  daily_units as (
    select (s.created_at at time zone 'Asia/Kolkata')::date as d, si.product_id, sum(si.quantity)::numeric as units
    from public.sale_items si
    join public.sales s on s.id=si.sale_id
    where s.shop_id=v_shop and s.status<>'VOID'
      and s.created_at>=((v_today-90)::timestamp at time zone 'Asia/Kolkata')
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
    select dd.d, dd.is_dry, dd.next_dry, dd.fest_mult,
      case when dd.is_dry then 0::numeric
        else coalesce(w.factor,1)*dd.fest_mult*case when dd.next_dry then v_eve else 1 end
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
      0.3*v.u7/greatest(o.od7,1)+0.4*v.u30/greatest(o.od30,1)+0.3*v.u90/greatest(o.od90,1) as base_daily,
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
    select pr.*,r.u7,r.u30,r.u90,r.base_daily,r.confidence,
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
      case
        when f.u30=0 and f.stock>0 then 'AVOID'
        when f.base_daily>0 and f.stock/f.base_daily>60 and f.stockout_date is null then 'AVOID'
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
      'forecast_daily',round(c.base_daily,2),'confidence',c.confidence,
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
      'notes',e.notes,'days_away',e.start_date-v_today) order by e.start_date),'[]'::jsonb)
  into v_questions
  from public.shop_demand_events e
  where e.shop_id=v_shop and e.event_type<>'DRY_DAY' and e.demand_level='UNKNOWN'
    and e.end_date>=v_today and e.start_date<=v_today+45;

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
      'dry_eve_multiplier',v_eve,'horizon_days',v_horizon),
    'summary',v_summary,
    'owner_questions',v_questions,
    'upcoming_events',v_events,
    'items',v_items
  );
end;
$function$;

revoke all on function public.predictive_purchase_plan_v1(integer) from public, anon;
grant execute on function public.predictive_purchase_plan_v1(integer) to authenticated;
