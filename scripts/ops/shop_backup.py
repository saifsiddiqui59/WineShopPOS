#!/usr/bin/env python3
"""Nightly shop backup: Supabase -> private Azure container, then a real restore test.

Records are copied every night (kept 30 days), a full copy once a month, and each day's rows of the
two append-only logs once. Every file is downloaded again and checked before it counts.
The repository is public: never print rows, totals or restore errors for PROD.
Restore steps: docs/shared/release/SHOP_BACKUP_RESTORE_RUNBOOK.md
"""
import csv, gzip, io, json, os, shutil, subprocess, sys, tempfile, urllib.error, urllib.parse, urllib.request
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

IST = timezone(timedelta(hours=5, minutes=30))
ENV = os.environ["BACKUP_ENV"]
REF = {"PROD": "uiurgplnsgmawvxhjzzp", "DEV": "juhcypzoacauzmtzqnwd"}[ENV]
TOKEN = os.environ["SUPABASE_ACCESS_TOKEN"]
PG_BIN = "/usr/lib/postgresql/17/bin"
CONTAINER = "shop-backups"
KEEP_DAYS, KEEP_MIN = 30, 7
LOGS = {"financial_journal_events": "recorded_at", "audit_logs": "created_at"}
# Supabase owns these schemas and creates them again in a new project.
SKIP_SCHEMAS = ["extensions", "graphql", "graphql_public", "vault", "pgbouncer", "net", "cron", "realtime"]


def api(path, body=None):
    req = urllib.request.Request(f"https://api.supabase.com/v1/projects/{REF}/{path}",
        data=None if body is None else json.dumps(body).encode(), method="GET" if body is None else "POST",
        headers={"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json", "User-Agent": "wsp-backup"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read() or b"null")


def sql(query):
    return api("database/query", {"query": query})


def lit(v):
    return "null" if v is None else "'" + str(v).replace("'", "''") + "'"


def day_bounds(day):
    start = datetime(day.year, day.month, day.day, tzinfo=IST)
    return start, start + timedelta(days=1)


def months_back(day, n):
    """Same rule as Postgres `day - interval 'n months'`."""
    y, m = divmod(day.year * 12 + day.month - 1 - n, 12)
    last = (date(y + (m == 11), (m + 1) % 12 + 1, 1) - timedelta(days=1)).day
    return date(y, m + 1, min(day.day, last))


def nightly_to_delete(names, today):
    """Nightly files older than KEEP_DAYS, always leaving the newest KEEP_MIN."""
    names = sorted(names)
    cut = f"{today - timedelta(days=KEEP_DAYS)}"
    return [n for n in names[:-KEEP_MIN] if n.rsplit("/", 1)[1][:10] < cut]


def log_figures(gz, table):
    csv.field_size_limit(2**31 - 1)
    rows = csv.DictReader(io.TextIOWrapper(gzip.GzipFile(fileobj=io.BytesIO(gz)), "utf-8", newline=""))
    count, amount = 0, Decimal(0)
    for row in rows:
        count += 1
        if table == "financial_journal_events" and row["amount"]:
            amount += Decimal(row["amount"])
    return count, amount


class Store:
    def __init__(self):
        from azure.storage.blob import BlobServiceClient
        svc = BlobServiceClient(f"https://{os.environ['AZURE_ACCOUNT']}.blob.core.windows.net",
                                credential=os.environ["AZURE_STORAGE_KEY"])
        # Deleted or overwritten files stay recoverable for 30 days.
        svc.set_service_properties(delete_retention_policy=_retention())
        self.c = svc.get_container_client(CONTAINER)
        if not self.c.exists():
            self.c.create_container()
        if self.c.get_container_access_policy()["public_access"] is not None:
            sys.exit("Backup container is public; refusing to write")

    def put(self, name, data):
        """Uploads, reads the file back and returns what Azure really holds."""
        name = f"{ENV.lower()}/{name}"
        self.c.upload_blob(name, data, overwrite=True)
        back = self.c.download_blob(name).readall()
        if back != data:
            raise RuntimeError("Azure copy differs from the file sent")
        return back

    def assert_private(self, name):
        try:
            urllib.request.urlopen(f"{self.c.url}/{ENV.lower()}/{name}", timeout=30).close()
        except urllib.error.HTTPError:
            return
        raise RuntimeError("Backup file can be opened without a login")

    def list(self, prefix):
        return list(self.c.list_blobs(name_starts_with=f"{ENV.lower()}/{prefix}"))


def _retention():
    from azure.storage.blob import RetentionPolicy
    return RetentionPolicy(enabled=True, days=30)


def connect():
    """Temporary login. Supabase's read-only role cannot read staff logins (auth), so main() makes the session read-only."""
    import psycopg
    role = api("cli/login-role", {"read_only": False})
    print(f"::add-mask::{role['password']}")
    host = next(p["db_host"] for p in api("config/database/pooler") if p["database_type"] == "PRIMARY")
    params = dict(host=host, port=5432, user=f"{role['role']}.{REF}", password=role["password"],
                  dbname="postgres", sslmode="require")
    return psycopg.connect(**params), params


def table_counts(cur):
    cur.execute("""select format('%%I.%%I', n.nspname, c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind = 'r' and n.nspname <> all(%s) and n.nspname !~ '^pg_' and n.nspname <> 'information_schema' order by 1""",
                (SKIP_SCHEMAS,))
    out = {}
    for (t,) in cur.fetchall():
        cur.execute(f"select count(*) from {t}")
        out[t] = cur.fetchone()[0]
    return out


FIGURES = """select json_build_object(
  'sales', (select json_build_array(count(*), sum(grand_total), sum(discount)) from public.sales),
  'payments', (select json_build_array(count(*), sum(amount)) from public.payments),
  'items', (select json_build_array(count(*), sum(quantity)) from public.sale_items),
  'stock', (select json_build_array(count(*), sum(quantity)) from public.inventory),
  'moves', (select count(*) from public.stock_movements),
  'users', (select count(*) from auth.users),
  'functions', (select count(*) from pg_proc p where pronamespace = 'public'::regnamespace and prokind = 'f'
     and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')),
  'policies', (select count(*) from pg_policies where schemaname in ('public','storage')),
  'triggers', (select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid
     where not tgisinternal and c.relnamespace in ('public'::regnamespace,'auth'::regnamespace)))::text"""


def export_log_day(cur, store, table, day):
    a, b = day_bounds(day)
    col = LOGS[table]
    buf = io.BytesIO()
    with gzip.GzipFile(fileobj=buf, mode="wb", mtime=0) as gz:
        with cur.copy(f"copy (select * from public.{table} where {col} >= {lit(a)} and {col} < {lit(b)} "
                      f"order by {col}, ctid) to stdout with (format csv, header)") as cp:
            for chunk in cp:
                gz.write(bytes(chunk))
    back = store.put(f"logs/{table}/{day:%Y}/{day}.csv.gz", buf.getvalue())
    return (*log_figures(back, table), back)


def save_logs(cur, store, today):
    """Saves each finished day once, then clears days older than 2 months."""
    days = [date.fromisoformat(r["d"]) for r in sql(f"""select distinct d::text from (
        select (recorded_at at time zone 'Asia/Kolkata')::date d from public.financial_journal_events
        union select (created_at at time zone 'Asia/Kolkata')::date from public.audit_logs) x
        where d < {lit(today)} and not exists (select 1 from public.log_archive_days a where a.day = x.d
          and (a.cleared_at is not null or a.day >= {lit(months_back(today, 2))})) order by 1""")]
    saved = cleared = 0
    latest = {}
    for day in days:
        jc, ja, jf = export_log_day(cur, store, "financial_journal_events", day)
        ac, _, af = export_log_day(cur, store, "audit_logs", day)
        latest = {"financial_journal_events": (jc, jf), "audit_logs": (ac, af)}
        sql(f"""insert into public.log_archive_days(day, journal_count, journal_amount, audit_count)
            values ({lit(day)}, {jc}, {ja}, {ac}) on conflict (day) do update set journal_count = excluded.journal_count,
            journal_amount = excluded.journal_amount, audit_count = excluded.audit_count, saved_at = now()""")
        saved += 1
        if day < months_back(today, 2) and os.environ.get("CLEAR_LOGS") == "true":
            r = sql(f"select public.archive_clear_day_v1({lit(day)}, {jc}, {ja}, {ac}) r")[0]["r"]
            cleared += r == "CLEARED"
            if r != "CLEARED":
                print(f"{day}: kept in the database ({r})")
    return saved, cleared, latest


def copy_photos(cur, store):
    cur.execute("""select o.bucket_id, o.name, o.updated_at, (o.metadata->>'size')::bigint, b.public
                   from storage.objects o join storage.buckets b on b.id = o.bucket_id""")
    have = {b.name: b for b in store.list("photos/")}
    copied, key = 0, None
    for bucket, name, updated, size, public in cur.fetchall():
        old = have.get(f"{ENV.lower()}/photos/{bucket}/{name}")
        if old and old.size == size and old.last_modified >= updated:
            continue
        url = f"https://{REF}.supabase.co/storage/v1/object/{'public/' if public else ''}{bucket}/{urllib.parse.quote(name)}"
        req = urllib.request.Request(url, headers={"User-Agent": "wsp-backup"})
        if not public:
            if key is None:
                key = next(k["api_key"] for k in api("api-keys?reveal=true") if k["name"] == "service_role")
                print(f"::add-mask::{key}")
            req.add_header("Authorization", f"Bearer {key}")
            req.add_header("apikey", key)
        with urllib.request.urlopen(req, timeout=60) as r:
            store.put(f"photos/{bucket}/{name}", r.read())
        copied += 1
    return copied


def run(cmd, **kw):
    return subprocess.run(cmd, check=True, **kw)


def restore_test(dump, counts, figures, roles, logs_in_dump, latest):
    """Loads the file into a throwaway Postgres and compares every table with the live shop."""
    import psycopg, psycopg.sql
    tmp = tempfile.mkdtemp()
    run([f"{PG_BIN}/initdb", "-D", f"{tmp}/db", "-U", "supabase_admin", "-A", "trust", "-E", "UTF8"], stdout=subprocess.DEVNULL)
    run([f"{PG_BIN}/pg_ctl", "-D", f"{tmp}/db", "-w", "-l", f"{tmp}/log", "-o", f"-k {tmp} -h '' -p 54399", "start"], stdout=subprocess.DEVNULL)
    try:
        admin = dict(host=tmp, port=54399, user="supabase_admin")
        with psycopg.connect(**admin, dbname="postgres", autocommit=True) as c:
            for role in roles:
                c.execute(psycopg.sql.SQL("create role {}").format(psycopg.sql.Identifier(role)))
            c.execute("create database restore_test template template0")
        with psycopg.connect(**admin, dbname="restore_test", autocommit=True) as c:
            c.execute("create schema extensions")
            for e, schema in (("pgcrypto", "extensions"), ("uuid-ossp", "extensions"), ("pg_trgm", "public")):
                c.execute(f'create extension "{e}" schema {schema}')
            c.execute("alter database restore_test set search_path = \"$user\", public, extensions")
        r = subprocess.run([f"{PG_BIN}/pg_restore", "-h", tmp, "-p", "54399", "-U", "supabase_admin", "-d", "restore_test"],
                           input=dump, capture_output=True)
        errors = [l for l in r.stderr.decode().splitlines() if "error:" in l]
        print(f"Restore finished, {len(errors)} notices")
        if ENV == "DEV":
            print("\n".join(l[:300] for l in errors if "cron" not in l))
        with psycopg.connect(**admin, dbname="restore_test") as c, c.cursor() as cur:
            got = table_counts(cur)
            want = {t: 0 if (not logs_in_dump and t.split(".")[1] in LOGS) else n for t, n in counts.items()}
            bad = sorted(t for t in want if got.get(t) != want[t])
            if bad:
                raise RuntimeError(f"Restored copy differs in {len(bad)} tables: {', '.join(bad[:10])}")
            cur.execute(FIGURES)
            back = json.loads(cur.fetchone()[0])
            bad = [k for k in figures if back[k] != figures[k]]
            if bad:
                raise RuntimeError(f"Restored copy differs from the live shop in: {', '.join(bad)}")
            if not logs_in_dump:
                cur.execute("set session_replication_role = replica")
                for table, (n, gz) in latest.items():
                    with cur.copy(f"copy public.{table} from stdin with (format csv, header)") as cp:
                        cp.write(gzip.decompress(gz))
                    cur.execute(f"select count(*) from public.{table}")
                    if cur.fetchone()[0] != n:
                        raise RuntimeError(f"Saved log file for {table} did not load")
        return len(want)
    finally:
        subprocess.run([f"{PG_BIN}/pg_ctl", "-D", f"{tmp}/db", "-m", "immediate", "stop"], stdout=subprocess.DEVNULL)
        shutil.rmtree(tmp, ignore_errors=True)


def main():
    started = datetime.now(timezone.utc)
    today = datetime.now(IST).date()
    kind, name, size, detail = "NIGHTLY", None, None, {}
    try:
        store = Store()
        conn, params = connect()
        conn.read_only = True
        import psycopg
        conn.isolation_level = psycopg.IsolationLevel.REPEATABLE_READ
        with conn, conn.cursor() as cur:
            cur.execute("set role postgres")
            cur.execute("set statement_timeout = '15min'")
            cur.execute("select pg_export_snapshot()")
            snapshot = cur.fetchone()[0]
            if not sql(f"""select 1 from public.backup_runs where environment = {lit(ENV)} and kind = 'MONTHLY' and status = 'OK'
                           and to_char(started_at at time zone 'Asia/Kolkata', 'YYYY-MM') = {lit(f"{today:%Y-%m}")} limit 1"""):
                kind = "MONTHLY"
            counts = table_counts(cur)
            cur.execute(FIGURES)
            figures = json.loads(cur.fetchone()[0])
            cur.execute("select coalesce(json_agg(json_build_object('name', jobname, 'schedule', schedule, 'command', command)), '[]')::text from cron.job")
            cron = json.loads(cur.fetchone()[0])
            cur.execute("select rolname from pg_roles where rolname !~ '^pg_' and rolname <> 'supabase_admin'")
            roles = [r[0] for r in cur.fetchall()]

            with tempfile.TemporaryDirectory() as tmp:
                args = [f"{PG_BIN}/pg_dump", "-h", params["host"], "-p", "5432", "-U", params["user"], "-d", "postgres",
                        "--role=postgres", "-Fc", "-Z", "9", f"--snapshot={snapshot}", "-f", f"{tmp}/shop.dump"]
                args += [f"--exclude-schema={s}" for s in SKIP_SCHEMAS]
                if kind == "NIGHTLY":
                    args += [f"--exclude-table-data=public.{t}" for t in LOGS]
                r = subprocess.run(args, env={**os.environ, "PGPASSWORD": params["password"], "PGSSLMODE": "require"}, capture_output=True)
                if r.returncode:
                    if ENV == "DEV":
                        print(r.stderr.decode()[:2000])
                    raise RuntimeError("pg_dump failed")
                with open(f"{tmp}/shop.dump", "rb") as f:
                    dump = f.read()
            name = f"{kind.lower()}/{today}.dump"
            size = len(dump)
            dump = store.put(name, dump)
            store.assert_private(name)
            store.put(name.replace(".dump", ".json"), json.dumps({"taken_at": started.isoformat(), "tables": counts,
                      "figures": figures, "cron": cron}, indent=1).encode())
            saved, cleared, latest = save_logs(cur, store, today)
            photos = copy_photos(cur, store)
        tables = restore_test(dump, counts, figures, roles, kind == "MONTHLY", latest)
        old = nightly_to_delete([b.name for b in store.list("nightly/") if b.name.endswith(".dump")], today)
        for n in old:
            store.c.delete_blob(n)
            store.c.delete_blob(n.replace(".dump", ".json"))
        detail = {"restored_tables": tables, "log_days_saved": saved, "log_days_cleared": cleared,
                  "photos_copied": photos, "old_files_removed": len(old)}
        status = "OK"
    except Exception as e:
        # Database errors can quote shop data, so PROD logs show only the type and our own messages.
        msg = str(e) if ENV == "DEV" or type(e) is RuntimeError else type(e).__name__
        print(f"::error::Backup failed: {msg[:500]}")
        detail, status = {"error": msg[:500]}, "FAILED"
    sql(f"""insert into public.backup_runs(environment, kind, status, started_at, file_name, file_bytes, detail)
        values ({lit(ENV)}, {lit(kind)}, {lit(status)}, {lit(started.isoformat())}, {lit(name)}, {size or 'null'}, {lit(json.dumps(detail))}::jsonb)""")
    print(f"{ENV} {kind} backup: {status} {json.dumps(detail) if status == 'OK' else ''}")
    return status != "OK"


if __name__ == "__main__":
    sys.exit(main())
