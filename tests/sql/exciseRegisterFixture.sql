-- Disposable PostgreSQL fixture for excise_stock_register_v1. No hosted data.
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
end $$;
create table public.products(id uuid primary key, shop_id uuid, product_name text, brand text, size_ml integer, active boolean default true, quick_snack_price integer);
create table public.inventory(shop_id uuid, product_id uuid, quantity integer);
create table public.purchases(id uuid primary key, shop_id uuid, purchase_number text, invoice_number text);
create table public.stock_movements(id uuid primary key default gen_random_uuid(), shop_id uuid, product_id uuid, movement_type text, quantity_change integer, quantity_before integer, quantity_after integer, reference_type text, reference_id uuid, created_at timestamptz);
create function public.assert_shop_access() returns uuid language sql stable as $$select current_setting('wsp.test_shop')::uuid$$;
create function public.current_user_role() returns text language sql stable as $$select current_setting('wsp.test_role',true)$$;
create function public.assert_manager_or_admin() returns void language plpgsql stable as $$begin if public.current_user_role() not in ('ADMIN','MANAGER') then raise exception 'Manager or Admin role required'; end if; end$$;
