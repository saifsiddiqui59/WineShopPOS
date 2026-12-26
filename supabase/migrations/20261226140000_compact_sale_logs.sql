-- Every update to a sale saved the whole row twice (before and after) in the accounting
-- journal and in the activity log: about 80% of the space a bill takes.
-- From now on an update keeps only the fields that changed. New rows and deleted rows are
-- still kept whole, so any earlier state can be rebuilt. Rows already saved are not touched.

create or replace function public.wsp_changed_fields(p_row jsonb, p_other jsonb)
returns jsonb language sql immutable set search_path = public as $$
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
  from jsonb_each(p_row)
  where value is distinct from p_other->key
$$;

create or replace function public.compact_financial_journal_event_v1()
returns trigger language plpgsql set search_path = public as $$
begin
  if jsonb_typeof(new.payload->'old') = 'object' and jsonb_typeof(new.payload->'new') = 'object' then
    -- Nothing changed, so there is nothing to record (the activity log already works this way).
    if new.payload->'old' = new.payload->'new' then return null; end if;
    new.payload := jsonb_build_object(
      'old', public.wsp_changed_fields(new.payload->'old', new.payload->'new'),
      'new', public.wsp_changed_fields(new.payload->'new', new.payload->'old'));
  else
    -- A field missing from a whole row means it was empty.
    new.payload := jsonb_strip_nulls(new.payload);
  end if;
  return new;
end;
$$;

create or replace function public.compact_audit_log_v1()
returns trigger language plpgsql set search_path = public as $$
declare
  v_old jsonb := new.old_data;
begin
  if new.old_data is not null and new.new_data is not null then
    new.old_data := public.wsp_changed_fields(v_old, new.new_data);
    new.new_data := public.wsp_changed_fields(new.new_data, v_old);
  else
    new.old_data := jsonb_strip_nulls(new.old_data);
    new.new_data := jsonb_strip_nulls(new.new_data);
  end if;
  return new;
end;
$$;

revoke all on function public.wsp_changed_fields(jsonb, jsonb) from public;
revoke all on function public.compact_financial_journal_event_v1() from public;
revoke all on function public.compact_audit_log_v1() from public;

drop trigger if exists trg_financial_journal_compact on public.financial_journal_events;
create trigger trg_financial_journal_compact before insert on public.financial_journal_events
  for each row execute function public.compact_financial_journal_event_v1();

-- Only whole-row copies written by table triggers; entries the app writes itself stay as sent.
drop trigger if exists trg_audit_logs_compact on public.audit_logs;
create trigger trg_audit_logs_compact before insert on public.audit_logs
  for each row when (new.metadata->>'trigger' = 'true')
  execute function public.compact_audit_log_v1();
