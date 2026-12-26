do $$
declare
  a jsonb := '{"id":"s1","notes":null,"total":0,"terminal":null,"lines":{"n":1}}';
  b jsonb := '{"id":"s1","notes":null,"total":2000,"terminal":null,"lines":{"n":1}}';
  c jsonb := '{"id":"s1","notes":"x","total":2000,"terminal":"t1","lines":{"n":2}}';
  d jsonb := '{"id":"s1","notes":null,"total":2000,"terminal":"t1","lines":{"n":2}}';
  state jsonb; r record;
begin
  insert into financial_journal_events(source_id,source_op,payload) values
    ('s1','INSERT',jsonb_build_object('old',null,'new',a)),
    ('s1','UPDATE',jsonb_build_object('old',a,'new',b)),
    ('s1','UPDATE',jsonb_build_object('old',b,'new',b)),
    ('s1','UPDATE',jsonb_build_object('old',b,'new',c)),
    ('s1','UPDATE',jsonb_build_object('old',c,'new',d)),
    ('s1','DELETE',jsonb_build_object('old',d,'new',null));

  assert (select count(*) from financial_journal_events) = 5, 'the update that changed nothing is not stored';
  assert (select payload from financial_journal_events where source_op='UPDATE' order by id limit 1)
    = '{"old":{"total":0},"new":{"total":2000}}', 'an update keeps only what changed';

  -- Replaying the entries gives back every state, including a field that was cleared again.
  for r in select * from financial_journal_events order by id loop
    if r.source_op='INSERT' then state := r.payload->'new';
    elsif r.source_op='UPDATE' then state := state || (r.payload->'new');
    else assert jsonb_strip_nulls(state) = r.payload->'old', 'replayed row differs: '||state::text; end if;
  end loop;
  assert jsonb_strip_nulls(state) = jsonb_strip_nulls(d), 'final state lost';

  insert into audit_logs(action,old_data,new_data,metadata) values
    ('CREATE',null,a,'{"trigger":true}'), ('UPDATE',b,c,'{"trigger":true}'), ('RETURN_APPROVED',b,c,'{"by":"app"}');
  assert (select new_data from audit_logs where action='CREATE') = jsonb_strip_nulls(a);
  assert (select old_data from audit_logs where action='CREATE') is null;
  assert (select old_data from audit_logs where action='UPDATE') = '{"notes":null,"terminal":null,"lines":{"n":1}}';
  assert (select new_data from audit_logs where action='UPDATE') = '{"notes":"x","terminal":"t1","lines":{"n":2}}';
  assert (select new_data from audit_logs where action='RETURN_APPROVED') = c, 'entries the app writes stay as sent';
end $$;
select 'compact sale logs: ok';
