-- 2026-12-18 PROD security hardening. Privilege and search_path changes only; no data or logic change.
-- Previous state (for rollback): the first three functions had EXECUTE granted to PUBLIC
-- (ACL {=X/postgres,postgres=X/postgres,service_role=X/postgres}); invoice_ocr_normalize_key had no search_path setting.
-- Rollback:
--   grant execute on function public.capture_financial_detail_event_v1() to public;
--   grant execute on function public.capture_financial_journal_event_v1() to public;
--   grant execute on function public.receive_ocr_purchase_v1(uuid,text,text,date,jsonb,text,numeric,numeric,numeric,numeric,numeric,numeric,numeric,numeric) to public;
--   alter function public.invoice_ocr_normalize_key(text) reset search_path;

-- Trigger functions: run only as triggers; callers never need EXECUTE.
revoke execute on function public.capture_financial_detail_event_v1() from public, anon, authenticated;
revoke execute on function public.capture_financial_journal_event_v1() from public, anon, authenticated;

-- OCR receive: signed-in app users and service_role only; anonymous callers lose access.
revoke execute on function public.receive_ocr_purchase_v1(uuid,text,text,date,jsonb,text,numeric,numeric,numeric,numeric,numeric,numeric,numeric,numeric) from public, anon;
grant execute on function public.receive_ocr_purchase_v1(uuid,text,text,date,jsonb,text,numeric,numeric,numeric,numeric,numeric,numeric,numeric,numeric) to authenticated;

-- Pin search_path (function only uses built-in functions).
alter function public.invoice_ocr_normalize_key(text) set search_path = pg_catalog, pg_temp;
