-- The columns of the two log tables that the compaction triggers use.
create table public.financial_journal_events(id serial primary key, source_id text, source_op text, payload jsonb not null default '{}');
create table public.audit_logs(id serial primary key, action text, old_data jsonb, new_data jsonb, metadata jsonb not null default '{}');
