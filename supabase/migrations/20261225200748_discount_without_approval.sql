-- Owner decision, 2026-12-25: a cashier discount no longer needs manager approval.
-- A changed item price still does. The reason for a discount is still required and
-- recorded on the bill and in the audit log by complete_sale_v3, which also still
-- refuses a discount larger than the bill.
-- sale_override_settings.cashier_max_discount_* are no longer read here.
create or replace function public.sale_override_requirement(
  p_items jsonb,
  p_discount numeric default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path=public
as $$
declare
  v_role text;
  v_snap jsonb;
  v_price_requires boolean;
begin
  perform public.assert_shop_access();
  v_role:=public.current_user_role();
  v_snap:=public.v3_pricing_snapshot(p_items,p_discount);

  select cashier_price_override_requires_approval
  into v_price_requires
  from public.get_sale_override_policy();

  return v_snap||jsonb_build_object(
    'role',v_role,
    'approval_required',
      v_role='CASHIER' and (v_snap->>'has_price_override')::boolean and v_price_requires
  );
end;
$$;
