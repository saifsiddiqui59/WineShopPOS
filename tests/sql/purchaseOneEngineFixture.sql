-- Extra stand-ins needed by the old purchase functions (run before 20261219190000_purchase_one_engine.sql).
alter table public.products add column if not exists barcode text;
alter table public.products add column if not exists selling_price numeric default 0;
alter table public.purchases add column if not exists status text not null default 'RECEIVED';
alter table public.shop_settings add column if not exists smart_purchase_alerts_enabled boolean default false;
create table if not exists public.purchase_alert_states(shop_id uuid not null, product_id uuid not null, alert_type text not null default 'REORDER',
  last_condition_signature text, last_notified_at timestamptz, snoozed_until timestamptz, last_seen_at timestamptz default now(),
  updated_at timestamptz default now(), primary key(shop_id,product_id,alert_type));
create or replace function public.assert_admin() returns void language plpgsql as $$
begin if current_setting('wsp.test_role',true)<>'ADMIN' then raise exception 'ADMIN_REQUIRED'; end if; end $$;
create or replace function public.net_units_sold_by_product(p_shop_id uuid, p_from timestamptz, p_to timestamptz)
returns table(product_id uuid, units_sold bigint, last_sale_at timestamptz) language sql stable as $$
  select si.product_id,sum(si.quantity)::bigint,max(s.created_at) from public.sale_items si join public.sales s on s.id=si.sale_id
  where s.shop_id=p_shop_id and s.status<>'VOID' and s.created_at>=p_from and s.created_at<p_to group by 1 $$;
create or replace function public.current_inventory_cost_by_product(p_shop_id uuid)
returns table(product_id uuid, current_stock integer, tracked_quantity numeric, tracked_cost numeric, untracked_quantity numeric, inventory_cost numeric)
language sql stable as $$
  select i.product_id,i.quantity,i.quantity::numeric,i.quantity*coalesce(p.purchase_price,0),0::numeric,i.quantity*coalesce(p.purchase_price,0)
  from public.inventory i join public.products p on p.id=i.product_id where i.shop_id=p_shop_id $$;
create table if not exists public.profiles(id uuid primary key default gen_random_uuid(), shop_id uuid, email text, role text, active boolean default true);
alter table public.shops add column if not exists active boolean default true;
do $$ begin if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if; end $$;
