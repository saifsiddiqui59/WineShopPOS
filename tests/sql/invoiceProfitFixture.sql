-- Disposable PostgreSQL fixture for the F02 invoice profit report. No hosted credentials or production rows.
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
end $$;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$select '00000000-0000-0000-0000-000000000001'::uuid$$;
create table public.sales(id uuid primary key default gen_random_uuid(),shop_id uuid,invoice_number text,status text,subtotal numeric,grand_total numeric,created_at timestamptz default now());
create table public.sale_items(id uuid primary key default gen_random_uuid(),shop_id uuid,sale_id uuid,product_id uuid,product_name_snapshot text,barcode_snapshot text,quantity integer,unit_price numeric,line_total numeric,cost_price_snapshot numeric,fifo_unit_cost numeric,fifo_line_cost numeric,created_at timestamptz default now());
create table public.sale_return_requests(id uuid primary key default gen_random_uuid(),shop_id uuid,sale_id uuid,status text,created_at timestamptz default now(),reviewed_at timestamptz);
create table public.sale_return_items(id uuid primary key default gen_random_uuid(),shop_id uuid,return_request_id uuid,sale_item_id uuid,product_id uuid,quantity integer,line_refund numeric);
create function public.assert_shop_access() returns uuid language sql stable as $$select current_setting('wsp.test_shop')::uuid$$;
create function public.current_user_role() returns text language sql stable as $$select current_setting('wsp.test_role',true)$$;
