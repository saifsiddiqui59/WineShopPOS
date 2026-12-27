-- The parts the shop AI account uses: shops, the signed-in user, and the owner check of the AI functions.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
end $$;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.user', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
create table public.shops (id uuid primary key);
create table public.test_admins (user_id uuid, shop_id uuid);
insert into public.shops values ('00000000-0000-4000-8000-00000000000a'), ('00000000-0000-4000-8000-00000000000b');
insert into public.test_admins values ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-00000000000a'), ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-00000000000b');
create function public.ai_scope_shops(p_anchor_shop_id uuid, p_scope text) returns table(shop_id uuid, shop_name text, organization_id uuid)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from test_admins t where t.user_id = auth.uid() and t.shop_id = p_anchor_shop_id) then raise exception 'AI_OWNER_ACCESS_DENIED'; end if;
  return query select p_anchor_shop_id, 'Shop'::text, null::uuid;
end $$;
