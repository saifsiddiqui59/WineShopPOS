-- Each shop's owner sees and changes only the account of their own shop.
do $$
declare
  a uuid := '00000000-0000-4000-8000-00000000000a'; b uuid := '00000000-0000-4000-8000-00000000000b';
  locked text := repeat('x', 60);
begin
  set local role authenticated;
  perform set_config('test.user', '00000000-0000-4000-8000-000000000001', true);
  assert public.ai_shop_account(a) is null, 'nothing connected yet';
  assert public.ai_set_shop_account(a, locked), 'connects';
  assert public.ai_shop_account(a)->>'locked_key' = locked, 'reads back';
  assert public.ai_set_shop_account(a, locked || 'y'), 'connects again';
  assert public.ai_shop_account(a)->>'locked_key' = locked || 'y', 'the new key replaces the old one';

  begin perform public.ai_shop_account(b); assert false, 'read another shop';
  exception when raise_exception then assert sqlerrm = 'AI_OWNER_ACCESS_DENIED', sqlerrm; end;
  begin perform public.ai_set_shop_account(b, locked); assert false, 'changed another shop';
  exception when raise_exception then assert sqlerrm = 'AI_OWNER_ACCESS_DENIED', sqlerrm; end;
  begin perform 1 from public.shop_ai_accounts; assert false, 'read the table';
  exception when insufficient_privilege then null; end;

  perform set_config('test.user', '00000000-0000-4000-8000-000000000002', true);
  assert public.ai_shop_account(b) is null, 'the other shop stays unconnected';

  perform set_config('test.user', '00000000-0000-4000-8000-000000000001', true);
  assert not public.ai_set_shop_account(a), 'disconnects';
  assert public.ai_shop_account(a) is null, 'gone after disconnecting';

  set local role anon;
  begin perform public.ai_shop_account(a); assert false, 'anonymous read';
  exception when insufficient_privilege then null; end;
end $$;
select 'shop AI account checks passed' as result;
