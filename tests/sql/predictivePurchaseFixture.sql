-- Disposable PostgreSQL fixture for Predictive Purchase Planning V1. No hosted credentials or production rows.
-- Sales are generated relative to today (India time) so the assertions stay valid on any day.
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
end $$;
create extension if not exists pgcrypto;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$select '00000000-0000-0000-0000-000000000001'::uuid$$;
create table public.shops(id uuid primary key, name text);
create table public.shop_settings(shop_id uuid primary key references public.shops(id), updated_at timestamptz default now());
create table public.suppliers(id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops(id), supplier_name text not null, mobile text, active boolean not null default true, updated_at timestamptz default now());
create table public.products(id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops(id), product_name text not null, brand text, size_ml integer, purchase_price numeric default 0, minimum_stock integer default 0, units_per_case integer default 1, active boolean not null default true, quick_snack_price integer);
create table public.inventory(id uuid primary key default gen_random_uuid(), shop_id uuid not null, product_id uuid not null, quantity integer not null default 0);
create table public.sales(id uuid primary key default gen_random_uuid(), shop_id uuid not null, status text not null default 'COMPLETED', created_at timestamptz not null);
create table public.sale_items(id uuid primary key default gen_random_uuid(), shop_id uuid not null, sale_id uuid not null references public.sales(id), product_id uuid not null, quantity integer not null);
create table public.purchase_orders(id uuid primary key default gen_random_uuid(), shop_id uuid not null, supplier_id uuid not null, status text not null, expected_date date, created_at timestamptz not null default now(), approved_at timestamptz);
create table public.purchase_order_items(id uuid primary key default gen_random_uuid(), shop_id uuid not null, purchase_order_id uuid not null references public.purchase_orders(id), product_id uuid not null, ordered_quantity integer not null, received_quantity integer not null default 0);
create table public.purchases(id uuid primary key default gen_random_uuid(), shop_id uuid not null, supplier_id uuid, invoice_date date not null, purchase_order_id uuid);
create table public.purchase_items(id uuid primary key default gen_random_uuid(), purchase_id uuid not null references public.purchases(id), product_id uuid not null, purchase_price numeric not null, landed_unit_cost numeric);
create table public.sale_return_requests(id uuid primary key default gen_random_uuid(), shop_id uuid not null, sale_id uuid, status text not null default 'PENDING', created_at timestamptz not null default now(), reviewed_at timestamptz);
create table public.sale_return_items(id uuid primary key default gen_random_uuid(), shop_id uuid not null, return_request_id uuid not null references public.sale_return_requests(id), product_id uuid not null, quantity integer not null);
create table public.inventory_receipt_lots(id uuid primary key default gen_random_uuid(), shop_id uuid not null, product_id uuid not null, received_at timestamptz not null, received_quantity integer not null);
create table public.audit_log(id bigserial primary key, shop_id uuid, action text, entity_id text, meta jsonb);
create function public.assert_shop_access() returns uuid language sql stable as $$select current_setting('wsp.test_shop')::uuid$$;
create function public.current_user_role() returns text language sql stable as $$select nullif(current_setting('wsp.test_role',true),'')$$;
create function public.write_audit(p_shop_id uuid, p_action text, p_entity_type text, p_entity_id text, p_old_data jsonb, p_new_data jsonb, p_metadata jsonb)
returns void language sql as $$insert into public.audit_log(shop_id,action,entity_id,meta) values(p_shop_id,p_action,p_entity_id,p_metadata)$$;

-- Shop A: general cases. Shop B: dry day. Shop C: festival question.
insert into public.shops values ('00000000-0000-0000-0000-0000000000a1','Shop A'),('00000000-0000-0000-0000-0000000000b1','Shop B'),('00000000-0000-0000-0000-0000000000c1','Shop C');
insert into public.shop_settings(shop_id) values ('00000000-0000-0000-0000-0000000000a1'),('00000000-0000-0000-0000-0000000000b1'),('00000000-0000-0000-0000-0000000000c1');
insert into public.suppliers(id,shop_id,supplier_name,mobile) values
  ('00000000-0000-0000-0000-00000000005a','00000000-0000-0000-0000-0000000000a1','Depot A','9000000001'),
  ('00000000-0000-0000-0000-00000000005b','00000000-0000-0000-0000-0000000000a1','Slow Depot','9000000002'),
  ('00000000-0000-0000-0000-00000000005c','00000000-0000-0000-0000-0000000000b1','Depot B',null),
  ('00000000-0000-0000-0000-00000000005d','00000000-0000-0000-0000-0000000000c1','Depot C',null);
insert into public.products(id,shop_id,product_name,purchase_price,units_per_case,quick_snack_price) values
  ('00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000a1','Steady 750',500,12,null),   -- 120 stock, 6/day
  ('00000000-0000-0000-0000-0000000000f2','00000000-0000-0000-0000-0000000000a1','Fast 180',90,48,null),     -- 10 stock, 5/day
  ('00000000-0000-0000-0000-0000000000f3','00000000-0000-0000-0000-0000000000a1','Dead 1000',900,6,null),    -- 50 stock, no sales
  ('00000000-0000-0000-0000-0000000000f4','00000000-0000-0000-0000-0000000000a1','Drafted 750',400,12,null), -- like Steady, with a draft PO of 24
  ('00000000-0000-0000-0000-0000000000f5','00000000-0000-0000-0000-0000000000a1','Snacks ₹10',0,1,10),      -- quick snack: never planned
  ('00000000-0000-0000-0000-0000000000f6','00000000-0000-0000-0000-0000000000a1','Slow Lead 750',300,12,null),-- like Steady, supplier lead 10 days
  ('00000000-0000-0000-0000-0000000000f7','00000000-0000-0000-0000-0000000000b1','Dry Beer',100,24,null),    -- 20 stock, 3/day, dry day ahead
  ('00000000-0000-0000-0000-0000000000f8','00000000-0000-0000-0000-0000000000c1','Festive Rum',350,12,null); -- 120 stock, 6/day
insert into public.inventory(shop_id,product_id,quantity) values
  ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000f1',120),
  ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000f2',10),
  ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000f3',50),
  ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000f4',120),
  ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000f6',120),
  ('00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000f7',20),
  ('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000f8',120);

-- 30 days of sales ending today, one bill per product per day, at 12:00 India time.
do $$
declare k integer; v_sale uuid; v_today date:=(now() at time zone 'Asia/Kolkata')::date; r record;
begin
  for r in select * from (values
    ('00000000-0000-0000-0000-0000000000a1'::uuid,'00000000-0000-0000-0000-0000000000f1'::uuid,6),
    ('00000000-0000-0000-0000-0000000000a1'::uuid,'00000000-0000-0000-0000-0000000000f2'::uuid,5),
    ('00000000-0000-0000-0000-0000000000a1'::uuid,'00000000-0000-0000-0000-0000000000f4'::uuid,6),
    ('00000000-0000-0000-0000-0000000000a1'::uuid,'00000000-0000-0000-0000-0000000000f6'::uuid,6),
    ('00000000-0000-0000-0000-0000000000a1'::uuid,'00000000-0000-0000-0000-0000000000f5'::uuid,9),
    ('00000000-0000-0000-0000-0000000000b1'::uuid,'00000000-0000-0000-0000-0000000000f7'::uuid,3),
    ('00000000-0000-0000-0000-0000000000c1'::uuid,'00000000-0000-0000-0000-0000000000f8'::uuid,6)) t(shop,product,qty)
  loop
    for k in 0..29 loop
      insert into public.sales(shop_id,created_at) values(r.shop,((v_today-k)::timestamp+interval '12 hours') at time zone 'Asia/Kolkata') returning id into v_sale;
      insert into public.sale_items(shop_id,sale_id,product_id,quantity) values(r.shop,v_sale,r.product,r.qty);
    end loop;
  end loop;
  -- A voided bill must not count.
  insert into public.sales(shop_id,status,created_at) values('00000000-0000-0000-0000-0000000000a1','VOID',now()) returning id into v_sale;
  insert into public.sale_items(shop_id,sale_id,product_id,quantity) values('00000000-0000-0000-0000-0000000000a1',v_sale,'00000000-0000-0000-0000-0000000000f1',500);
end $$;

-- Recent purchase costs: Depot A for Steady/Drafted/Fast, Slow Depot for Slow Lead.
insert into public.purchases(id,shop_id,supplier_id,invoice_date) values
  ('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-00000000005a',current_date-20),
  ('00000000-0000-0000-0000-0000000000e2','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-00000000005b',current_date-20);
insert into public.purchase_items(purchase_id,product_id,purchase_price,landed_unit_cost) values
  ('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-0000000000f1',480,490),
  ('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-0000000000f2',85,null),
  ('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-0000000000f4',380,390),
  ('00000000-0000-0000-0000-0000000000e2','00000000-0000-0000-0000-0000000000f6',290,300);

-- Draft PO for Drafted 750 (24 units outstanding).
insert into public.purchase_orders(id,shop_id,supplier_id,status) values('00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-00000000005a','DRAFT');
insert into public.purchase_order_items(shop_id,purchase_order_id,product_id,ordered_quantity) values('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-0000000000f4',24);
