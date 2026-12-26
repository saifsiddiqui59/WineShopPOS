-- Run after 20260830090000 helpers are stubbed: checks who needs approval, and for what.
\set ON_ERROR_STOP on
create function pg_temp.need(p_role text,p_override boolean,p_discount numeric) returns boolean language plpgsql as $$
begin
  perform set_config('test.role',p_role,true),set_config('test.override',p_override::text,true);
  return (public.sale_override_requirement('[]',p_discount)->>'approval_required')::boolean;
end $$;
do $$
begin
  assert not pg_temp.need('CASHIER',false,0),'plain sale needs no approval';
  assert not pg_temp.need('CASHIER',false,99999),'cashier discount of any size needs no approval';
  assert pg_temp.need('CASHIER',true,0),'cashier price change still needs approval';
  assert pg_temp.need('CASHIER',true,50),'price change with a discount still needs approval';
  assert not pg_temp.need('MANAGER',true,50),'manager never needs approval';
end $$;
