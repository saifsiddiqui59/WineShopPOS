-- Vision Checkout · shared photo library across shops.
-- Photos one shop teaches (or confirms at billing) help every other shop that sells the
-- same product, so each new shop starts more accurate than the last. Products are matched
-- across shops by barcode (EAN printed on the bottle), else by brand + name + ml.
-- Only the photo's vector (a list of numbers) is shared: never the photo itself, the shop's
-- name, prices, stock or sales. Each shop can stop sharing or stop using shared photos.
-- Additive only: one settings table, one key function + index, four functions; the listing
-- function vision_samples_v1 keeps its signature and adds rows with source 'SHARED'.

create table if not exists public.vision_share_settings (
  shop_id uuid primary key references public.shops(id) on delete cascade,
  share_photos boolean not null default true,
  use_shared boolean not null default true,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);
alter table public.vision_share_settings enable row level security;
revoke all on public.vision_share_settings from anon, authenticated;

-- Same product in any shop gives the same key. Barcode first (digits only, 8+ long),
-- otherwise brand + name letters/digits + ml (needs ml, so "Kingfisher 650" never
-- matches "Kingfisher 330").
create or replace function public.vision_product_key(p_barcode text, p_brand text, p_name text, p_size_ml integer)
returns text
language sql
immutable
parallel safe
as $function$
  select case
    when length(regexp_replace(coalesce(p_barcode, ''), '[^0-9]', '', 'g')) >= 8
      then 'B:' || regexp_replace(p_barcode, '[^0-9]', '', 'g')
    when coalesce(p_size_ml, 0) > 0 and length(regexp_replace(lower(coalesce(p_name, '')), '[^a-z0-9]', '', 'g')) >= 3
      then 'N:' || regexp_replace(lower(coalesce(p_brand, '') || coalesce(p_name, '')), '[^a-z0-9]', '', 'g') || ':' || p_size_ml
    else null
  end
$function$;

create index if not exists products_vision_key_idx
  on public.products (public.vision_product_key(barcode, brand, product_name, size_ml));

-- All photo vectors the billing PC uses for one model: the shop's own, plus up to 20 per
-- product from other shops that share (taught photos first, newest first). Shared rows
-- carry this shop's product_id, no photo path, and source 'SHARED'.
create or replace function public.vision_samples_v1(p_model text)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid := public.assert_shop_access();
  v_use boolean := coalesce((select use_shared from public.vision_share_settings where shop_id = v_shop), true);
begin
  return coalesce((
    select jsonb_agg(x.row order by x.sort_at)
    from (
      select jsonb_build_object('id', s.id, 'product_id', s.product_id, 'vector', s.vector,
               'image_path', s.image_path, 'source', s.source, 'created_at', s.created_at) as row,
             s.created_at as sort_at
      from public.vision_product_samples s
      where s.shop_id = v_shop and s.model = p_model
      union all
      select jsonb_build_object('id', sh.id, 'product_id', sh.own_product, 'vector', sh.vector,
               'image_path', null, 'source', 'SHARED', 'created_at', sh.created_at),
             sh.created_at
      from (
        select s.id, s.vector, s.created_at, own.id as own_product,
               row_number() over (partition by own.id order by (s.source = 'TEACH') desc, s.created_at desc) as rn
        from public.products own
        join public.products other
          on public.vision_product_key(other.barcode, other.brand, other.product_name, other.size_ml)
           = public.vision_product_key(own.barcode, own.brand, own.product_name, own.size_ml)
         and other.shop_id <> v_shop
        join public.vision_product_samples s on s.product_id = other.id and s.shop_id = other.shop_id and s.model = p_model
        left join public.vision_share_settings ss on ss.shop_id = s.shop_id
        where v_use
          and own.shop_id = v_shop
          and coalesce(own.active, true)
          and public.vision_product_key(own.barcode, own.brand, own.product_name, own.size_ml) is not null
          and coalesce(ss.share_photos, true)
      ) sh
      where sh.rn <= 20
    ) x
  ), '[]'::jsonb);
end;
$function$;

create or replace function public.vision_share_settings_v1()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid := public.assert_shop_access();
  v_share boolean; v_use boolean;
begin
  select share_photos, use_shared into v_share, v_use from public.vision_share_settings where shop_id = v_shop;
  return jsonb_build_object('share_photos', coalesce(v_share, true), 'use_shared', coalesce(v_use, true));
end;
$function$;

create or replace function public.vision_share_settings_set_v1(p_share_photos boolean, p_use_shared boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid := public.assert_shop_access();
begin
  if coalesce(public.current_user_role(), '') not in ('ADMIN','MANAGER') then raise exception 'Manager or Admin role required'; end if;
  insert into public.vision_share_settings(shop_id, share_photos, use_shared, updated_by, updated_at)
  values (v_shop, coalesce(p_share_photos, true), coalesce(p_use_shared, true), auth.uid(), now())
  on conflict (shop_id) do update set share_photos = excluded.share_photos, use_shared = excluded.use_shared,
    updated_by = excluded.updated_by, updated_at = now();
  return public.vision_share_settings_v1();
end;
$function$;

-- How much the shared library already covers this shop (counts only; no shop names).
create or replace function public.vision_shared_stats_v1(p_model text)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid := public.assert_shop_access();
begin
  return (
    select jsonb_build_object(
      'shops', count(distinct s.shop_id),
      'products_covered', count(distinct own.id),
      'photos', count(s.id))
    from public.products own
    join public.products other
      on public.vision_product_key(other.barcode, other.brand, other.product_name, other.size_ml)
       = public.vision_product_key(own.barcode, own.brand, own.product_name, own.size_ml)
     and other.shop_id <> v_shop
    join public.vision_product_samples s on s.product_id = other.id and s.shop_id = other.shop_id and s.model = p_model
    left join public.vision_share_settings ss on ss.shop_id = s.shop_id
    where own.shop_id = v_shop and coalesce(own.active, true) and coalesce(ss.share_photos, true)
      and public.vision_product_key(own.barcode, own.brand, own.product_name, own.size_ml) is not null);
end;
$function$;

revoke all on function public.vision_samples_v1(text) from public, anon;
revoke all on function public.vision_share_settings_v1() from public, anon;
revoke all on function public.vision_share_settings_set_v1(boolean, boolean) from public, anon;
revoke all on function public.vision_shared_stats_v1(text) from public, anon;
grant execute on function public.vision_samples_v1(text) to authenticated;
grant execute on function public.vision_share_settings_v1() to authenticated;
grant execute on function public.vision_share_settings_set_v1(boolean, boolean) to authenticated;
grant execute on function public.vision_shared_stats_v1(text) to authenticated;
