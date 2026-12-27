-- A shop's own free AI account (OpenRouter), so that shops do not share one free limit.
-- locked_key is encrypted by the saksh-dev function; the database never sees the real key.
create table if not exists public.shop_ai_accounts (
  shop_id uuid primary key references public.shops(id) on delete cascade,
  locked_key text not null check (length(locked_key) between 40 and 600),
  connected_by uuid not null default auth.uid(),
  connected_at timestamptz not null default now()
);

-- No policies on purpose: only the two functions below reach this table.
alter table public.shop_ai_accounts enable row level security;
revoke all on public.shop_ai_accounts from public, anon, authenticated;

-- The shop's account, or null. ai_scope_shops refuses anyone who is not an active ADMIN of the shop.
create or replace function public.ai_shop_account(p_anchor_shop_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform 1 from public.ai_scope_shops(p_anchor_shop_id, 'SHOP');
  return (select jsonb_build_object('locked_key', locked_key, 'connected_at', connected_at)
          from public.shop_ai_accounts where shop_id = p_anchor_shop_id);
end;
$$;

-- Saves the shop's account; without a key it is disconnected.
create or replace function public.ai_set_shop_account(p_anchor_shop_id uuid, p_locked_key text default null)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  perform 1 from public.ai_scope_shops(p_anchor_shop_id, 'SHOP');
  if p_locked_key is null then
    delete from public.shop_ai_accounts where shop_id = p_anchor_shop_id;
    return false;
  end if;
  insert into public.shop_ai_accounts (shop_id, locked_key) values (p_anchor_shop_id, p_locked_key)
  on conflict (shop_id) do update set locked_key = excluded.locked_key, connected_by = auth.uid(), connected_at = now();
  return true;
end;
$$;

revoke all on function public.ai_shop_account(uuid), public.ai_set_shop_account(uuid, text) from public, anon;
grant execute on function public.ai_shop_account(uuid), public.ai_set_shop_account(uuid, text) to authenticated;

notify pgrst, 'reload schema';
