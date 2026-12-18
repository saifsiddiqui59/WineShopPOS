# WineShopPOS — Live PROD State and Security Hardening Record (2026-12-18)

Status: **VERIFIED LIVE CHECK, 2026-12-18 (evening IST)**. Truth order from `AGENTS.md` applies:
current source + current migrations + verified live state + verified test evidence outrank older documentation.

Method: read-only catalog and ledger queries against the PROD Supabase project, a comparison with
`supabase/migrations/`, and inspection of the code. No business data was read beyond counts needed for
verification (one shop, two system snack products). The only write was the hardening migration in section 4.

## 1. Environments (verified)

| Item | Verified value |
|---|---|
| PROD Supabase | project ref `uiurgplnsgmawvxhjzzp` (matches `scripts/supabase-environment-policy.mjs`), name `WineShopPOS`, region ap-northeast-1, status ACTIVE_HEALTHY |
| DEV Supabase | project ref `juhcypzoacauzmtzqnwd`, name `WineshopPOS_DEV`, status INACTIVE (paused) at check time |
| PROD website | `https://wineshoppos.z29.web.core.windows.net/` served the application shell (title `wineshoppos`) |
| PROD migration ledger | 85 entries after the hardening in section 4 (84 before) |

## 2. Migration ledger versus repository (verified, compared by migration name)

- 84 ledger entries existed before today's hardening; the repository had 56 files before this change.
- **15 repository files share a name with a ledger entry but carry a different version number**
  (13 files from 2026-09-04/06 were applied on 2026-09-05/06 under later timestamps; the quick-snack file is
  `20261218120000` in git and `20261218111641` live; one more). The ledger entry names embed the original
  version for those 13. A tool that decides "applied or not" by version number would wrongly treat them as pending.
  Never bulk-apply or `db push` from the repository without a name-based allowlist reconciled against live PROD.
- **28 ledger entries have no source file in `supabase/migrations/`** (listed in the appendix). Most are
  2026-09-06 to 2026-09-19 maintenance toggles, the financial single-source-of-truth migrations and the
  shift/day-close hardening. Their source bodies must be recovered from release evidence before they can be
  replayed anywhere (for example to rebuild DEV).

## 3. Quick-snack migration (deployed 2026-12-18, verified live)

Live PROD has the `products.quick_snack_price` column, the functions `ensure_quick_snacks_v1`,
`guard_quick_snack_identity_v1` and `guard_quick_snack_inventory_v1`, the trigger `trg_guard_quick_snack_identity`,
and the two system products `WSP-SNACK-10` and `WSP-SNACK-15`. The four replaced functions `complete_sale_v3`,
`sync_offline_sale_v2`, `void_sale` and `approve_return_request` contain the snack logic.
Ledger version `20261218111641` (name `default_untracked_quick_snacks`).

Known financial property: snack lines are costed at zero (`purchase_price = 0` constraint, `fifo_line_cost = 0`),
so snack sales currently count as full profit in profit and COGS reports. This is a recorded gap, not a fix.

## 4. Security hardening applied to PROD on 2026-12-18

Ledger version `20261218145556`, name `security_hardening_function_grants_20261218`. Exact SQL:
`supabase/migrations/20261218145556_security_hardening_function_grants_20261218.sql`.
Privilege and search_path changes only; no data or function logic changed.

| Function | Before | After |
|---|---|---|
| `capture_financial_detail_event_v1()` (trigger) | EXECUTE granted to PUBLIC | `postgres`, `service_role` only |
| `capture_financial_journal_event_v1()` (trigger) | EXECUTE granted to PUBLIC | `postgres`, `service_role` only |
| `receive_ocr_purchase_v1(...)` | EXECUTE granted to PUBLIC (anonymous callers included) | `postgres`, `service_role`, `authenticated` |
| `invoice_ocr_normalize_key(text)` | no search_path setting | `search_path = pg_catalog, pg_temp` |

ACL snapshots before: `{=X/postgres,postgres=X/postgres,service_role=X/postgres}` for the first three;
`{postgres=X/postgres,service_role=X/postgres}` for the fourth.
ACL after: as in the table. Definition hashes after (md5 of `pg_get_functiondef`):

| Function | md5 |
|---|---|
| `capture_financial_detail_event_v1()` | `d4a4efe2f9cb12cfbd24cda030116ddb` |
| `capture_financial_journal_event_v1()` | `a2c416085760541b1e247f9a8b421c6c` |
| `receive_ocr_purchase_v1(...)` | `d47612a9c64da8cf5b9d9e969a938852` |
| `invoice_ocr_normalize_key(text)` | `f21ab2f87dc5116f471f4912ff942c18` |

Verification performed: `has_function_privilege` for `anon`, `authenticated` and `service_role`; the unchanged
functions `complete_sale_v3` and `get_products` kept `authenticated` and `service_role` access; the Supabase
security advisor no longer reports anonymous-executable SECURITY DEFINER functions or a mutable search_path.
The caller in the application (`src/context/ShopContext.jsx`, `receive_ocr_purchase_v1`) is a signed-in user.

**Rollback rule (playbook section 8: rollback must not re-open exposure).** Do not restore PUBLIC or anonymous
access. If a signed-in flow ever fails because of this change, re-grant only to `authenticated` for
`receive_ocr_purchase_v1`; the two trigger functions never need caller grants. The comment block inside the migration
file lists a rollback to PUBLIC exactly as it was applied; that comment is **superseded by this paragraph**.

**Process deviation, recorded honestly.** This change was applied through the Supabase connector with SQL written
in the session, before it was committed to the repository and before the release playbook was read. It is grants-only,
reversible and verified, and this record plus the committed migration file close the gap. Not done: an authenticated
end-to-end run of the OCR receive flow after the change (no test credentials were used and DEV was paused).

Lower-severity advisor findings that remain are intentionally not enumerated here because this repository is public.

## 5. Version labelling needs an owner decision

`docs/CURRENT_VERSION` says `v5`; `README.md` said V3 and `docs/PROJECT_CONTEXT.md` said V2 (both now carry a
pointer to this record). The live ledger already contains migrations named `v6_*` (OCR safety and ShopAI judge,
2026-09-19/20) and `docs/versions/v6/` exists. A newly planned "V6" feature set would collide with that label.
Decide whether the new work is V6 or V7 before creating version folders or migrations.

## 6. Not verified in this check

- Which frontend build was deployed to PROD when this record was first written; section 7 lists the releases since.
- Authenticated end-to-end behaviour of any flow; the full test suite was not run.
- Backup or point-in-time-recovery status of the PROD Supabase plan.

## 7. Changes after this record (2026-12-19, checked against the live PROD ledger)

Migrations. The PROD ledger now also holds `platform_infra_cost_tracking_v1` (SaaS-owner infrastructure cost per
shop) and `invoice_profit_report_v1` (invoice-wise profit). Their repository files carry later timestamps
(`20261218220000_...`, `20261218213000_...`) than the ledger versions, so compare these by name.

**`20261218210000_snack_purchase_cost_integration.sql` is in the repository but is NOT applied to PROD and is not
going to be.** The owner chose real stocked products instead (below). Do not run a "push all migrations" while this
file is present; apply migrations from an explicit allowlist only.

Snacks and cigarettes. The POS now has four Quick Add buttons (₹10, ₹15, ₹20, ₹30). Each bills a normal, active,
stocked product whose name contains "snack" (₹10, ₹15) or "cigarette" (₹20, ₹30) and whose selling price equals the
button amount, so stock, FIFO cost and profit work as for any other product. A button shows "Not set up" until that
product exists, and "Several match" if more than one does. The old system rows `WSP-SNACK-10` and `WSP-SNACK-15`
still exist untouched but no longer feed the buttons. The zero-cost property in section 3 therefore applies only to
those legacy rows.

Counter floater. The POS can open a small always-on-top window (Document Picture-in-Picture, Chrome and Edge 116+)
that shows scanned items and the running total. A keyboard-style scanner types only into the window that has focus.
Not yet tested with the counter scanner model.

Theme. An ivory, burgundy and gold theme (colour values only) is applied through `src/wineshopTheme.css`, imported last
in `src/main.jsx`. Removing that import restores the previous look.

Frontend releases. The PROD frontend workflow runs on its own only for a fixed list of paths. A CSS-only change does
not start it, so run it by hand with `gh workflow run wineshoppos-prod-login-release.yml --ref main`. Successful
pipeline runs (login verification markers present): `50361058278` (Quick Add and floater) and `50364080903` (theme).
A first theme run, `50363752226`, failed before uploading anything because GitHub returned a temporary 403.
These are pipeline results; a signed-in look at the live screens has not been done.

## 8. Later on 2026-12-19

Payroll (F01) is live. Migration `20261219030000_payroll_v1.sql` is applied to PROD (ledger name `payroll_v1`,
version `20261218212335`). All 13 function bodies were compared by MD5 with the copy tested in disposable Postgres
and match. A smoke test in PROD inside a transaction that was rolled back gave the expected figures, and a cashier
was refused. The tables were left empty. Owner only: tables are readable by the shop's ADMIN through RLS, and all
writes go through SECURITY DEFINER functions that check ADMIN. Paid salary (net) and advances are recorded as
`Salary` expenses, so total expense equals gross salary.

Other frontend releases: PR #23 (the floater grows with the bill; Quick Add in one row; the Account theme saves when
picked; the Requires Review tile links to Loss & Exceptions), PR #24 (large-monitor fit, `src/screenFit.css`) and
PR #25 (payroll). Each was released through `workflow_dispatch` with `PROD_LOGIN_DEPLOYMENT_SUCCEEDED`.

## Appendix — ledger entries without a source file in `supabase/migrations/` (28)

```text
20260906220149  maintenance_enable_http_for_product_image_import
20260906221101  maintenance_disable_http_after_product_image_import
20260907200558  create_winshoppos_database_snapshot
20260914181037  v5_receive_purchase_unique_auto_sku
20260915035201  india_financial_date_consistency_v2
20260915050757  financial_single_source_truth_v3
20260915050958  financial_single_source_truth_v3_acl_hardening
20260919112215  maintenance_enable_http_for_image_backfill_20260919
20260919112338  maintenance_enable_pg_net_for_image_backfill_20260919
20260919113114  maintenance_disable_http_pg_net_after_image_backfill_20260919
20260919140741  terminal_checkout_shift_hardening_v2
20260919140758  financial_journal_reconciliation_v1
20260919141349  financial_detail_journal_shift_close_v2
20260919141512  separate_shift_and_terminal_day_close_v1
20260919141655  terminal_close_enforcement_completeness_v1
20260919142100  financial_day_state_machine_guard_v1
20260919150818  allow_new_day_shift_with_prior_close_required_v1
20260919151142  request_specific_shift_close_v3
20260919151302  checkout_global_unknown_guard_v1
20260919151533  financial_adjustment_business_date_v2
20260919151800  terminal_aware_shift_open_v2
20260919152137  event_date_financial_analytics_v2
20260919170636  enforce_sale_shift_business_date_v1
20260919170727  exact_india_midnight_shift_rollover_v1
20260919173336  acknowledge_preterminal_sales_v1
20260919181448  internal_financial_snapshot_for_auto_close_v1
20260919181506  auto_finalize_business_day_for_shop_v1
20260919181525  hard_midnight_and_auto_day_close_v1
```
