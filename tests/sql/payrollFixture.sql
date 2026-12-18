-- Disposable PostgreSQL fixture for F01 payroll. No hosted credentials or production rows.
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
end $$;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$select '00000000-0000-0000-0000-000000000001'::uuid$$;
create table public.shops(id uuid primary key, name text);
create table public.profiles(id uuid primary key, shop_id uuid not null references public.shops(id), full_name text, role text, active boolean default true);
create table public.expense_categories(id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops(id) on delete cascade, name text not null, active boolean not null default true, created_at timestamptz not null default now(), unique(shop_id,name));
create table public.expenses(id uuid primary key default gen_random_uuid(), shop_id uuid not null, category_id uuid not null, expense_date date not null, amount numeric not null check (amount>0), description text not null, payment_method text not null, reference_number text, status text not null default 'ACTIVE', entered_by uuid not null, voided_by uuid, void_reason text, voided_at timestamptz, created_at timestamptz not null default now());
create table public.audit_log(id bigserial primary key, shop_id uuid, action text, entity_id text, meta jsonb);
create function public.assert_shop_access() returns uuid language sql stable as $$select current_setting('wsp.test_shop')::uuid$$;
create function public.current_shop_id() returns uuid language sql stable as $$select current_setting('wsp.test_shop')::uuid$$;
create function public.current_user_role() returns text language sql stable as $$select current_setting('wsp.test_role',true)$$;
create function public.write_audit(p_shop_id uuid, p_action text, p_entity_type text, p_entity_id text, p_old_data jsonb, p_new_data jsonb, p_metadata jsonb)
returns void language sql as $$insert into public.audit_log(shop_id,action,entity_id,meta) values(p_shop_id,p_action,p_entity_id,p_metadata)$$;
insert into public.shops values ('00000000-0000-0000-0000-0000000000a1','Shop A'),('00000000-0000-0000-0000-0000000000b1','Shop B');
insert into public.profiles values ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000a1','Owner A','ADMIN',true),
  ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-0000000000b1','Cashier B','CASHIER',true);
-- Shop A already has a "Salary" category; Shop B does not (payroll must create it).
insert into public.expense_categories(shop_id,name) values ('00000000-0000-0000-0000-0000000000a1','Salary');
