-- Disposable PostgreSQL fixture for vision_product_photos_v1. No hosted data.
do $$ begin
  if not exists(select 1 from pg_roles where rolname='anon') then create role anon; end if;
  if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if;
  if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role; end if;
end $$;
create schema if not exists auth;
create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
create schema if not exists storage;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$select string_to_array(name, '/')$$;
create table public.shops(id uuid primary key);
insert into public.shops values ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000b1');
create table public.products(id uuid primary key, shop_id uuid references public.shops(id), product_name text);
insert into public.products values
  ('00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-0000000000a1', 'KF Strong 650'),
  ('00000000-0000-0000-0000-00000000f002', '00000000-0000-0000-0000-0000000000b1', 'Other shop beer');
create function public.assert_shop_access() returns uuid language sql stable as $$select current_setting('wsp.test_shop')::uuid$$;
create function public.current_shop_id() returns uuid language sql stable as $$select current_setting('wsp.test_shop')::uuid$$;
create function public.current_user_role() returns text language sql stable as $$select current_setting('wsp.test_role',true)$$;
