-- Run after 20261219210000_purchase_owner_daily_email.sql.
do $$
declare
  shop_a uuid:='00000000-0000-0000-0000-0000000000a1';
  d jsonb; s jsonb; t date:=(now() at time zone 'Asia/Kolkata')::date;
begin
  insert into public.profiles(shop_id,email,role) values(shop_a,'Owner@Example.com','ADMIN'),(shop_a,'cashier@example.com','CASHIER'),(shop_a,'not-an-email','ADMIN');
  s:=public.purchase_owner_summary_v1(shop_a);
  assert (s->>'actionable')::boolean, 'fixture shop has orders today';
  assert position('Order today:' in s->>'text')>0 and position('Nothing is ordered until you approve it' in s->>'text')>0, 'summary text';

  d:=public.purchase_owner_digest_due_v1();
  assert jsonb_array_length(d)=1, 'one shop due '||d::text;
  assert d->0->'to'='["owner@example.com"]'::jsonb, 'only valid ADMIN emails '||(d->0->'to')::text;

  perform public.purchase_owner_digest_mark_v1(shop_a,t,'SENT',1);
  assert jsonb_array_length(public.purchase_owner_digest_due_v1())=0, 'at most one email a day';

  delete from public.purchase_owner_email_log where shop_id=shop_a;
  perform set_config('wsp.test_shop',shop_a::text,false);
  perform set_config('wsp.test_role','ADMIN',false);
  assert (public.set_purchase_daily_email_v1(false)->>'enabled')::boolean=false, 'owner can switch off';
  assert jsonb_array_length(public.purchase_owner_digest_due_v1())=0, 'switched off shop skipped';
  perform public.set_purchase_daily_email_v1(true);

  assert not has_function_privilege('authenticated','public.purchase_owner_digest_due_v1()','execute'), 'digest list is service-role only';
  assert not has_function_privilege('anon','public.purchase_owner_summary_v1(uuid)','execute'), 'summary not public';
  assert has_function_privilege('service_role','public.purchase_owner_digest_due_v1()','execute'), 'service role can read';
  raise notice 'purchase owner email assertions passed';
end $$;
