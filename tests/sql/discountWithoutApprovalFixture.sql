create function public.assert_shop_access() returns uuid language sql as $$ select gen_random_uuid() $$;
create function public.current_user_role() returns text language sql as $$ select current_setting('test.role') $$;
create function public.v3_pricing_snapshot(jsonb,numeric) returns jsonb language sql as $$
  select jsonb_build_object('has_price_override',current_setting('test.override')::boolean,'discount_percent',$2) $$;
create function public.get_sale_override_policy() returns table(
  cashier_max_discount_percent numeric,cashier_max_discount_amount numeric,cashier_price_override_requires_approval boolean
) language sql as $$ select 5::numeric,500::numeric,true $$;
