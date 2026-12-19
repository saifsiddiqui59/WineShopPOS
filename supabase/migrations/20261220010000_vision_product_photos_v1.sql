-- Vision Checkout · photo to bill.
-- Taught product photos: a small JPEG in a private bucket plus the photo's vector
-- (embedding) per recognition model, so the billing PC can suggest products from a photo.
-- Photos confirmed by the cashier at billing are added too ("CONFIRMED"), so recognition
-- improves with use. Prices are never stored or decided here.
-- Also a per-shop daily cap for the optional label-reading LLM (edge function
-- vision-label-read), so a bug or misuse can never run up the AI bill.
-- Additive only: one private bucket, two tables, five functions.

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('product-vision', 'product-vision', false, 1048576, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists product_vision_read_shop on storage.objects;
create policy product_vision_read_shop on storage.objects for select to authenticated
using (bucket_id = 'product-vision' and (storage.foldername(name))[1] = public.current_shop_id()::text);

drop policy if exists product_vision_insert_shop on storage.objects;
create policy product_vision_insert_shop on storage.objects for insert to authenticated
with check (bucket_id = 'product-vision' and (storage.foldername(name))[1] = public.current_shop_id()::text);

drop policy if exists product_vision_delete_manager on storage.objects;
create policy product_vision_delete_manager on storage.objects for delete to authenticated
using (bucket_id = 'product-vision' and (storage.foldername(name))[1] = public.current_shop_id()::text
       and public.current_user_role() in ('ADMIN','MANAGER'));

create table if not exists public.vision_product_samples (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  model text not null,
  vector text not null,
  image_path text,
  source text not null default 'TEACH' check (source in ('TEACH','CONFIRMED')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists vision_product_samples_shop_idx on public.vision_product_samples (shop_id, model, product_id, created_at desc);
alter table public.vision_product_samples enable row level security;
revoke all on public.vision_product_samples from anon, authenticated;

create table if not exists public.vision_llm_usage (
  shop_id uuid not null references public.shops(id) on delete cascade,
  day date not null,
  calls integer not null default 0,
  primary key (shop_id, day)
);
alter table public.vision_llm_usage enable row level security;
revoke all on public.vision_llm_usage from anon, authenticated;

-- Adds one photo vector. Any shop role (the cashier confirms at billing). Keeps at most
-- 40 photos per product and model: the oldest confirmed ones go first, taught ones last.
create or replace function public.vision_sample_add_v1(
  p_product_id uuid, p_model text, p_vector text, p_image_path text default null, p_source text default 'TEACH')
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid := public.assert_shop_access();
  v_id uuid;
  v_removed text[];
begin
  if p_model is null or p_model !~ '^[a-z0-9][a-z0-9._-]{1,40}$' then raise exception 'Unknown model'; end if;
  if p_vector is null or length(p_vector) < 100 or length(p_vector) > 20000 or p_vector !~ '^[A-Za-z0-9+/=]+$' then raise exception 'Bad vector'; end if;
  if coalesce(p_source, '') not in ('TEACH','CONFIRMED') then raise exception 'Bad source'; end if;
  if p_image_path is not null and split_part(p_image_path, '/', 1) <> v_shop::text then raise exception 'Photo belongs to another shop'; end if;
  if not exists (select 1 from public.products p where p.id = p_product_id and p.shop_id = v_shop) then raise exception 'Product not found'; end if;
  if p_source = 'TEACH' and coalesce(public.current_user_role(), '') not in ('ADMIN','MANAGER') then raise exception 'Manager or Admin role required to teach products'; end if;

  insert into public.vision_product_samples(shop_id, product_id, model, vector, image_path, source)
  values (v_shop, p_product_id, p_model, p_vector, left(p_image_path, 300), p_source)
  returning id into v_id;

  with extra as (
    select s.id, s.image_path from public.vision_product_samples s
    where s.shop_id = v_shop and s.product_id = p_product_id and s.model = p_model
    order by (s.source = 'TEACH') desc, s.created_at desc
    offset 40
  ), gone as (
    delete from public.vision_product_samples s using extra where s.id = extra.id returning extra.image_path
  )
  select array_agg(image_path) filter (where image_path is not null) into v_removed from gone;

  return jsonb_build_object('id', v_id, 'removed_paths', coalesce(to_jsonb(v_removed), '[]'::jsonb));
end;
$function$;

-- All photo vectors of the shop for one model (billing PC keeps them in memory).
create or replace function public.vision_samples_v1(p_model text)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid := public.assert_shop_access();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'product_id', s.product_id, 'vector', s.vector,
                     'image_path', s.image_path, 'source', s.source, 'created_at', s.created_at) order by s.created_at)
                   from public.vision_product_samples s
                   where s.shop_id = v_shop and s.model = p_model), '[]'::jsonb);
end;
$function$;

create or replace function public.vision_sample_delete_v1(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid := public.assert_shop_access();
  v_path text;
begin
  if coalesce(public.current_user_role(), '') not in ('ADMIN','MANAGER') then raise exception 'Manager or Admin role required'; end if;
  delete from public.vision_product_samples where id = p_id and shop_id = v_shop returning image_path into v_path;
  if not found then raise exception 'Photo not found'; end if;
  return jsonb_build_object('deleted', true, 'image_path', v_path);
end;
$function$;

-- Daily LLM cap, called only by the vision-label-read edge function (service role).
create or replace function public.vision_llm_take_v1(p_shop uuid, p_limit integer default 1500)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_day date := (now() at time zone 'Asia/Kolkata')::date;
  v_calls integer;
begin
  insert into public.vision_llm_usage(shop_id, day, calls) values (p_shop, v_day, 1)
  on conflict (shop_id, day) do update set calls = public.vision_llm_usage.calls + 1
  where public.vision_llm_usage.calls < greatest(coalesce(p_limit, 1500), 0)
  returning calls into v_calls;
  return jsonb_build_object('allowed', v_calls is not null, 'calls', coalesce(v_calls, p_limit));
end;
$function$;

-- Owner view of today's LLM use (so the cost is visible).
create or replace function public.vision_llm_usage_v1()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid := public.assert_shop_access();
begin
  return jsonb_build_object(
    'today', coalesce((select calls from public.vision_llm_usage where shop_id = v_shop and day = (now() at time zone 'Asia/Kolkata')::date), 0),
    'last_30_days', coalesce((select sum(calls) from public.vision_llm_usage where shop_id = v_shop and day > (now() at time zone 'Asia/Kolkata')::date - 30), 0));
end;
$function$;

revoke all on function public.vision_sample_add_v1(uuid, text, text, text, text) from public, anon;
revoke all on function public.vision_samples_v1(text) from public, anon;
revoke all on function public.vision_sample_delete_v1(uuid) from public, anon;
revoke all on function public.vision_llm_take_v1(uuid, integer) from public, anon, authenticated;
revoke all on function public.vision_llm_usage_v1() from public, anon;
grant execute on function public.vision_sample_add_v1(uuid, text, text, text, text) to authenticated;
grant execute on function public.vision_samples_v1(text) to authenticated;
grant execute on function public.vision_sample_delete_v1(uuid) to authenticated;
grant execute on function public.vision_llm_take_v1(uuid, integer) to service_role;
grant execute on function public.vision_llm_usage_v1() to authenticated;
