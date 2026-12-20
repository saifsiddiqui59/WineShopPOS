-- Assertions for vision_shared_library_v1.
do $$
declare r jsonb; v text := repeat('AAAA', 1024); i int;
  a text := '00000000-0000-0000-0000-0000000000a1'; b text := '00000000-0000-0000-0000-0000000000b1'; c text := '00000000-0000-0000-0000-0000000000c1';
  kf_a uuid := '00000000-0000-0000-0000-00000000f001'; kf_b uuid := '00000000-0000-0000-0000-00000000f002';
  rs_c uuid := '00000000-0000-0000-0000-00000000f003'; rs_a uuid := '00000000-0000-0000-0000-00000000f004'; rs_a180 uuid := '00000000-0000-0000-0000-00000000f005';
begin
  -- Keys: barcode digits win; name + ml otherwise; nothing without ml or barcode.
  assert public.vision_product_key('890-1234-567890', 'x', 'y', 1) = 'B:8901234567890', 'barcode key';
  assert public.vision_product_key('', 'Royal Stag', 'Royal Stag Deluxe', 750) = 'N:royalstagroyalstagdeluxe:750', 'name key';
  assert public.vision_product_key(null, 'A', 'Beer', null) is null, 'no key without ml';

  -- Shop B teaches 25 photos of its KF (same barcode as shop A's), shop C teaches Royal Stag 750.
  perform set_config('wsp.test_role', 'MANAGER', false);
  perform set_config('wsp.test_shop', b, false);
  for i in 1..25 loop perform public.vision_sample_add_v1(kf_b, 'dinov2-small-q8', v); end loop;
  perform set_config('wsp.test_shop', c, false);
  for i in 1..3 loop perform public.vision_sample_add_v1(rs_c, 'dinov2-small-q8', v); end loop;

  -- Shop A has none of its own: gets 20 shared KF (capped) mapped to its own product id,
  -- 3 shared Royal Stag 750 and none for the 180 ml.
  perform set_config('wsp.test_shop', a, false);
  delete from public.vision_product_samples where shop_id = a::uuid;
  r := public.vision_samples_v1('dinov2-small-q8');
  assert (select count(*) from jsonb_array_elements(r) e where e->>'product_id' = kf_a::text and e->>'source' = 'SHARED') = 20, 'kf shared capped at 20';
  assert (select count(*) from jsonb_array_elements(r) e where e->>'product_id' = rs_a::text) = 3, 'royal stag 750 shared by name';
  assert (select count(*) from jsonb_array_elements(r) e where e->>'product_id' = rs_a180::text) = 0, 'other size not shared';
  assert (select bool_and(e->'image_path' = 'null'::jsonb) from jsonb_array_elements(r) e), 'no photo paths shared';
  assert jsonb_array_length(public.vision_samples_v1('other-model')) = 0, 'other model not shared';
  r := public.vision_shared_stats_v1('dinov2-small-q8');
  assert (r->>'shops')::int = 2 and (r->>'products_covered')::int = 2, 'stats ' || r::text;

  -- Own photos still listed and not duplicated as shared.
  perform public.vision_sample_add_v1(kf_a, 'dinov2-small-q8', v);
  r := public.vision_samples_v1('dinov2-small-q8');
  assert (select count(*) from jsonb_array_elements(r) e where e->>'source' = 'TEACH' and e->>'product_id' = kf_a::text) = 1, 'own photo';
  assert jsonb_array_length(r) = 24, 'own 1 + shared 23, got ' || jsonb_array_length(r);

  -- Settings: cashier cannot change; shop A can stop using shared photos.
  assert (public.vision_share_settings_v1()->>'use_shared')::boolean, 'default on';
  perform set_config('wsp.test_role', 'CASHIER', false);
  begin perform public.vision_share_settings_set_v1(true, false); raise exception 'x';
  exception when others then assert sqlerrm like 'Manager or Admin%', sqlerrm; end;
  perform set_config('wsp.test_role', 'ADMIN', false);
  r := public.vision_share_settings_set_v1(true, false);
  assert not (r->>'use_shared')::boolean, 'use off';
  assert jsonb_array_length(public.vision_samples_v1('dinov2-small-q8')) = 1, 'only own when use_shared off';
  perform public.vision_share_settings_set_v1(true, true);

  -- Shop B stops sharing: shop A no longer receives B's photos.
  perform set_config('wsp.test_shop', b, false);
  perform public.vision_share_settings_set_v1(false, true);
  perform set_config('wsp.test_shop', a, false);
  r := public.vision_samples_v1('dinov2-small-q8');
  assert (select count(*) from jsonb_array_elements(r) e where e->>'source' = 'SHARED' and e->>'product_id' = kf_a::text) = 0, 'b stopped sharing';
  assert (select count(*) from jsonb_array_elements(r) e where e->>'source' = 'SHARED') = 3, 'c still shares';

  -- Inactive products get nothing.
  update public.products set active = false where id = rs_a;
  assert jsonb_array_length(public.vision_samples_v1('dinov2-small-q8')) = 1, 'inactive product skipped';

  assert not has_table_privilege('authenticated', 'public.vision_share_settings', 'select'), 'settings table private';
  assert not has_function_privilege('anon', 'public.vision_shared_stats_v1(text)', 'execute'), 'anon blocked';
  raise notice 'vision shared library assertions passed';
end $$;
select 'vision shared library assertions passed';
