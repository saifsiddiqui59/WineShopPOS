-- SaaS owner view: infrastructure cost per shop (additive, platform-admin only).
-- The ledger table has RLS enabled, no policies and no grants to anon/authenticated, so the only
-- access path is the SECURITY DEFINER functions below, which require saas_is_platform_admin()
-- (the same check as saas_admin_* and my_saas_context). Entries are never edited or deleted:
-- a wrong entry is voided with a reason. Amounts are INR.
-- Shared costs (shop_id null) are split across the shops that existed in that month by
-- EQUAL, SALES, AI_REQUESTS or INVOICE_SCANS; zero usage falls back to an equal split and the
-- rounding remainder goes to the first shop so allocations always add up to the entered amount.
-- A shop that only has a direct entry for a month before it existed is listed for that month
-- but takes no share of shared costs.
-- Plan revenue uses each shop's CURRENT plan price when its subscription is ACTIVE.

create table public.platform_infra_cost_entries (
  id uuid primary key default gen_random_uuid(),
  cost_month date not null check (cost_month = date_trunc('month', cost_month)::date),
  shop_id uuid references public.shops(id) on delete restrict,
  category text not null check (category in ('DATABASE','HOSTING','OCR','AI','STORAGE','DOMAIN_EMAIL','SUPPORT','OTHER')),
  description text check (description is null or length(description) <= 500),
  amount numeric(14,2) not null check (amount > 0 and amount <= 100000000),
  allocation_basis text not null default 'EQUAL' check (allocation_basis in ('EQUAL','SALES','AI_REQUESTS','INVOICE_SCANS')),
  vendor_reference text check (vendor_reference is null or length(vendor_reference) <= 200),
  created_by uuid,
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid,
  void_reason text check (void_reason is null or length(void_reason) <= 500),
  check ((voided_at is null) = (void_reason is null))
);
create index platform_infra_cost_entries_month_idx on public.platform_infra_cost_entries(cost_month);
create index platform_infra_cost_entries_shop_idx on public.platform_infra_cost_entries(shop_id) where shop_id is not null;
alter table public.platform_infra_cost_entries enable row level security;
revoke all on table public.platform_infra_cost_entries from public, anon, authenticated;

create or replace function public.guard_platform_infra_cost_entry_v1() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then raise exception 'Infrastructure cost entries cannot be deleted; void them instead'; end if;
  if (to_jsonb(new) - 'voided_at' - 'voided_by' - 'void_reason') is distinct from (to_jsonb(old) - 'voided_at' - 'voided_by' - 'void_reason')
     or old.voided_at is not null then
    raise exception 'Infrastructure cost entries cannot be edited; void and re-enter instead';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_platform_infra_cost_entry_v1() from public, anon, authenticated;
create trigger trg_guard_platform_infra_cost_entry before update or delete on public.platform_infra_cost_entries
for each row execute function public.guard_platform_infra_cost_entry_v1();

create or replace function public.platform_infra_cost_add_v1(
  p_cost_month date, p_shop_id uuid, p_category text, p_amount numeric,
  p_description text default null, p_allocation_basis text default 'EQUAL', p_vendor_reference text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_month date;
begin
  if not public.saas_is_platform_admin(auth.uid()) then raise exception 'PLATFORM_ADMIN_REQUIRED'; end if;
  if p_cost_month is null then raise exception 'Cost month is required'; end if;
  v_month := date_trunc('month', p_cost_month)::date;
  if v_month > date_trunc('month', now() at time zone 'Asia/Kolkata')::date then raise exception 'Cost month cannot be in the future'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Amount must be greater than zero'; end if;
  if upper(btrim(coalesce(p_category,''))) not in ('DATABASE','HOSTING','OCR','AI','STORAGE','DOMAIN_EMAIL','SUPPORT','OTHER') then raise exception 'Unknown cost category'; end if;
  if upper(coalesce(nullif(btrim(p_allocation_basis),''),'EQUAL')) not in ('EQUAL','SALES','AI_REQUESTS','INVOICE_SCANS') then raise exception 'Unknown allocation basis'; end if;
  if p_shop_id is not null and not exists(select 1 from public.shops where id = p_shop_id) then raise exception 'Shop not found'; end if;

  insert into public.platform_infra_cost_entries(cost_month, shop_id, category, description, amount, allocation_basis, vendor_reference, created_by)
  values (v_month, p_shop_id, upper(btrim(p_category)), nullif(btrim(coalesce(p_description,'')),''), round(p_amount,2),
          upper(coalesce(nullif(btrim(p_allocation_basis),''),'EQUAL')), nullif(btrim(coalesce(p_vendor_reference,'')),''), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.platform_infra_cost_void_v1(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_updated integer;
begin
  if not public.saas_is_platform_admin(auth.uid()) then raise exception 'PLATFORM_ADMIN_REQUIRED'; end if;
  if length(btrim(coalesce(p_reason,''))) < 3 then raise exception 'A reason is required to void an entry'; end if;
  update public.platform_infra_cost_entries
     set voided_at = now(), voided_by = auth.uid(), void_reason = left(btrim(p_reason), 500)
   where id = p_id and voided_at is null;
  get diagnostics v_updated = row_count;
  if v_updated = 0 then raise exception 'Entry not found or already voided'; end if;
end;
$$;

create or replace function public.platform_infra_cost_entries_v1(p_month date default null)
returns table(id uuid, cost_month date, shop_id uuid, shop_name text, category text, description text, amount numeric,
  allocation_basis text, vendor_reference text, created_at timestamptz, voided boolean, void_reason text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare v_month date;
begin
  if not public.saas_is_platform_admin(auth.uid()) then raise exception 'PLATFORM_ADMIN_REQUIRED'; end if;
  v_month := date_trunc('month', coalesce(p_month, (now() at time zone 'Asia/Kolkata')::date))::date;
  return query
  select e.id, e.cost_month, e.shop_id, s.name, e.category, e.description, e.amount, e.allocation_basis,
         e.vendor_reference, e.created_at, e.voided_at is not null, e.void_reason
  from public.platform_infra_cost_entries e
  left join public.shops s on s.id = e.shop_id
  where e.cost_month = v_month
  order by e.created_at desc, e.id;
end;
$$;

create or replace function public.platform_infra_cost_by_shop_v1(p_from_month date default null, p_to_month date default null)
returns table(cost_month date, shop_id uuid, shop_name text, plan_code text, subscription_status text,
  plan_revenue numeric, direct_cost numeric, shared_cost numeric, total_cost numeric, margin numeric, margin_pct numeric,
  sales_count bigint, ai_requests bigint, invoice_scans bigint)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare v_from date; v_to date;
begin
  if not public.saas_is_platform_admin(auth.uid()) then raise exception 'PLATFORM_ADMIN_REQUIRED'; end if;
  v_from := date_trunc('month', coalesce(p_from_month, (now() at time zone 'Asia/Kolkata')::date))::date;
  v_to := date_trunc('month', coalesce(p_to_month, v_from))::date;
  if v_to < v_from then raise exception 'Invalid month range'; end if;
  if v_to > (v_from + interval '23 months')::date then raise exception 'Range too large (maximum 24 months)'; end if;

  return query
  with months as (
    select gs::date as m from generate_series(v_from::timestamp, v_to::timestamp, interval '1 month') gs
  ), grid as (
    select mo.m as m, s.id as sid, s.name as sname,
      coalesce(ss.plan_code, s.plan_code) as pcode,
      coalesce(ss.status, s.subscription_status) as pstatus,
      case when coalesce(ss.status, s.subscription_status) = 'ACTIVE' then coalesce(pl.monthly_price,0) else 0 end as rev,
      (s.created_at at time zone 'Asia/Kolkata')::date < (mo.m + interval '1 month')::date as existed,
      u.sales_n, u.ai_n, u.scan_n
    from months mo
    join public.shops s on (s.created_at at time zone 'Asia/Kolkata')::date < (mo.m + interval '1 month')::date
      or exists(select 1 from public.platform_infra_cost_entries x where x.shop_id = s.id and x.cost_month = mo.m and x.voided_at is null)
    left join public.saas_shop_subscriptions ss on ss.shop_id = s.id
    left join public.subscription_plans pl on pl.plan_code = coalesce(ss.plan_code, s.plan_code)
    cross join lateral (
      select
        (select count(*) from public.sales x where x.shop_id = s.id and x.status <> 'VOID'
           and x.created_at >= (mo.m::timestamp at time zone 'Asia/Kolkata')
           and x.created_at < ((mo.m + interval '1 month')::timestamp at time zone 'Asia/Kolkata')) as sales_n,
        (select count(*) from public.ai_activity_logs a where a.shop_id = s.id
           and a.created_at >= (mo.m::timestamp at time zone 'Asia/Kolkata')
           and a.created_at < ((mo.m + interval '1 month')::timestamp at time zone 'Asia/Kolkata')) as ai_n,
        (select count(*) from public.invoice_ingestions i where i.shop_id = s.id
           and i.created_at >= (mo.m::timestamp at time zone 'Asia/Kolkata')
           and i.created_at < ((mo.m + interval '1 month')::timestamp at time zone 'Asia/Kolkata')) as scan_n
    ) u
  ), pools as (
    select e.cost_month as m, e.allocation_basis as basis, sum(e.amount) as pool
    from public.platform_infra_cost_entries e
    where e.shop_id is null and e.voided_at is null and e.cost_month between v_from and v_to
    group by e.cost_month, e.allocation_basis
  ), weighted as (
    select g.m, g.sid, p.basis, p.pool,
      case p.basis when 'SALES' then g.sales_n when 'AI_REQUESTS' then g.ai_n when 'INVOICE_SCANS' then g.scan_n else 1 end as w0
    from grid g join pools p on p.m = g.m
    where g.existed
  ), eff as (
    select w.m, w.sid, w.basis, w.pool,
      case when sum(w.w0) over (partition by w.m, w.basis) = 0 then 1 else w.w0 end as w
    from weighted w
  ), raw as (
    select e.m, e.sid, e.basis, e.pool,
      round(e.pool * e.w / sum(e.w) over (partition by e.m, e.basis), 2) as share_raw,
      row_number() over (partition by e.m, e.basis order by e.sid) as rn
    from eff e
  ), adj as (
    select r.m, r.sid,
      r.share_raw + case when r.rn = 1 then r.pool - sum(r.share_raw) over (partition by r.m, r.basis) else 0 end as share
    from raw r
  ), shared as (
    select a.m, a.sid, sum(a.share) as amount from adj a group by a.m, a.sid
  ), direct as (
    select e.cost_month as m, e.shop_id as sid, sum(e.amount) as amount
    from public.platform_infra_cost_entries e
    where e.shop_id is not null and e.voided_at is null and e.cost_month between v_from and v_to
    group by e.cost_month, e.shop_id
  )
  select g.m, g.sid, g.sname, g.pcode, g.pstatus, g.rev,
    coalesce(d.amount,0), coalesce(sh.amount,0), coalesce(d.amount,0) + coalesce(sh.amount,0),
    g.rev - (coalesce(d.amount,0) + coalesce(sh.amount,0)),
    case when g.rev > 0 then round((g.rev - (coalesce(d.amount,0) + coalesce(sh.amount,0))) / g.rev * 100, 2) end,
    g.sales_n, g.ai_n, g.scan_n
  from grid g
  left join direct d on d.m = g.m and d.sid = g.sid
  left join shared sh on sh.m = g.m and sh.sid = g.sid
  order by g.m, g.sname, g.sid;
end;
$$;

revoke all on function public.platform_infra_cost_add_v1(date,uuid,text,numeric,text,text,text) from public, anon;
revoke all on function public.platform_infra_cost_void_v1(uuid,text) from public, anon;
revoke all on function public.platform_infra_cost_entries_v1(date) from public, anon;
revoke all on function public.platform_infra_cost_by_shop_v1(date,date) from public, anon;
grant execute on function public.platform_infra_cost_add_v1(date,uuid,text,numeric,text,text,text) to authenticated;
grant execute on function public.platform_infra_cost_void_v1(uuid,text) to authenticated;
grant execute on function public.platform_infra_cost_entries_v1(date) to authenticated;
grant execute on function public.platform_infra_cost_by_shop_v1(date,date) to authenticated;
