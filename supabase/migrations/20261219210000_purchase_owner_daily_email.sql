-- Daily purchase email to the shop owner, sent by the app's own email (the Gmail account the invoice
-- Function already uses), on its own schedule. Claude is not involved in sending.
-- 1. purchase_owner_summary_v1(shop): one shared summary text (email now, Telegram can reuse it).
-- 2. purchase_owner_digest_due_v1(): shops due today, with their active ADMIN emails (service role only).
-- 3. purchase_owner_digest_mark_v1(...): records the send so a shop gets at most one email a day.
-- An email goes out only when there is something to act on. Owners can switch it off in settings.
-- Supplier orders are never sent from here. Safe to run more than once.

alter table public.shop_settings add column if not exists purchase_daily_email_enabled boolean not null default true;

create table if not exists public.purchase_owner_email_log (
  shop_id uuid not null references public.shops(id) on delete cascade,
  digest_date date not null,
  status text not null check (status in ('SENT','FAILED','SKIPPED')),
  recipients integer not null default 0,
  detail text,
  sent_at timestamptz not null default now(),
  primary key (shop_id,digest_date)
);
alter table public.purchase_owner_email_log enable row level security;
revoke all on table public.purchase_owner_email_log from public, anon, authenticated;

create or replace function public.purchase_owner_summary_v1(p_shop uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_plan jsonb;
  v_s jsonb;
  v_name text;
  v_lines text[]:='{}';
  v_now jsonb;
  v_now_n integer;
  v_week_n integer;
  v_dry jsonb;
  v_q integer;
  v_it jsonb;
  v_i integer:=0;
  v_actionable boolean;
  v_dry_soon boolean;
begin
  v_plan:=public.purchase_plan_core_v2(p_shop,60);
  v_s:=coalesce(v_plan->'summary','{}'::jsonb);
  select s.name into v_name from public.shops s where s.id=p_shop;
  select coalesce(jsonb_agg(x order by x->>'order_by',x->>'product_name'),'[]'::jsonb) into v_now
  from jsonb_array_elements(v_plan->'items') x where x->>'bucket'='ORDER_NOW';
  v_now_n:=jsonb_array_length(v_now);
  select count(*) into v_week_n from jsonb_array_elements(v_plan->'items') x where x->>'bucket'='ORDER_7D';
  select x into v_dry from jsonb_array_elements(v_plan->'upcoming_events') x where x->>'event_type'='DRY_DAY' order by x->>'start_date' limit 1;
  v_q:=jsonb_array_length(coalesce(v_plan->'owner_questions','[]'::jsonb));
  v_dry_soon:=v_dry is not null and (v_dry->>'days_away')::integer between 0 and 3;

  v_lines:=v_lines||format('Stock today: %s bottles (Rs %s at cost)',to_char(coalesce((v_s->>'stock_units')::numeric,0),'FM99,99,99,990'),
                           to_char(coalesce((v_s->>'stock_value')::numeric,0),'FM99,99,99,990'));
  v_lines:=v_lines||format('Expected to sell in 14 days: %s bottles',round(coalesce((v_s->>'need_14d_units')::numeric,0)));
  v_lines:=v_lines||case when coalesce((v_s->>'short_14d_products')::integer,0)>0
    then format('Short in 14 days: %s product(s), %s bottles, Rs %s to buy',v_s->>'short_14d_products',v_s->>'short_14d_units',
                to_char(coalesce((v_s->>'short_14d_cost')::numeric,0),'FM99,99,99,990'))
    else 'Short in 14 days: none' end;
  v_lines:=v_lines||format('Order today: %s, this week: %s, budget for 14 days: Rs %s',v_now_n,v_week_n,
                           to_char(coalesce((v_s->>'budget_14d')::numeric,0),'FM99,99,99,990'));
  for v_it in select x from jsonb_array_elements(v_now) x limit 10 loop
    v_lines:=v_lines||format('  - %s: %s case(s)%s%s',v_it->>'product_name',v_it->>'order_cases',
      case when v_it->>'estimated_cost' is not null then ', Rs '||to_char((v_it->>'estimated_cost')::numeric,'FM99,99,99,990') else '' end,
      case when v_it->>'supplier_name' is not null then ' from '||(v_it->>'supplier_name') else '' end);
  end loop;
  if v_now_n>10 then v_lines:=v_lines||format('  - and %s more',v_now_n-10); end if;
  if v_dry is not null then
    v_lines:=v_lines||format('Next dry day: %s, %s (in %s day(s))',v_dry->>'title',to_char((v_dry->>'start_date')::date,'DD Mon'),v_dry->>'days_away');
  end if;
  if v_q>0 then v_lines:=v_lines||format('Festival questions waiting for you in the app: %s',v_q); end if;
  if coalesce((v_s->>'blocked_value')::numeric,0)>0 then
    v_lines:=v_lines||format('Money stuck in slow stock: Rs %s',to_char((v_s->>'blocked_value')::numeric,'FM99,99,99,990'));
  end if;

  v_actionable:=v_now_n>0 or coalesce((v_s->>'short_14d_products')::integer,0)>0 or v_dry_soon or v_q>0;
  return jsonb_build_object(
    'shop_id',p_shop,'shop_name',coalesce(v_name,'Your shop'),'date',v_plan->>'generated_on',
    'actionable',v_actionable,'order_now',v_now_n,
    'subject',format('%s: purchase plan for %s%s',coalesce(v_name,'WineShopPOS'),to_char((v_plan->>'generated_on')::date,'DD Mon'),
                     case when v_now_n>0 then format(' (%s to order today)',v_now_n) else '' end),
    'text',array_to_string(array['WineShopPOS - Daily Purchase Summary','Shop: '||coalesce(v_name,'Your shop'),
             'Date: '||to_char((v_plan->>'generated_on')::date,'DD Mon YYYY'),'']||v_lines||
             array['','Open WineShopPOS > Purchasing > Purchase Planner to review and approve orders.',
                   'Nothing is ordered until you approve it. To stop these emails, turn off "Daily purchase email" in Purchase Planner settings.'],E'\n'));
end;
$function$;

revoke all on function public.purchase_owner_summary_v1(uuid) from public, anon, authenticated;
grant execute on function public.purchase_owner_summary_v1(uuid) to service_role;

create or replace function public.purchase_owner_digest_due_v1()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_today date:=(now() at time zone 'Asia/Kolkata')::date;
  v_out jsonb:='[]'::jsonb;
  r record;
  v_sum jsonb;
begin
  for r in
    select s.id,array_agg(distinct lower(p.email)) as emails
    from public.shops s
    join public.profiles p on p.shop_id=s.id and p.role='ADMIN' and coalesce(p.active,true)
      and p.email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    left join public.shop_settings ss on ss.shop_id=s.id
    where coalesce(s.active,true) and coalesce(ss.purchase_daily_email_enabled,true)
      and not exists(select 1 from public.purchase_owner_email_log l where l.shop_id=s.id and l.digest_date=v_today)
    group by s.id
  loop
    v_sum:=public.purchase_owner_summary_v1(r.id);
    if coalesce((v_sum->>'actionable')::boolean,false) then
      v_out:=v_out||jsonb_build_array(v_sum||jsonb_build_object('to',to_jsonb(r.emails),'digest_date',v_today));
    end if;
  end loop;
  return v_out;
end;
$function$;

revoke all on function public.purchase_owner_digest_due_v1() from public, anon, authenticated;
grant execute on function public.purchase_owner_digest_due_v1() to service_role;

create or replace function public.purchase_owner_digest_mark_v1(p_shop uuid, p_date date, p_status text, p_recipients integer, p_detail text default null)
returns void
language sql
security definer
set search_path to 'public'
as $function$
  insert into public.purchase_owner_email_log(shop_id,digest_date,status,recipients,detail)
  values(p_shop,p_date,upper(p_status),coalesce(p_recipients,0),left(p_detail,500))
  on conflict (shop_id,digest_date) do update
  set status=excluded.status,recipients=excluded.recipients,detail=excluded.detail,sent_at=now();
$function$;

revoke all on function public.purchase_owner_digest_mark_v1(uuid,date,text,integer,text) from public, anon, authenticated;
grant execute on function public.purchase_owner_digest_mark_v1(uuid,date,text,integer,text) to service_role;

-- Owner switch, readable and changeable from the planner settings.
create or replace function public.purchase_daily_email_setting_v1()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare v_shop uuid; v_on boolean; v_last record;
begin
  v_shop:=public.purchase_plan_require_role_v1(false);
  select coalesce(ss.purchase_daily_email_enabled,true) into v_on from public.shop_settings ss where ss.shop_id=v_shop;
  select l.digest_date,l.status,l.recipients into v_last from public.purchase_owner_email_log l where l.shop_id=v_shop order by l.digest_date desc limit 1;
  return jsonb_build_object('enabled',coalesce(v_on,true),'last_date',v_last.digest_date,'last_status',v_last.status,'last_recipients',v_last.recipients);
end;
$function$;
revoke all on function public.purchase_daily_email_setting_v1() from public, anon;
grant execute on function public.purchase_daily_email_setting_v1() to authenticated;

create or replace function public.set_purchase_daily_email_v1(p_enabled boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_shop uuid;
begin
  v_shop:=public.purchase_plan_require_role_v1(true);
  insert into public.shop_settings(shop_id,purchase_daily_email_enabled) values(v_shop,coalesce(p_enabled,true))
  on conflict (shop_id) do update set purchase_daily_email_enabled=excluded.purchase_daily_email_enabled,updated_at=now();
  perform public.write_audit(v_shop,'PURCHASE_DAILY_EMAIL_SET','shop_settings',v_shop::text,null,null,jsonb_build_object('enabled',coalesce(p_enabled,true)));
  return public.purchase_daily_email_setting_v1();
end;
$function$;
revoke all on function public.set_purchase_daily_email_v1(boolean) from public, anon;
grant execute on function public.set_purchase_daily_email_v1(boolean) to authenticated;
