-- Disposable PostgreSQL fixture for owner_staff_performance_v1. No hosted data.
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
end $$;
create table public.profiles(id uuid primary key, shop_id uuid, full_name text, role text);
create table public.sales(id uuid primary key default gen_random_uuid(), shop_id uuid, cashier_id uuid, status text, grand_total numeric, discount numeric default 0, created_at timestamptz);
create table public.sale_return_requests(id uuid primary key default gen_random_uuid(), shop_id uuid, sale_id uuid, status text, total_refund numeric, created_at timestamptz, reviewed_at timestamptz);
create table public.cashier_shifts(id uuid primary key default gen_random_uuid(), shop_id uuid, cashier_id uuid, status text, cash_difference numeric, business_date date);
create function public.assert_shop_access() returns uuid language sql stable as $$select current_setting('wsp.test_shop')::uuid$$;
create function public.current_user_role() returns text language sql stable as $$select current_setting('wsp.test_role',true)$$;
insert into public.profiles values ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-0000000000a1','Asha','CASHIER'),
 ('00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-0000000000a1','Bilal','CASHIER'),
 ('00000000-0000-0000-0000-00000000000c','00000000-0000-0000-0000-0000000000b1','Other shop','CASHIER');
