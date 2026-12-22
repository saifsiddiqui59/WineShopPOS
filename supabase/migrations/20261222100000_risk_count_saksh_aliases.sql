-- DEV: extend existing stock counts and SAKSH catalogue matching; no independent inventory ledger.
begin;
create table public.saksh_billing_aliases (
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80 and name=lower(btrim(name)) and name !~ '[[:cntrl:]]' and name not in ('can','bottle','beer','wine','pack','piece','ml','more','it','them','cash','upi','card','cancel','bill','billing','stop','checkout','payment')),
  product_id uuid not null references public.products(id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  primary key(shop_id,name)
);
alter table public.saksh_billing_aliases enable row level security;
revoke all on public.saksh_billing_aliases from public, anon, authenticated;
grant select, insert, delete on public.saksh_billing_aliases to authenticated;
create policy saksh_alias_read on public.saksh_billing_aliases for select to authenticated using (
  shop_id=public.current_shop_id() and public.current_user_role()='ADMIN' and public.shop_access_allowed(shop_id)
);
create policy saksh_alias_insert on public.saksh_billing_aliases for insert to authenticated with check (
  shop_id=public.current_shop_id() and public.current_user_role()='ADMIN' and public.shop_access_allowed(shop_id)
  and created_by=auth.uid()
  and exists(select 1 from public.get_products() p where p.id=saksh_billing_aliases.product_id and p.shop_id=saksh_billing_aliases.shop_id and p.active and coalesce(p.sku,'') not like 'WSP-SNACK-%')
);
create policy saksh_alias_delete on public.saksh_billing_aliases for delete to authenticated using (
  shop_id=public.current_shop_id() and public.current_user_role()='ADMIN' and public.shop_access_allowed(shop_id)
);
-- Explicitly read-only ranking. Positive stock + historic sales followed by recent inactivity is a signal, never proof of loss.
create or replace function public.stock_count_risk_v1(p_limit integer default 20)
returns table(product_id uuid, product_name text, system_stock integer, stock_value numeric, previous_variances bigint, units_prior bigint, units_recent bigint, score integer)
language sql stable security invoker set search_path='' as $$
with scope as (
  select public.current_shop_id() as shop
  where auth.uid() is not null and public.current_user_role() in ('ADMIN','MANAGER')
    and public.shop_access_allowed(public.current_shop_id())
), variances as (
  select i.product_id,count(*) as n
  from public.stock_count_items i join public.stock_counts c on c.id=i.stock_count_id and c.shop_id=i.shop_id
  join scope s on s.shop=i.shop_id
  where c.status='APPROVED' and c.approved_at>=now()-interval '90 days'
    and i.counted_quantity is not null and i.counted_quantity<>i.expected_quantity
  group by i.product_id
), activity as (
  select si.product_id,
    coalesce(sum(si.quantity) filter(where b.created_at<now()-interval '7 days'),0)::bigint as prior,
    coalesce(sum(si.quantity) filter(where b.created_at>=now()-interval '7 days'),0)::bigint as recent
  from public.sale_items si join public.sales b on b.id=si.sale_id and b.shop_id=si.shop_id
  join scope s on s.shop=si.shop_id
  where b.created_at>=now()-interval '35 days' and b.status not in ('VOID','VOIDED','RETURNED') and si.quantity>0
  group by si.product_id
), base as (
  select p.id,p.product_name,coalesce(i.quantity,0) as qty,
    greatest(coalesce(i.quantity,0),0)*greatest(coalesce(p.purchase_price,0),0) as val,
    coalesce(v.n,0) as n,coalesce(a.prior,0) as prior,coalesce(a.recent,0) as recent
  from public.get_products() p join scope s on s.shop=p.shop_id
  left join public.inventory i on i.shop_id=p.shop_id and i.product_id=p.id
  left join variances v on v.product_id=p.id left join activity a on a.product_id=p.id
  where p.active and coalesce(p.sku,'') not like 'WSP-SNACK-%'
), ranked as (
  select *, (least(n,3)*25 + case when qty>0 and prior>=8 and recent=0 then 30 else 0 end
    + case when val>=10000 then 20 when val>=3000 then 10 when val>=1000 then 5 else 0 end)::integer as points
  from base
)
select id,ranked.product_name,qty,val,n,prior,recent,points from ranked where points>0
order by points desc,val desc,id limit greatest(1,least(coalesce(p_limit,20),50));
$$;
revoke all on function public.stock_count_risk_v1(integer) from public,anon,authenticated;
grant execute on function public.stock_count_risk_v1(integer) to authenticated;
-- Existing full-count creation and the new targeted creator share this invariant.
-- A simultaneous full and targeted count must not both succeed.
create unique index if not exists stock_counts_one_active_per_shop
  on public.stock_counts(shop_id) where status in ('OPEN','SUBMITTED');
-- Reuse the official session creation, scanning, submission, approval and audit lifecycle.
-- The subset is fixed in the same transaction; only selected snapshot rows can ever be counted.
create or replace function public.create_risk_stock_count_v1(p_product_ids uuid[])
returns uuid language plpgsql security definer set search_path='' as $$
declare v_shop uuid; v_id uuid; v_n integer;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  v_shop:=public.assert_shop_access(); perform public.assert_manager_or_admin();
  if public.current_user_role() not in ('ADMIN','MANAGER') then raise exception 'Manager or Admin required'; end if;
  if coalesce(cardinality(p_product_ids),0) not between 1 and 50 then raise exception 'Choose 1 to 50 products'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('risk-stock-count:'||v_shop::text,0));
  select count(*) into v_n from public.products p where p.shop_id=v_shop and p.active and p.quick_snack_price is null and coalesce(p.sku,'') not like 'WSP-SNACK-%' and p.id=any(p_product_ids);
  if v_n<>cardinality(p_product_ids) then raise exception 'Invalid, duplicate or unavailable products'; end if;
  v_id:=public.create_stock_count('Risk-priority count: selected products only');
  delete from public.stock_count_items where stock_count_id=v_id and shop_id=v_shop and not(product_id=any(p_product_ids));
  select count(*) into v_n from public.stock_count_items where stock_count_id=v_id and shop_id=v_shop;
  if v_n<>cardinality(p_product_ids) then raise exception 'Snapshot changed; retry'; end if;
  return v_id;
end;
$$;
revoke all on function public.create_risk_stock_count_v1(uuid[]) from public,anon,authenticated;
grant execute on function public.create_risk_stock_count_v1(uuid[]) to authenticated;
commit;
