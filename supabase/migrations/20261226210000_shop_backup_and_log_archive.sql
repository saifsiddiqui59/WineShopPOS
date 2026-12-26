-- Nightly shop backup records, 2-month log clearing and the missed-backup alert.
-- The backup itself runs in .github/workflows/wineshoppos-shop-backup.yml (scripts/ops/shop_backup.py).

create table if not exists public.backup_runs (
  id bigint generated always as identity primary key,
  environment text not null check (environment in ('PROD','DEV')),
  kind text not null check (kind in ('NIGHTLY','MONTHLY')),
  status text not null check (status in ('OK','FAILED')),
  started_at timestamptz not null,
  finished_at timestamptz not null default now(),
  file_name text,
  file_bytes bigint,
  detail jsonb not null default '{}'::jsonb
);

-- One row per India calendar day whose log rows are saved in Azure.
create table if not exists public.log_archive_days (
  day date primary key,
  journal_count integer not null,
  journal_amount numeric not null,
  audit_count integer not null,
  saved_at timestamptz not null default now(),
  cleared_at timestamptz
);

-- No policies on purpose: totals cover every shop, so only the functions below read these.
alter table public.backup_runs enable row level security;
alter table public.log_archive_days enable row level security;
revoke all on public.backup_runs, public.log_archive_days from public, anon, authenticated;

-- The journal stays append-only. The only way past is archive_clear_day_v1, which runs as postgres.
create or replace function public.prevent_financial_journal_mutation_v1()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  if tg_op = 'DELETE' and current_user = 'postgres'
     and current_setting('wsp.archive_clear', true) = 'on' then
    return old;
  end if;
  raise exception 'FINANCIAL_JOURNAL_APPEND_ONLY';
end;
$function$;

-- Clears one saved day. p_* are the figures read back from the Azure files.
create or replace function public.archive_clear_day_v1(
  p_day date, p_journal_count integer, p_journal_amount numeric, p_audit_count integer
) returns text
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_from timestamptz := p_day::timestamp at time zone 'Asia/Kolkata';
  v_to timestamptz := (p_day + 1)::timestamp at time zone 'Asia/Kolkata';
  v_jc integer; v_ja numeric; v_ac integer; v_shop uuid;
begin
  if p_day is null or p_day >= ((now() at time zone 'Asia/Kolkata')::date - interval '2 months')::date then
    raise exception 'LOGS_NEWER_THAN_2_MONTHS';
  end if;

  select count(*), coalesce(sum(amount), 0) into v_jc, v_ja
  from financial_journal_events where recorded_at >= v_from and recorded_at < v_to;
  select count(*) into v_ac from audit_logs where created_at >= v_from and created_at < v_to;
  if v_jc is distinct from p_journal_count or v_ja is distinct from p_journal_amount
     or v_ac is distinct from p_audit_count then
    raise exception 'ARCHIVE_DOES_NOT_MATCH_DATABASE';
  end if;

  if exists (
    select 1 from financial_journal_events j
    left join financial_day_state s on s.shop_id = j.shop_id and s.business_date = j.business_date
    where j.recorded_at >= v_from and j.recorded_at < v_to and s.status is distinct from 'FINAL'
  ) then
    return 'DAY_NOT_FINAL';
  end if;

  for v_shop in
    select shop_id from financial_journal_events where recorded_at >= v_from and recorded_at < v_to
    union
    select shop_id from audit_logs where created_at >= v_from and created_at < v_to and shop_id is not null
  loop
    perform write_audit(v_shop, 'LOGS_ARCHIVED', 'log_archive', p_day::text);
  end loop;

  perform set_config('wsp.archive_clear', 'on', true);
  delete from financial_journal_events where recorded_at >= v_from and recorded_at < v_to;
  perform set_config('wsp.archive_clear', 'off', true);
  -- The photo picker reads these to avoid offering the same picture twice.
  delete from audit_logs where created_at >= v_from and created_at < v_to and action not like 'PRODUCT\_IMAGE\_%';

  update log_archive_days set cleared_at = now() where day = p_day;
  if not found then raise exception 'DAY_NOT_SAVED'; end if;
  return 'CLEARED';
end;
$function$;
revoke all on function public.archive_clear_day_v1(date, integer, numeric, integer) from public, anon, authenticated, service_role;

create or replace function public.backup_status_v1()
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $function$
begin
  perform assert_shop_access();
  perform assert_admin();
  return jsonb_build_object(
    'last_ok_at', (select max(finished_at) from backup_runs where status = 'OK'),
    'last_monthly_at', (select max(finished_at) from backup_runs where status = 'OK' and kind = 'MONTHLY'),
    'last_failed_at', (select max(finished_at) from backup_runs where status = 'FAILED'),
    'logs_cleared_to', (select max(day) from log_archive_days where cleared_at is not null)
  );
end;
$function$;
revoke all on function public.backup_status_v1() from public, anon;
grant execute on function public.backup_status_v1() to authenticated;

-- 10:00 IST: tells every owner when no backup finished overnight. Armed by the first PROD run.
create or replace function public.backup_watch_v1()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid; v_n integer := 0; v_last timestamptz;
begin
  if not exists (select 1 from backup_runs where environment = 'PROD') then return 0; end if;
  select max(finished_at) into v_last from backup_runs where environment = 'PROD' and status = 'OK';
  if v_last > now() - interval '20 hours' then return 0; end if;
  for v_shop in select distinct shop_id from telegram_chats where enabled loop
    v_n := v_n + notification_enqueue_owner_v1(v_shop, 'BACKUP_MISSED', 'Backup missed',
      'WineShopPOS: last night''s backup did not finish.' || E'\n' || 'Last good backup: '
      || coalesce(to_char(v_last at time zone 'Asia/Kolkata', 'DD Mon YYYY, HH12:MI AM'), 'none yet') || '.' || E'\n'
      || 'Billing is not affected. Please ask for the backup to be checked today.',
      'backup-missed:' || (now() at time zone 'Asia/Kolkata')::date);
  end loop;
  return v_n;
end;
$function$;
revoke all on function public.backup_watch_v1() from public, anon, authenticated;

select cron.schedule('wsp-backup-watch', '30 4 * * *', 'select public.backup_watch_v1()');
