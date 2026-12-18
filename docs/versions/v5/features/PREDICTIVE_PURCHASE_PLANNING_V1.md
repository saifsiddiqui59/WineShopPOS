# Predictive Purchase Planning V1

Status: built 2026-12-19. Migration `20261219070000_predictive_purchase_planning_v1.sql`.
Screens: Purchases & Suppliers > **Purchase Planner** (`/purchasing/planner`, ADMIN + MANAGER) and the
**Smart Purchase Assistant** card on Owner Center. The purchase alert bell now opens the planner.

## What the owner gets

For every active, stock-tracked product (quick snacks excluded): stock, forecast sales per day, how
long it lasts, the day it runs out, the last day to order, cases to order, supplier, cost and a plain
reason. Products are bucketed Order now / within 7 days / within 14 days / later / fine / avoid buying,
with a 14- and 30-day purchase budget and the money held in slow stock. Ticked lines are grouped by
supplier into an order that can be created as a DRAFT PO (existing approval flow), sent on WhatsApp,
printed/saved as PDF, or copied.

## How it decides (all SQL, no AI, no scheduled job)

| Step | Rule |
|---|---|
| Forecast per day | 0.3 x last 7 days + 0.4 x last 30 + 0.3 x last 90, each divided by the days the shop was open (dry days and days before the first bill are not counted). Void bills ignored. |
| Weekday shape | Shop-level weekday factor (clamped 0.6-1.6), switched on after 56 open days of history. |
| Dry day | Sales 0 that day; the day before sells `dry_eve_multiplier` x normal (default 1.5); deliveries never land on a dry day and dry days inside the delivery window push the order date earlier. |
| Festival / local event | Owner answer: lower 0.8, normal 1.0, moderately higher 1.3, much higher 1.6. Unanswered = 1.0 and the owner is asked (events within 45 days). |
| Stock-out day | Day-by-day simulation over 90 days: stock + sent POs on their expected date (no date = shop lead time) minus forecast demand. |
| Order by | Latest open day >= safety days before stock-out, minus supplier delivery time. Delivery time = supplier setting, else median learned from received POs (>= 2), else shop default. |
| Quantity | Demand from arrival for cover + safety days, minus stock left at arrival, inbound in that window and draft/approval PO units; rounded up to whole cases. |
| Supplier / cost | Lowest average landed cost in the last 180 days among active suppliers; fallback product purchase price. |
| Confidence | LOW under 21 open days or < 5 units in 90 days; shown as "rough". |

## Calendar

`Add India calendar` seeds, from today: national dry days (26 Jan, 15 Aug, 2 Oct) and the common
festival dates for 2026-27 (Christmas, New Year's Eve, Eid ul-Fitr, Holi, Ram Navami, Ganesh Chaturthi,
Dussehra, Diwali) as "not answered". State and district dry days (elections, Holi in some states,
Muharram, local orders) change every year and are announced late, so the owner adds them. Re-running
never overwrites owner answers.

## Security

`shop_demand_events` has RLS on and no table grants; all access is through SECURITY DEFINER functions
that check the shop and role (managers read, only ADMIN changes settings/calendar/answers). The role
check treats a missing profile as no access. Helpers are not executable by users; anon has nothing.
Smart Purchase Alerts V1 and `purchase_coach_v2` are unchanged.

## Changes from the original brainstorm

- Reuses the live Smart Purchase Alerts V1 (stock window, PO reconciliation, snooze) instead of rebuilding it.
- Computes on open instead of a daily job: always current, zero scheduler cost. A daily snapshot is
  only needed for forecast-accuracy tracking (next).
- Dry days are modelled three ways (zero sales, eve uplift, no delivery), not just flagged.
- Festival dates move every year, so events are dated rows with a stable `event_key`, ready to compare
  with last year once a year of history exists.

## Next (not in V1)

- PP10 forecast accuracy: nightly snapshot (pg_cron, already enabled) and actual-vs-forecast by product.
- PP11 learn festival / dry-eve uplift from last year's same `event_key` and suggest the answer.
- Return-adjusted demand (subtract approved returns) and per-category cover days.
- Push the planner's "order now" lines into the alert bell (today the bell still uses V1's fixed 4+2 window).

## Tests

`tests/sql/predictivePurchaseFixture.sql` + `tests/sql/predictivePurchaseAssertions.sql` (disposable
PostgreSQL, CI step): forecast, stock-out, order date, cases, draft-PO subtraction, supplier lead time,
dry day + eve, festival answer, settings, roles, shop isolation, privileges. `tests/predictivePurchasePlan.test.mjs`
covers grouping, WhatsApp/print text (escaped) and wiring.
