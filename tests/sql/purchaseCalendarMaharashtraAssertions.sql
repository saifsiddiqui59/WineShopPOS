-- Run after all earlier purchase assertions and 20261219170000_purchase_calendar_maharashtra.sql.
do $$
declare
  t date:=(now() at time zone 'Asia/Kolkata')::date;
  shop_m uuid:='00000000-0000-0000-0000-0000000000d4';
  shop_k uuid:='00000000-0000-0000-0000-0000000000e5';
  n integer; r record;
begin
  if t>date '2027-03-20' then raise notice 'calendar assertions skipped (dates passed)'; return; end if;
  -- Calendar table is private.
  assert not has_table_privilege('authenticated','public.purchase_calendar_dates','select'), 'calendar table private';

  insert into public.shops(id,name) values(shop_m,'Sambhajinagar Shop'),(shop_k,'Bengaluru Shop') on conflict do nothing;
  insert into public.shop_settings(shop_id,purchase_calendar_region) values(shop_k,'KA') on conflict (shop_id) do update set purchase_calendar_region='KA';

  perform set_config('wsp.test_role','ADMIN',false);
  perform set_config('wsp.test_shop',shop_m::text,false);
  assert public.seed_demand_calendar_v1()->>'region'='MH', 'default region MH';
  perform set_config('wsp.test_shop',shop_k::text,false);
  assert public.seed_demand_calendar_v1()->>'region'='KA', 'KA region';

  -- Maharashtra-only dry days reach only the Maharashtra shop.
  select count(*) into n from public.shop_demand_events where shop_id=shop_m and event_key in ('maharashtra_day','ashadhi_ekadashi','kartiki_ekadashi','anant_chaturdashi','martyrs_day') and event_type='DRY_DAY';
  assert n=5, 'MH dry days '||n;
  select count(*) into n from public.shop_demand_events where shop_id=shop_k and event_key in ('maharashtra_day','ashadhi_ekadashi','kartiki_ekadashi','anant_chaturdashi','martyrs_day');
  assert n=0, 'no MH dry days for KA '||n;

  -- Corrected dates and lengths.
  select * into r from public.shop_demand_events where shop_id=shop_m and event_key='holi' and start_date>=t;
  assert r.start_date=date '2027-03-23', 'holi 23 Mar';
  select * into r from public.shop_demand_events where shop_id=shop_m and event_key='ganesh_chaturthi' and start_date>=t;
  assert r.end_date-r.start_date=9, 'ganpati 10 days';
  select * into r from public.shop_demand_events where shop_id=shop_m and event_key='diwali' and start_date>=t;
  assert r.start_date=date '2027-10-28' and r.end_date=date '2027-10-31', 'diwali 4 days';
  select count(*) into n from public.shop_demand_events where shop_id=shop_k and event_key in ('christmas_eve','good_friday_easter','janmashtami','raksha_bandhan','mahashivratri','new_years_day');
  -- Only upcoming dates are seeded: four after this test's cut-off, plus the earlier ones not yet passed.
  assert n=4+(t<=date '2026-12-24')::int+(t<=date '2027-01-01')::int+(t<=date '2027-03-06')::int, 'all-India festivals for KA '||n;
  assert (public.seed_demand_calendar_v1()->>'added')::integer=0, 'idempotent';

  -- The fixture shop seeded under the old list was corrected in place (untouched rows only).
  select count(*) into n from public.shop_demand_events where shop_id='00000000-0000-0000-0000-0000000000a1' and event_key='holi' and start_date=date '2027-03-22' and answered_at is null;
  assert n=0, 'old untouched holi row moved';
  raise notice 'purchase Maharashtra calendar assertions passed';
end $$;
