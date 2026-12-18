-- Disposable PostgreSQL fixture for SaaS infrastructure cost tracking. No hosted credentials or production rows.
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
end $$;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('wsp.test_user',true),'')::uuid$$;
create table public.shops(id uuid primary key default gen_random_uuid(),name text,plan_code text,subscription_status text,created_at timestamptz default now());
create table public.subscription_plans(plan_code text primary key,monthly_price numeric);
create table public.saas_shop_subscriptions(shop_id uuid primary key,plan_code text,status text);
create table public.saas_platform_admins(user_id uuid primary key,created_at timestamptz default now());
create table public.sales(id uuid primary key default gen_random_uuid(),shop_id uuid,status text,created_at timestamptz default now());
create table public.ai_activity_logs(id uuid primary key default gen_random_uuid(),shop_id uuid,created_at timestamptz default now());
create table public.invoice_ingestions(id uuid primary key default gen_random_uuid(),shop_id uuid,created_at timestamptz default now());
create function public.saas_is_platform_admin(p_user_id uuid default auth.uid()) returns boolean language sql stable security definer set search_path to 'public','auth'
as $$select exists(select 1 from public.saas_platform_admins a where a.user_id=p_user_id)$$;
