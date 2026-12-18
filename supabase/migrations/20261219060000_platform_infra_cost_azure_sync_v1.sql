-- Automatic Azure cost per shop (additive). A daily GitHub job reads the real Azure bill (Cost Management,
-- actual cost per WineShopPOS resource) and sends it through the `azure-cost-ingest` Edge Function, which
-- verifies GitHub's signed identity token and then calls this function with the service role.
-- Each line becomes a SHARED infrastructure cost entry (shop_id null) for the month, split across shops
-- by real usage through the existing allocation (AI_REQUESTS, INVOICE_SCANS, SALES, or EQUAL for Dev/QA).
-- Entries stay immutable: when a month's figure changes, the old automatic entry is voided and a new one
-- is added. Manual entries are never touched (only vendor_reference 'AZURE-AUTO:%').
create or replace function public.platform_infra_cost_azure_sync_v1(p_month date, p_lines jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_month date;
  v_line jsonb;
  v_ref text;
  v_amount numeric;
  v_category text;
  v_basis text;
  v_existing public.platform_infra_cost_entries;
  v_keys text[] := '{}';
  v_inserted integer := 0; v_unchanged integer := 0; v_voided integer := 0; v_skipped integer := 0;
begin
  if p_month is null then raise exception 'Month is required'; end if;
  v_month := date_trunc('month', p_month)::date;
  if v_month > date_trunc('month', now() at time zone 'Asia/Kolkata')::date then raise exception 'Month cannot be in the future'; end if;
  if v_month < (date_trunc('month', now() at time zone 'Asia/Kolkata') - interval '3 months')::date then raise exception 'Month is too old for automatic sync'; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) > 200 then raise exception 'Lines must be an array of at most 200 items'; end if;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_ref := 'AZURE-AUTO:' || left(regexp_replace(coalesce(v_line->>'key', ''), '[^A-Za-z0-9:._-]', '', 'g'), 180);
    v_amount := round((v_line->>'amount')::numeric, 2);
    v_category := upper(coalesce(v_line->>'category', 'OTHER'));
    v_basis := upper(coalesce(v_line->>'basis', 'EQUAL'));
    if v_ref = 'AZURE-AUTO:' or v_amount is null or v_amount <= 0
       or v_category not in ('DATABASE','HOSTING','OCR','AI','STORAGE','DOMAIN_EMAIL','SUPPORT','OTHER')
       or v_basis not in ('EQUAL','SALES','AI_REQUESTS','INVOICE_SCANS') then
      v_skipped := v_skipped + 1; continue;
    end if;
    if v_ref = any(v_keys) then v_skipped := v_skipped + 1; continue; end if;
    v_keys := v_keys || v_ref;

    select * into v_existing from public.platform_infra_cost_entries
      where cost_month = v_month and shop_id is null and vendor_reference = v_ref and voided_at is null
      order by created_at desc limit 1;
    if found and v_existing.amount = v_amount and v_existing.category = v_category and v_existing.allocation_basis = v_basis then
      v_unchanged := v_unchanged + 1; continue;
    end if;
    if found then
      update public.platform_infra_cost_entries set voided_at = now(), voided_by = null, void_reason = 'Replaced by a newer Azure cost sync'
        where id = v_existing.id;
      v_voided := v_voided + 1;
    end if;
    insert into public.platform_infra_cost_entries(cost_month, shop_id, category, description, amount, allocation_basis, vendor_reference, created_by)
    values (v_month, null, v_category, left(coalesce(nullif(btrim(v_line->>'description'), ''), 'Azure'), 500), v_amount, v_basis, v_ref, null);
    v_inserted := v_inserted + 1;
  end loop;

  -- Resources that no longer appear (or dropped to zero) for this month: void their automatic entries.
  with gone as (
    update public.platform_infra_cost_entries set voided_at = now(), voided_by = null, void_reason = 'No longer in the Azure bill for this month'
    where cost_month = v_month and shop_id is null and voided_at is null and vendor_reference like 'AZURE-AUTO:%'
      and not (vendor_reference = any(v_keys))
    returning 1)
  select v_voided + count(*) into v_voided from gone;

  return jsonb_build_object('month', v_month, 'inserted', v_inserted, 'unchanged', v_unchanged, 'voided', v_voided, 'skipped', v_skipped);
end;
$$;
revoke all on function public.platform_infra_cost_azure_sync_v1(date, jsonb) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.platform_infra_cost_azure_sync_v1(date, jsonb) to service_role;
  end if;
end $$;
