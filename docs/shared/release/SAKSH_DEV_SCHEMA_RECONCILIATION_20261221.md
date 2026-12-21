# SAKSH DEV schema reconciliation — 2026-12-21

DEV project: juhcypzoacauzmtzqnwd. Production was not modified. No production business rows, users or secrets were copied.

Applied three DEV-only migration bundles using existing repo SQL from d84e5c688729a9fcef70103440357cd09a1272e2:
- dev_schema_reconcile_payroll_and_staff_20261221: payroll v1, payroll search-path fix, staff performance v1.
- dev_schema_reconcile_predictive_purchase_20261221: purchase planning v1/v2, need vs stock, stockout and payday calendar updates, purchase owner email settings. Forecast cron and initial snapshot were excluded. Email defaults off. Added nullable quick_snack_price compatibility with a DEV constraint preventing legacy untracked snack rows; no checkout RPC replacements or legacy defaults. Existing tracked products remain the intended quick-add mechanism.
- dev_schema_reconcile_telegram_disabled_delivery_20261221: Telegram owner alerts v1, recipients v2, Telegram-specific prefix of approval code migration. No automatic shift trigger, cron schedules, runtime row, recipient or bot token. AI pending-action schema/approval code executor not installed.

Verified the ten targeted RPCs exist; RLS enabled on all ten new tables; no new forecast/Telegram cron jobs; no Telegram runtime or recipients. Read-only SQL smoke under the existing DEV test-admin claim context returned empty staff/payroll rows, a forecast items array, Telegram ready=false. This is not authenticated browser E2E. No full production migration push was attempted.

Remaining deployment gates: separate DEV Telegram bot and worker setup; configured and tested Cloudflare/FreeLLMAPI credentials; real Groq smoke test; authenticated hardware and transaction tests. Browser voice is a limited preview, not a full-duplex streaming or always-on native agent. Finance drafts are reviewed in existing expense/payroll components, not autonomous payment instructions. No new paid infrastructure.

Additional DEV migration `dev_schema_reconcile_local_counter_events_20261221` installs only the local CCTV event metadata table and RPCs. RLS verified; event list returned an array. No product-photo storage or shared photo library enabled; no cloud video or label inference provisioned. Camera relay and physical CCTV still require on-site testing.

DEV product vision migration `dev_schema_reconcile_local_product_vision_20261221` creates private sample storage and RLS tables using the existing photo schema, with cross-shop sharing opt-in instead of default-on. No samples copied, no cloud label inference or image-file uploads from the DEV frontend; cloud quota service RPC revoked. Local product embeddings still require a trained catalogue and on-site camera relay. Voice conversation is opt-in, bounded and turn-based; all commands require review, not full-duplex audio.
