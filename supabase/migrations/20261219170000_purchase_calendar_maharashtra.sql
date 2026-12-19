-- Purchase planner: India + Maharashtra demand calendar kept in one table.
-- Festival dates for 2027 were generated with the open-source `holidays` package (MIT) by
-- scripts/generate-demand-calendar.py; Navratri, Ekadashis and IPL were checked by hand.
-- Maharashtra's mandatory dry days (Prohibition Act): 26 Jan, 30 Jan, 1 May, Ashadhi Ekadashi,
-- 15 Aug, Anant Chaturdashi, 2 Oct, Kartiki Ekadashi. Collector and election dry days are added by the owner.
-- Fixes Holi 2027 (23 Mar, eve 22 Mar), makes Ganpati 10 days and Diwali 4 days.
-- Owner-edited events are never changed. Nothing is deleted. Safe to run more than once.

alter table public.shop_settings add column if not exists purchase_calendar_region text not null default 'MH';
do $$ begin
  if not exists (select 1 from pg_constraint where conname='shop_settings_purchase_calendar_region_check') then
    alter table public.shop_settings add constraint shop_settings_purchase_calendar_region_check
      check (purchase_calendar_region ~ '^[A-Z]{2,3}$');
  end if;
end $$;

create table if not exists public.purchase_calendar_dates (
  event_key text not null,
  title text not null,
  event_type text not null check (event_type in ('DRY_DAY','FESTIVAL','LOCAL_EVENT')),
  region text,
  start_date date not null,
  end_date date not null,
  notes text,
  primary key (event_key,start_date),
  check (end_date>=start_date and end_date<=start_date+30)
);
alter table public.purchase_calendar_dates enable row level security;
revoke all on table public.purchase_calendar_dates from public, anon, authenticated;

insert into public.purchase_calendar_dates(event_key,title,event_type,region,start_date,end_date,notes) values
  ('christmas_eve','Christmas Eve','FESTIVAL',null,date '2026-12-24',date '2026-12-24',null),
  ('christmas','Christmas','FESTIVAL',null,date '2026-12-25',date '2026-12-25',null),
  ('new_years_eve','New Year''s Eve','FESTIVAL',null,date '2026-12-31',date '2026-12-31',null),
  ('eid_ul_fitr','Eid ul-Fitr','FESTIVAL',null,date '2027-03-10',date '2027-03-10','Date can move by a day with the moon'),
  ('ipl_league','IPL season (league, first half)','LOCAL_EVENT',null,date '2027-03-27',date '2027-04-25','Match nights sell more; MODERATE is usually right'),
  ('ram_navami','Ram Navami','FESTIVAL',null,date '2027-04-15',date '2027-04-15',null),
  ('ipl_league','IPL season (league, second half)','LOCAL_EVENT',null,date '2027-04-26',date '2027-05-24','Match nights sell more; MODERATE is usually right'),
  ('ipl_final','IPL playoffs and final','LOCAL_EVENT',null,date '2027-05-25',date '2027-05-30','Final on 30 May'),
  ('ashadhi_ekadashi','Ashadhi Ekadashi','DRY_DAY','MH',date '2027-07-14',date '2027-07-14','Maharashtra dry day'),
  ('navratri','Navratri / Garba-Dandiya nights','FESTIVAL',null,date '2027-09-30',date '2027-10-08','9 nights; dates can shift by a day'),
  ('kartiki_ekadashi','Kartiki Ekadashi','DRY_DAY','MH',date '2027-11-10',date '2027-11-10','Maharashtra dry day'),
  ('new_years_day','New Year''s Day','FESTIVAL',null,date '2027-01-01',date '2027-01-01',null),
  ('republic_day','Republic Day','DRY_DAY',null,date '2027-01-26',date '2027-01-26','National dry day'),
  ('martyrs_day','Martyrs'' Day','DRY_DAY','MH',date '2027-01-30',date '2027-01-30','Maharashtra dry day'),
  ('mahashivratri','Mahashivratri','FESTIVAL',null,date '2027-03-06',date '2027-03-06',null),
  ('holika_dahan','Holika Dahan (Holi eve)','FESTIVAL',null,date '2027-03-22',date '2027-03-22',null),
  ('holi','Holi / Dhulivandan','FESTIVAL',null,date '2027-03-23',date '2027-03-23','Some districts declare a dry day'),
  ('good_friday_easter','Good Friday and Easter weekend','FESTIVAL',null,date '2027-03-26',date '2027-03-28',null),
  ('gudi_padwa','Gudi Padwa','FESTIVAL','MH',date '2027-04-07',date '2027-04-07',null),
  ('maharashtra_day','Maharashtra Day','DRY_DAY','MH',date '2027-05-01',date '2027-05-01','Maharashtra dry day'),
  ('independence_day','Independence Day','DRY_DAY',null,date '2027-08-15',date '2027-08-15','National dry day'),
  ('raksha_bandhan','Raksha Bandhan','FESTIVAL',null,date '2027-08-17',date '2027-08-17',null),
  ('janmashtami','Janmashtami and Dahi Handi','FESTIVAL',null,date '2027-08-25',date '2027-08-26',null),
  ('ganesh_chaturthi','Ganeshotsav (Ganpati)','FESTIVAL',null,date '2027-09-04',date '2027-09-13','10 days, to the day before visarjan'),
  ('anant_chaturdashi','Anant Chaturdashi (Ganpati visarjan)','DRY_DAY','MH',date '2027-09-14',date '2027-09-14','Maharashtra dry day'),
  ('gandhi_jayanti','Gandhi Jayanti','DRY_DAY',null,date '2027-10-02',date '2027-10-02','National dry day'),
  ('dussehra','Dussehra','FESTIVAL',null,date '2027-10-09',date '2027-10-09',null),
  ('diwali','Diwali (Narak Chaturdashi to Bhai Dooj)','FESTIVAL',null,date '2027-10-28',date '2027-10-31',null),
  ('christmas_eve','Christmas Eve','FESTIVAL',null,date '2027-12-24',date '2027-12-24',null),
  ('christmas','Christmas','FESTIVAL',null,date '2027-12-25',date '2027-12-25',null),
  ('new_years_eve','New Year''s Eve','FESTIVAL',null,date '2027-12-31',date '2027-12-31',null)
on conflict (event_key,start_date) do update
set title=excluded.title,event_type=excluded.event_type,region=excluded.region,end_date=excluded.end_date,notes=excluded.notes;

create or replace function public.seed_demand_calendar_v1()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_shop uuid;
  v_today date:=(now() at time zone 'Asia/Kolkata')::date;
  v_region text;
  v_count integer:=0;
  v_past integer:=0;
begin
  v_shop:=public.purchase_plan_require_role_v1(true);
  select ss.purchase_calendar_region into v_region from public.shop_settings ss where ss.shop_id=v_shop;
  v_region:=coalesce(v_region,'MH');

  insert into public.shop_demand_events(shop_id,event_key,title,event_type,start_date,end_date,demand_level,source,notes,created_by)
  select v_shop,c.event_key,c.title,c.event_type,c.start_date,c.end_date,
         case when c.event_type='DRY_DAY' then 'NORMAL' else 'UNKNOWN' end,
         'INDIA_CALENDAR',c.notes,auth.uid()
  from public.purchase_calendar_dates c
  where c.start_date>=v_today and (c.region is null or c.region=v_region)
  on conflict (shop_id,event_key,start_date) do nothing;
  get diagnostics v_count=row_count;

  -- Past dates are kept only as history (never asked about, never change the forecast ahead).
  insert into public.shop_demand_events(shop_id,event_key,title,event_type,start_date,end_date,demand_level,source,notes,created_by)
  select v_shop,h.event_key,h.title,h.event_type,h.d,h.d,
         case when h.event_type='DRY_DAY' then 'NORMAL' else 'UNKNOWN' end,'INDIA_CALENDAR',h.notes,auth.uid()
  from public.purchase_calendar_history_v2() h
  where h.d<v_today
  on conflict (shop_id,event_key,start_date) do nothing;
  get diagnostics v_past=row_count;

  perform public.write_audit(v_shop,'DEMAND_CALENDAR_SEEDED','demand_event',v_shop::text,null,null,
    jsonb_build_object('added',v_count,'history_added',v_past,'region',v_region));
  return jsonb_build_object('added',v_count,'history_added',v_past,'region',v_region);
end;
$function$;

revoke all on function public.seed_demand_calendar_v1() from public, anon;
grant execute on function public.seed_demand_calendar_v1() to authenticated;

-- Correct calendar events that no owner has touched (same event within 3 days of the corrected date).
update public.shop_demand_events e
set start_date=c.start_date,end_date=c.end_date,event_type=c.event_type,title=c.title,notes=c.notes,
    demand_level=case when c.event_type='DRY_DAY' and e.event_type<>'DRY_DAY' then 'NORMAL' else e.demand_level end,
    updated_at=now()
from public.purchase_calendar_dates c
where e.source='INDIA_CALENDAR' and e.answered_at is null
  and e.event_key=c.event_key and abs(e.start_date-c.start_date)<=3
  and e.start_date>=(now() at time zone 'Asia/Kolkata')::date
  and (c.region is null or c.region=coalesce((select ss.purchase_calendar_region from public.shop_settings ss where ss.shop_id=e.shop_id),'MH'))
  and (e.start_date,e.end_date,e.event_type,e.title)<>(c.start_date,c.end_date,c.event_type,c.title)
  and not exists(select 1 from public.shop_demand_events x
                 where x.shop_id=e.shop_id and x.event_key=c.event_key and x.start_date=c.start_date and x.id<>e.id);

-- Add the new dates for shops that already use the India calendar.
insert into public.shop_demand_events(shop_id,event_key,title,event_type,start_date,end_date,demand_level,source,notes)
select s.shop_id,c.event_key,c.title,c.event_type,c.start_date,c.end_date,
       case when c.event_type='DRY_DAY' then 'NORMAL' else 'UNKNOWN' end,'INDIA_CALENDAR',c.notes
from (select distinct e.shop_id,coalesce(ss.purchase_calendar_region,'MH') as region
      from public.shop_demand_events e left join public.shop_settings ss on ss.shop_id=e.shop_id
      where e.source='INDIA_CALENDAR') s
join public.purchase_calendar_dates c on (c.region is null or c.region=s.region)
where c.start_date>=(now() at time zone 'Asia/Kolkata')::date
on conflict (shop_id,event_key,start_date) do nothing;
