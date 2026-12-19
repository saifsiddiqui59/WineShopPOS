-- Assertions for vision_product_photos_v1.
do $$
declare r jsonb; v text := repeat('AAAA', 1024); n int; i int;
  p1 uuid := '00000000-0000-0000-0000-00000000f001'; p2 uuid := '00000000-0000-0000-0000-00000000f002';
  shop text := '00000000-0000-0000-0000-0000000000a1';
begin
  perform set_config('wsp.test_shop', shop, false);

  -- Cashier may add CONFIRMED photos but not TEACH.
  perform set_config('wsp.test_role', 'CASHIER', false);
  r := public.vision_sample_add_v1(p1, 'dinov2-small-q8', v, shop || '/x/1.jpg', 'CONFIRMED');
  assert r ? 'id', 'cashier confirmed photo saved';
  begin
    perform public.vision_sample_add_v1(p1, 'dinov2-small-q8', v, null, 'TEACH');
    raise exception 'should have failed';
  exception when others then assert sqlerrm like 'Manager or Admin%', 'teach needs manager: ' || sqlerrm; end;

  perform set_config('wsp.test_role', 'MANAGER', false);
  -- Other shop product, other shop photo path, bad vector, bad model are rejected.
  begin perform public.vision_sample_add_v1(p2, 'dinov2-small-q8', v); raise exception 'x';
  exception when others then assert sqlerrm = 'Product not found', sqlerrm; end;
  begin perform public.vision_sample_add_v1(p1, 'dinov2-small-q8', v, '00000000-0000-0000-0000-0000000000b1/a.jpg'); raise exception 'x';
  exception when others then assert sqlerrm = 'Photo belongs to another shop', sqlerrm; end;
  begin perform public.vision_sample_add_v1(p1, 'dinov2-small-q8', 'short'); raise exception 'x';
  exception when others then assert sqlerrm = 'Bad vector', sqlerrm; end;
  begin perform public.vision_sample_add_v1(p1, 'Bad Model!', v); raise exception 'x';
  exception when others then assert sqlerrm = 'Unknown model', sqlerrm; end;

  -- Cap of 40 per product+model: confirmed ones are dropped before taught ones.
  for i in 1..45 loop r := public.vision_sample_add_v1(p1, 'dinov2-small-q8', v, null, 'TEACH'); end loop;
  select count(*) into n from public.vision_product_samples where product_id = p1;
  assert n = 40, 'capped at 40, got ' || n;
  assert not exists (select 1 from public.vision_product_samples where source = 'CONFIRMED'), 'confirmed photo dropped first';

  -- Listing is per shop and model.
  r := public.vision_samples_v1('dinov2-small-q8');
  assert jsonb_array_length(r) = 40, 'list';
  assert jsonb_array_length(public.vision_samples_v1('other-model')) = 0, 'other model empty';
  perform set_config('wsp.test_shop', '00000000-0000-0000-0000-0000000000b1', false);
  assert jsonb_array_length(public.vision_samples_v1('dinov2-small-q8')) = 0, 'other shop sees nothing';
  perform set_config('wsp.test_shop', shop, false);

  -- Delete: manager only, own shop.
  perform set_config('wsp.test_role', 'CASHIER', false);
  begin perform public.vision_sample_delete_v1((r->0->>'id')::uuid); raise exception 'x';
  exception when others then assert sqlerrm like 'Manager or Admin%', sqlerrm; end;
  perform set_config('wsp.test_role', 'ADMIN', false);
  r := public.vision_sample_delete_v1((r->0->>'id')::uuid);
  assert (r->>'deleted')::boolean, 'deleted';

  -- LLM daily cap.
  r := public.vision_llm_take_v1(shop::uuid, 2); assert (r->>'allowed')::boolean and (r->>'calls')::int = 1, 'call 1';
  r := public.vision_llm_take_v1(shop::uuid, 2); assert (r->>'allowed')::boolean and (r->>'calls')::int = 2, 'call 2';
  r := public.vision_llm_take_v1(shop::uuid, 2); assert not (r->>'allowed')::boolean, 'call 3 blocked';
  assert (public.vision_llm_usage_v1()->>'today')::int = 2, 'usage shown';

  -- Privileges: table private, cap function only for the edge function.
  assert not has_table_privilege('authenticated', 'public.vision_product_samples', 'select'), 'table private';
  assert not has_function_privilege('authenticated', 'public.vision_llm_take_v1(uuid,integer)', 'execute'), 'cap not callable by users';
  assert not has_function_privilege('anon', 'public.vision_samples_v1(text)', 'execute'), 'anon cannot list';
  assert (select not public from storage.buckets where id = 'product-vision'), 'bucket private';
  raise notice 'vision photos assertions passed';
end $$;
select 'vision photos assertions passed';
