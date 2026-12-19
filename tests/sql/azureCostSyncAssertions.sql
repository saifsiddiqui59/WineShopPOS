-- Run after platformInfraCostFixture.sql, the infra cost migration and 20261219060000_platform_infra_cost_azure_sync_v1.sql.
do $$
declare r jsonb; m date := date_trunc('month', now() at time zone 'Asia/Kolkata')::date; n int; v numeric; caught boolean;
  lines jsonb := '[{"key":"ai:wineshoppos-ai","category":"AI","basis":"AI_REQUESTS","amount":120.505,"description":"Azure AI app"},
                   {"key":"ocr:wsp-v3-invoice","category":"OCR","basis":"INVOICE_SCANS","amount":80,"description":"Azure invoice scanner"},
                   {"key":"bad","category":"NOPE","basis":"EQUAL","amount":5},
                   {"key":"zero","category":"HOSTING","basis":"SALES","amount":0}]';
begin
  insert into public.platform_infra_cost_entries(cost_month, shop_id, category, amount, vendor_reference) values (m, null, 'DATABASE', 999, 'manual-supabase');
  r := public.platform_infra_cost_azure_sync_v1(m, lines);
  assert (r->>'inserted')::int = 2 and (r->>'skipped')::int = 2, r::text;
  select amount into v from platform_infra_cost_entries where vendor_reference='AZURE-AUTO:ai:wineshoppos-ai' and voided_at is null;
  assert v = 120.51, 'rounded amount';
  -- same figures again: nothing changes
  r := public.platform_infra_cost_azure_sync_v1(m, lines);
  assert (r->>'unchanged')::int = 2 and (r->>'inserted')::int = 0 and (r->>'voided')::int = 0, r::text;
  -- AI cost grew, invoice scanner gone: old AI voided + new inserted, scanner voided, manual entry untouched
  r := public.platform_infra_cost_azure_sync_v1(m, '[{"key":"ai:wineshoppos-ai","category":"AI","basis":"AI_REQUESTS","amount":150,"description":"Azure AI app"}]');
  assert (r->>'inserted')::int = 1 and (r->>'voided')::int = 2, r::text;
  select count(*) into n from platform_infra_cost_entries where vendor_reference like 'AZURE-AUTO:%' and voided_at is null; assert n = 1;
  select count(*) into n from platform_infra_cost_entries where vendor_reference='manual-supabase' and voided_at is null; assert n = 1, 'manual entry voided';
  caught:=false; begin perform public.platform_infra_cost_azure_sync_v1((m + interval '1 month')::date, '[]'); exception when others then caught:=true; end; assert caught, 'future month';
  caught:=false; begin perform public.platform_infra_cost_azure_sync_v1(m, '{}'); exception when others then caught:=true; end; assert caught, 'non-array';
  assert not has_function_privilege('anon','public.platform_infra_cost_azure_sync_v1(date,jsonb)','EXECUTE');
  assert not has_function_privilege('authenticated','public.platform_infra_cost_azure_sync_v1(date,jsonb)','EXECUTE');
end $$;
select 'AZURE COST SYNC SQL TESTS PASS' as result;
