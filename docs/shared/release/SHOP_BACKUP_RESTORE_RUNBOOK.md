# Shop backup: restore runbook

Backup job: `.github/workflows/wineshoppos-shop-backup.yml` -> `scripts/ops/shop_backup.py`.
Files: private container `shop-backups` in storage account `wineshoppos` (PROD) or `wspv5qa3a5e8018` (DEV).

| Path | Content | Kept |
|---|---|---|
| `prod/nightly/DATE.dump` | Everything except rows of the two logs | 30 days |
| `prod/monthly/DATE.dump` | Everything still in the database | 8 years, not deleted by the job |
| `prod/*/DATE.json` | Row count per table, totals, cron jobs | with its dump |
| `prod/logs/TABLE/YEAR/DATE.csv.gz` | One India day of `financial_journal_events` or `audit_logs` | 8 years, not deleted by the job |
| `prod/photos/BUCKET/...` | Stored photos | while in use |

Deleted or overwritten files stay recoverable in Azure for 30 days. The container shares its account with the
website, so never delete that storage account.

## Restore the shop into a new Supabase project

1. Stop billing. Do not touch the damaged project; it may still hold newer bills.
2. Create a new project (Postgres 17) and enable `pg_cron`, `pg_net`, `pgcrypto`, `uuid-ossp`, `pg_trgm`.
3. Download the newest good dump and its JSON. `public.backup_runs` lists good runs if the old database still opens.
4. Load `public`, `supabase_migrations` and any other own schemas:
   `pg_restore --no-owner -d "$NEW_DB" --schema=public --schema=supabase_migrations shop.dump`
5. Load the data of the schemas Supabase owns:
   `pg_restore --data-only --disable-triggers -d "$NEW_DB" --schema=auth --schema=storage shop.dump`
   Skip tables the new project already filled (for example `auth.schema_migrations`, `storage.migrations`).
6. Recreate policies and triggers on `auth` and `storage`:
   `pg_restore --schema=auth --schema=storage --section=post-data -f post.sql shop.dump`, then run only the
   `CREATE POLICY` and own `CREATE TRIGGER` statements.
7. For a nightly dump, load the log files with `\copy ... from ... csv header` in date order after
   `set session_replication_role = replica`. Rows older than 2 months can stay in Azure.
8. Upload photos to their buckets, schedule the cron jobs from the JSON, deploy the Edge Functions, and set their
   secrets, the Vault secret and the login settings again. None of these are in the dump.
9. Compare every row count and total with the JSON, then point the frontend, Azure Functions and workflows to the new project.

What is proven: every run restores the dump into an empty Postgres 17 and compares all tables, key totals,
functions, policies and triggers. What is not proven: steps 2 to 9 against a new hosted Supabase project.
