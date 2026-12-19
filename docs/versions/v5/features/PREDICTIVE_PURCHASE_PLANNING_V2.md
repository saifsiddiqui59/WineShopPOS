# Predictive Purchase Planning V2

Migration: `supabase/migrations/20261219090000_predictive_purchase_planning_v2.sql` (additive; run once in the SQL editor).

## Engine changes
- **Returns:** approved customer returns (`sale_return_requests.status='APPROVED'`, dated by `reviewed_at`) are subtracted from demand. Pending/rejected returns are ignored.
- **Fast sellers:** "Avoid buying" for overstock now uses `stock / max(blended rate, last-7-day rate) > 60`, so a product that just took off is not marked as overstock. `recent_daily` is returned per item.
- **Dry day rush per dry day:** a dry day's `demand_level` now sets the rush on the day before: `LOWER` none (×1), `NORMAL` shop setting, `MODERATE` setting ×1.25, `HIGH` setting ×1.6 (capped at ×4).
- **Festival suggestion:** for each unanswered festival question, the last past event with the same key is compared with the 4 weeks before it (excluding dry days, at least 14 baseline days). Ratio <0.9 LOWER, <1.15 NORMAL, <1.45 MODERATE, otherwise HIGH. Shown as `suggested_level`; the owner still decides.
- **Learned dry-day eve:** average day-before ratio over past dry days in the last 365 days, shown as a suggestion (`settings.learned_dry_eve_multiplier`).
- **Calendar history:** past 2026 India dates (Independence Day, Ganesh Chaturthi 14 Sep, Gandhi Jayanti, Dussehra 20 Oct, Diwali 8 Nov) are stored as history so the above can learn. Past events never ask questions or change the forecast ahead.
- **Forecast accuracy:** `purchase_forecast_snapshots` stores tomorrow's forecast per product every night at 23:50 IST (pg_cron job `wsp-purchase-forecast-snapshot`, `20 18 * * *`). `purchase_forecast_accuracy_v2(p_days)` returns accuracy (1 − WAPE), bias, by-day totals and the biggest misses.
- `predictive_purchase_plan_v1` keeps its signature and grants; it is now a wrapper around the internal `purchase_plan_core_v2(shop, horizon)`.

## Owner ease of use
- "+ Dry day" button on the planner header and "Add dry day" on the Owner Center card (date, name, rush).
- Edit any calendar event (date, type, demand, rush) instead of delete-and-re-add.
- Next-dry-day banner listing products that run out before the shop reopens.
- Supplier WhatsApp/email/print messages and the draft PO carry a "deliver by" date (earliest needed arrival).
- Any product can be ticked into an order; slow-moving lines are flagged.
- Order-now / order-this-week / near festival questions appear in the owner's alert bell.

## Not included
- Automatic sending of WhatsApp/email by the server. That needs a paid provider and is left for the owner to choose.

## Stock today vs next 14 days (migration `20261219110000_purchase_plan_need_vs_stock.sql`)
- Per item: `forecast_14d` (expected sales over the next 14 days, dry days and festivals applied), `short_14d` (need minus stock, inbound within 14 days and draft/approval POs), `stock_value`.
- Summary: `stock_units`, `stock_value`, `need_14d_units`, `short_14d_units`, `short_14d_products`, `short_14d_cost`.
- Planner shows a "Stock today vs next 14 days" panel with an "Order everything short" button that ticks every short product sized to cover 14 days; the table has "Need 14 days" and "Short by" columns; a "Short in 14 days" filter; when nothing is urgent the table opens on all products.

## Maturity pass (migration `20261219130000_purchase_plan_stockout_correction.sql`)
- **Out-of-stock correction:** a day with no sales while the product was out of stock is excluded from its demand rate. End-of-day stock comes from the nightly snapshot when present, otherwise it is rebuilt backwards from today's stock, later net sales and later received lots (`inventory_receipt_lots`). A window that is mostly out of stock (fewer than 3 of 7 / 7 of 30 in-stock days) falls back to the longer window. Item field `out_of_stock_days_30`; reason text explains it. Manual adjustments without lots are not visible to the rebuild; the snapshot corrects this going forward.
- **Speed:** per-product totals use joins instead of per-row lookups. A 1,000-product shop with 90 days of sales went from 81 s to under 1 s in a local test. The alert bell recalculates the plan at most every 30 minutes.
- Ticks and edited cases are kept in the browser for the same plan date.
- Phone layout: the plan table becomes product cards under 720 px; tiles, filters and the Owner Center card fit the screen.

## Payday week and more calendar dates (migration 20261219150000)

- Payday week (1st–5th of the month) is learned from each shop's own net sales over the last 90 days,
  dry days left out (`purchase_payday_uplift_v2`, internal). It needs 8 weeks of history and 8 payday days.
  The payday multiplier is capped at 1.5 and the other days are scaled down so the monthly total stays the same.
  Status `LEARNING`, `NO_EFFECT` (under 8% uplift) or `LEARNED` is shown under Planning settings.
- Calendar adds Navratri / Garba-Dandiya (9 nights), Ganpati visarjan (Anant Chaturdashi; districts that make it a
  dry day can switch it) and the IPL season 2027 (two league halves plus playoffs and final, because one event can span
  at most 31 days). Shops already using the India calendar get these dates in the same migration.
- How the owner hears about it: the in-app alert bell (refreshes the plan at most every 30 minutes), the purchase
  planner, and the Purchasing section of the owner WhatsApp summary. Supplier orders are never sent automatically:
  the owner opens WhatsApp or the mail app with the ready message and presses send. No paid service is used.

## One engine, full calendar and the daily owner email (migrations 20261219170000–20261219210000)

Names: **Purchase Planner** is the rules-and-statistics engine (no AI, runs inside the database).
**AI Manager** is the owner chat (formerly "Ask WineShopPOS"), which runs on WineShop AI and reads the planner's numbers.

- One engine: `reorder_suggestions`, `purchase_coach_v2` (REORDER rows), `inventory_health` (stock-out risk),
  `purchase_alert_candidates_v1` / `purchase_alert_snapshot_v1` (Smart Purchase Alerts) and through them
  `owner_recommendations` all read `purchase_plan_core_v2` via the private helper `purchase_plan_items_v1`.
  Signatures and columns are unchanged. No-movement, overstock, dead-stock and margin rules stay where they were.
- Calendar: `purchase_calendar_dates` (private) holds India and Maharashtra dates; `shop_settings.purchase_calendar_region`
  (default `MH`) picks state-only rows. 2027 festival dates were generated with the open-source `holidays` package
  (`scripts/generate-demand-calendar.py`); Navratri, Ekadashis and IPL are checked by hand each year.
  Maharashtra's mandatory dry days: 26 Jan, 30 Jan, 1 May, Ashadhi Ekadashi, 15 Aug, Anant Chaturdashi, 2 Oct,
  Kartiki Ekadashi. Collector and election dry days in Chhatrapati Sambhajinagar are announced in Marathi orders
  and newspapers, often 1–3 days ahead; they cannot be read reliably by a machine, so the owner adds them with "+ Dry day".
  Untouched calendar rows were corrected in place (Holi 2027 is 23 Mar; Ganpati is 10 days; Diwali 4 days).
- Daily owner email: at 9:00 AM IST the invoice Azure Function (`purchase-daily-email` timer) asks the
  `owner-daily-email` edge function which shops are due, then sends from the app's own Gmail account to each shop's
  active ADMIN email. A shop gets at most one email a day (`purchase_owner_email_log`) and only when something needs
  the owner (order today, short in 14 days, dry day within 3 days, festival question). Owners can turn it off in
  Purchase Planner settings. The text comes from `purchase_owner_summary_v1(shop)`, which other channels can reuse.
  The Function is deployed only by pressing Run workflow on "WineShopPOS invoice Function deploy (manual)" and typing DEPLOY.
  Cost: nothing extra (Gmail SMTP, Supabase edge function and an Azure Functions timer within the free grant).

## AI Manager reads the Purchase Planner (2026-12-19)

- Migration `20261219230000_ai_manager_purchase_planner.sql` (live in PROD): `ai_get_reorder_recommendations` now reads `purchase_plan_items_v1` (same keys, plus `bucket`, `order_by`, `supplier_name`, `reason`). The new read-only `ai_get_purchase_order_draft(shop, scope, deliver_by)` groups the planner's items, ordered on or before the delivery date, by supplier.
- AI Manager (`azure-functions/ai-owner-assistant`) answers purchase-order requests ("create purchase order to give on 30th dec") straight from that draft, with no language model, so the numbers always match the Purchase Planner. Nothing is ordered or sent.
- When the model returns no text, the owner gets a short "try asking about…" answer instead of the generic error.
- Deploy: the manual workflow "WineShopPOS AI Manager Function deploy (manual)" (input DEPLOY or STATUS). It needs the Website Contributor role on `wineshoppos-ai-1a61d5885c` for WineShopPOS-GitHub-Deploy.
