# WineShopPOS Documentation Register — V5 PROD

Status: **V5 DEPLOYED TO PROD — CURRENT APPLICATION RUNTIME `a412edfe1d1ea9224fc5c065d8a3e8fbd9740210`**

Production frontend: `https://wineshoppos.z29.web.core.windows.net/`
Production Supabase: `uiurgplnsgmawvxhjzzp`

| Surface | Status |
|---|---|
| `AGENTS.md` | MANDATORY NEW-CHAT / AGENT ENTRY POINT |
| `docs/CURRENT_VERSION` | CURRENT REPOSITORY GENERATION (`v5`) |
| `docs/DOCUMENTATION_REGISTER.md` | CURRENT DOCUMENTATION AUTHORITY |
| `docs/versions/v5/reference/PROD_TREE_STRUCTURE_2026-09-15.md` | EXACT CURRENT PROD/MAIN REPOSITORY TREE SNAPSHOT |
| `docs/versions/v5/README.md` | CURRENT V5 INDEX |
| `docs/versions/v5/V5_CURRENT_STATE_AND_CONTINUATION.md` | CURRENT V5 PROD CONTINUATION AUTHORITY |
| `docs/versions/v5/PROD_READINESS.md` | CURRENT PROD DEPLOYMENT / VERIFICATION CHECKPOINT |
| `docs/versions/v5/architecture/README.md` | V5 ARCHITECTURE |
| `docs/versions/v5/reference/FEATURE_TRACEABILITY_CORE.md` | CURATED V5 FEATURE TRACEABILITY |
| `docs/versions/v5/reference/data/TABLE_CATALOG.md` | V5 DATA-OBJECT CATALOG |
| `docs/versions/v5/reference/generated/` | GENERATED SOURCE/MIGRATION TRACEABILITY |
| `docs/versions/v5/security/README.md` | V5 SECURITY CONTROLS |
| `docs/versions/v5/testing/README.md` | V5 TEST / UAT / QUALIFICATION RECORDS |
| `docs/versions/v5/features/` | V5 FEATURE-SPECIFIC DOCUMENTATION |
| `docs/versions/v5/releases/` | V5 RELEASE / PROMOTION HISTORY |
| `docs/shared/release/FINANCIAL_SSOT_LIVE_MIGRATION_MANIFEST_20260915.md` | LIVE FINANCIAL MIGRATION STATE + PENDING_DNS SOURCE-BODY BACKFILL |
| `docs/shared/release/RELEASE_EXECUTOR_FAILURE_REGISTER.md` | CROSS-VERSION EXECUTOR FAILURE KNOWLEDGE |
| `docs/shared/release/END_TO_END_RELEASE_TESTING_AND_PROMOTION_PLAYBOOK.md` | CROSS-VERSION PROD RELEASE STANDARD |
| `docs/shared/release/LIVE_PROD_STATE_AND_SECURITY_HARDENING_20261218.md` | VERIFIED LIVE PROD STATE 2026-12-18 + LEDGER/REPO DRIFT + SECURITY HARDENING RECORD |
| `docs/versions/v4/` | PREVIOUS GENERATION / HISTORICAL BASELINE |

## Active DEV workstreams (not PROD release authority)

- `docs/shared/design/SAKSH_DYNAMIC_WORKSPACES.md` — Luna conversational billing objective, architecture, current progress, verified CI/hosted evidence, parked scope and prioritized continuation plan (2026-12-26).
- `docs/shared/governance/DEV_AGENT_TOOLCHAIN.md` — reusable GitHub-run development tooling and qualification contract.

## Required read order

1. `AGENTS.md`
2. `docs/CURRENT_VERSION`
3. `docs/DOCUMENTATION_REGISTER.md`
4. `docs/versions/v5/reference/PROD_TREE_STRUCTURE_2026-09-15.md`
5. `docs/versions/v5/V5_CURRENT_STATE_AND_CONTINUATION.md`
6. `docs/versions/v5/PROD_READINESS.md`
7. `docs/shared/release/RELEASE_EXECUTOR_FAILURE_REGISTER.md`
8. `docs/shared/release/END_TO_END_RELEASE_TESTING_AND_PROMOTION_PLAYBOOK.md`
9. current Git source/migrations
10. verified live environment state for the affected system

## Current production authority

The deployed WineShopPOS application runtime is commit:

`a412edfe1d1ea9224fc5c065d8a3e8fbd9740210` (billing safety, PR #135, released 2026-12-26, [release run](https://github.com/saifsiddiqui59/WineShopPOS/actions/runs/51902435750))

Financial SSoT all-10 release status:
- backend financial consistency: **PASS**
- source/build: **PASS**
- Git promotion: **PASS**
- Azure deployment: **PASS**
- public artifact/financial marker verification: **PASS**
- business transaction replay during release: **NONE**
- authenticated financial cross-page visual UAT: **PENDING**
- exact Git body backfill for 3 already-live financial migrations: **PENDING_DNS / NON-RUNTIME**

A later documentation-only commit may make `main` newer than the deployed
application SHA. That does **not** mean a newer frontend was deployed.

### 2026-09-21 current OCR / purchase-review checkpoint

Current production hotfix line:
- V13 evidence-localized adaptive OCR: `9b8172745cd0f2c93932c3b0eeea673390fe31c0`
- V13R1 finance/product-cost separation: `483ad7fedfa99ed6e033c9967a60f91319e37919`

Verified current behavior:
- old Invoice OCR review UI is preserved;
- Financial Reconciliation is invoice-arithmetic-only;
- Product Cost Review is independent and cannot change Financial Reconciliation;
- invoice 19185 financial result remains `₹83,944 -> ₹70,185`, printed `₹70,185`, difference `₹0`, MATCH;
- adaptive OCR is advisory/fail-closed and never posts inventory directly.

Open items:
- invoice 19185 physical invoice date remains unresolved by OCR; do not Receive Stock until human-confirmed;
- Azure OCR poll HTTP 429 resilience is still pending; current polling can fail an analysis attempt on throttling;
- complete authenticated product/pack/quantity UAT for 19185 and representative invoices;
- authenticated cross-page financial visual UAT remains pending;
- three financial migration source-body backfills remain `PENDING_DNS / NON-RUNTIME`.

Truth:

`CURRENT SOURCE + CURRENT MIGRATIONS + VERIFIED LIVE STATE + VERIFIED TEST EVIDENCE > STALE DOCS > MEMORY`


<!-- SINGLE_E2E_QA_DOC_REGISTER_20260915 -->
### Combined QA business-E2E authority

- `docs/versions/v5/testing/harness/SINGLE_E2E_QA_RUNNER_RULES_20260915.md` — clean-baseline, stale-shift and resume rules for combined invoice + stress + return + shift certification.
