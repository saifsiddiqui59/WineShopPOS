-- F03 Snack financial integration (purchase cost for Quick Snacks).
-- Snacks Rs10 cost Rs8 and Snacks Rs15 cost Rs12. Snacks still have zero inventory:
-- no stock rows, no stock movements, no FIFO lots. Cost flows into sale_items
-- fifo_line_cost/fifo_unit_cost, which profit reports, COGS, the owner dashboard and the
-- AI profit summary already read; approved returns reverse it through fifo_unit_cost and
-- voided sales are excluded by status. Billing totals, prices and receipts are unchanged.
-- Function bodies below are the repository versions from 20261218120000 (verified equal to
-- live PROD by body hash) with only the snack cost lines changed. CREATE OR REPLACE keeps
-- the existing privileges on complete_sale_v3 and sync_offline_sale_v2.
-- No historical sale rows are rewritten here: review them separately (PROD had none).

alter table public.products drop constraint products_quick_snack_contract;

update public.products
set purchase_price=case quick_snack_price when 10 then 8 else 12 end
where quick_snack_price is not null
  and purchase_price is distinct from case quick_snack_price when 10 then 8 else 12 end;

alter table public.products add constraint products_quick_snack_contract check (
  (quick_snack_price is null and sku not in ('WSP-SNACK-10','WSP-SNACK-15'))
  or (quick_snack_price is not null and quick_snack_price in (10,15)
      and sku='WSP-SNACK-'||quick_snack_price::text
      and product_name='Snacks ₹'||quick_snack_price::text
      and active and barcode is null and selling_price=quick_snack_price
      and mrp=quick_snack_price
      and purchase_price=case quick_snack_price when 10 then 8 else 12 end
      and minimum_stock=0
      and size_ml=1 and units_per_case=1)
);

create or replace function public.ensure_quick_snacks_v1() returns void
language plpgsql security definer set search_path to 'public'
as $$
declare v_shop uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  v_shop:=public.assert_shop_access();
  insert into public.products(shop_id,sku,product_name,size_ml,units_per_case,minimum_stock,purchase_price,mrp,selling_price,quick_snack_price)
  select v_shop,'WSP-SNACK-'||price,'Snacks ₹'||price,1,1,0,cost,price,price,price
  from (values(10,8),(15,12)) p(price,cost)
  on conflict (shop_id,sku) do nothing;
end;
$$;
revoke all on function public.ensure_quick_snacks_v1() from public,anon;
grant execute on function public.ensure_quick_snacks_v1() to authenticated;

CREATE OR REPLACE FUNCTION public.complete_sale_v3(p_items jsonb, p_payment_method text, p_discount numeric DEFAULT 0, p_payment_reference text DEFAULT NULL::text, p_client_sale_id uuid DEFAULT gen_random_uuid(), p_offline_created_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_reason_code_id uuid DEFAULT NULL::uuid, p_reason_note text DEFAULT NULL::text, p_override_request_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_shop uuid;
  v_role text;
  v_existing uuid;
  v_sale_id uuid;
  v_invoice text;
  v_item jsonb;
  v_product uuid;
  v_name text;
  v_barcode text;
  v_qty integer;
  v_normal_price numeric;
  v_quick_snack_price integer;
  v_snack_cost numeric;
  v_price numeric;
  v_before integer;
  v_after integer;
  v_subtotal numeric:=0;
  v_total numeric;
  v_shift uuid;

  v_req jsonb;
  v_approval_required boolean;
  v_has_price_override boolean;
  v_reason_required boolean;
  v_reason public.reason_codes%rowtype;
  v_fingerprint text;
  v_approval public.sale_override_requests%rowtype;
begin
  v_shop:=public.assert_shop_access();
  v_role:=public.current_user_role();

  if p_client_sale_id is null then p_client_sale_id:=gen_random_uuid(); end if;

  select id into v_existing
  from public.sales
  where shop_id=v_shop and client_sale_id=p_client_sale_id;

  if v_existing is not null then return v_existing; end if;

  if p_payment_method not in ('CASH','UPI','CARD') then
    raise exception 'Invalid payment method';
  end if;

  v_req:=public.sale_override_requirement(p_items,p_discount);
  v_approval_required:=(v_req->>'approval_required')::boolean;
  v_has_price_override:=(v_req->>'has_price_override')::boolean;
  v_reason_required:=coalesce(p_discount,0)>0 or v_has_price_override;

  if v_reason_required then
    if v_has_price_override and coalesce(p_discount,0)>0 then
      v_reason:=public.v3_validate_reason(
        p_reason_code_id,array['DISCOUNT_OVERRIDE','PRICE_OVERRIDE'],p_reason_note
      );
    elsif v_has_price_override then
      v_reason:=public.v3_validate_reason(
        p_reason_code_id,array['PRICE_OVERRIDE'],p_reason_note
      );
    else
      v_reason:=public.v3_validate_reason(
        p_reason_code_id,array['DISCOUNT_OVERRIDE'],p_reason_note
      );
    end if;
  end if;

  if v_approval_required then
    if p_override_request_id is null then
      raise exception 'OVERRIDE_APPROVAL_REQUIRED';
    end if;

    v_fingerprint:=public.v3_pricing_fingerprint(p_items,p_discount);

    select * into v_approval
    from public.sale_override_requests
    where id=p_override_request_id
      and shop_id=v_shop
      and requested_by=auth.uid()
    for update;

    if not found then raise exception 'OVERRIDE_REQUEST_NOT_FOUND'; end if;
    if v_approval.status<>'APPROVED' then raise exception 'OVERRIDE_NOT_APPROVED'; end if;
    if v_approval.request_fingerprint<>v_fingerprint then
      raise exception 'OVERRIDE_REQUEST_CHANGED';
    end if;
  end if;

  if p_offline_created_at is null then
    select id into v_shift
    from public.cashier_shifts
    where shop_id=v_shop
      and cashier_id=auth.uid()
      and status='OPEN'
      and business_date=(now() at time zone 'Asia/Kolkata')::date
    order by opened_at desc limit 1;
  else
    select id into v_shift
    from public.cashier_shifts
    where shop_id=v_shop
      and cashier_id=auth.uid()
      and business_date=(p_offline_created_at at time zone 'Asia/Kolkata')::date
      and opened_at<=p_offline_created_at
      and coalesce(closed_at,now()+interval '100 years')>=p_offline_created_at
      and status in ('OPEN','CLOSE_REQUIRED','CLOSE_REQUESTED','CLOSED')
    order by opened_at desc limit 1;
  end if;

  if v_role='CASHIER' and v_shift is null then raise exception 'SHIFT_REQUIRED'; end if;

  v_invoice:=public.next_sale_number(v_shop);

  insert into public.sales(
    shop_id,invoice_number,cashier_id,status,payment_status,
    shift_id,client_sale_id,offline_created_at
  )
  values(
    v_shop,v_invoice,auth.uid(),'COMPLETED','PAID',
    v_shift,p_client_sale_id,p_offline_created_at
  )
  returning id into v_sale_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_product:=(v_item->>'product_id')::uuid;
    v_qty:=(v_item->>'quantity')::integer;

    select product_name,barcode,selling_price,quick_snack_price,coalesce(purchase_price,0)
      into v_name,v_barcode,v_normal_price,v_quick_snack_price,v_snack_cost
    from public.products
    where id=v_product and shop_id=v_shop and active=true;

    if v_name is null then raise exception 'Invalid/inactive product'; end if;

    v_price:=coalesce(nullif(v_item->>'unit_price','')::numeric,v_normal_price);

    if v_quick_snack_price is not null then
      if v_price <> v_quick_snack_price then raise exception 'Quick snack price is fixed'; end if;
    else
    select quantity into v_before
    from public.inventory
    where shop_id=v_shop and product_id=v_product
    for update;

    if v_before is null or v_before<v_qty then
      raise exception 'Insufficient stock for %',v_name;
    end if;

    v_after:=v_before-v_qty;
    update public.inventory set quantity=v_after
    where shop_id=v_shop and product_id=v_product;
    end if;

    insert into public.sale_items(
      shop_id,sale_id,product_id,product_name_snapshot,barcode_snapshot,
      quantity,unit_price,discount,line_total
    )
    values(
      v_shop,v_sale_id,v_product,v_name,v_barcode,
      v_qty,v_price,0,v_qty*v_price
    );

    if v_quick_snack_price is null then
    insert into public.stock_movements(
      shop_id,product_id,movement_type,quantity_change,quantity_before,quantity_after,
      reference_type,reference_id,reason,created_by
    )
    values(
      v_shop,v_product,
      case when p_offline_created_at is null then 'SALE' else 'OFFLINE_SALE' end,
      -v_qty,v_before,v_after,'SALE',v_sale_id,
      case when p_offline_created_at is null then 'POS sale' else 'Synced offline POS sale' end,
      auth.uid()
    );

    else
      -- Quick snacks keep zero inventory but carry a fixed purchase cost (F03).
      -- Each line is costed from its own quantity so repeated snack lines stay correct.
      update public.sale_items
      set fifo_line_cost=round(quantity*v_snack_cost,6),fifo_unit_cost=round(v_snack_cost,6)
      where shop_id=v_shop and sale_id=v_sale_id and product_id=v_product;
    end if;

    v_subtotal:=v_subtotal+v_qty*v_price;
  end loop;

  if p_discount>v_subtotal then raise exception 'Discount cannot exceed subtotal'; end if;
  v_total:=v_subtotal-p_discount;

  update public.sales
  set subtotal=v_subtotal,
      discount=p_discount,
      grand_total=v_total,
      notes=case
        when v_reason_required then concat_ws(
          E'\n',notes,
          'Override reason: '||v_reason.category||'/'||v_reason.code||
          case when nullif(trim(coalesce(p_reason_note,'')),'') is null
               then '' else ' — '||trim(p_reason_note) end
        )
        else notes
      end
  where id=v_sale_id;

  insert into public.payments(
    shop_id,sale_id,payment_method,amount,reference_number,payment_type,shift_id
  )
  values(
    v_shop,v_sale_id,p_payment_method,v_total,p_payment_reference,'PAYMENT',v_shift
  );

  if v_approval_required then
    update public.sale_override_requests
    set status='USED',used_at=now()
    where id=p_override_request_id;
  end if;

  perform public.write_audit(
    v_shop,
    case when v_reason_required then 'SALE_COMPLETED_WITH_OVERRIDE'
         when p_offline_created_at is null then 'SALE_COMPLETED'
         else 'OFFLINE_SALE_SYNCED' end,
    'sale',v_sale_id::text,null,null,
    jsonb_build_object(
      'invoice',v_invoice,
      'discount',p_discount,
      'client_sale_id',p_client_sale_id,
      'price_override',v_has_price_override,
      'reason_code',case when v_reason_required then v_reason.code else null end,
      'override_request_id',p_override_request_id
    )
  );

  return v_sale_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.sync_offline_sale_v2(p_terminal_id uuid, p_client_sequence bigint, p_client_sale_id uuid, p_offline_created_at timestamp with time zone, p_items jsonb, p_payment_method text, p_discount numeric DEFAULT 0, p_payment_reference text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_shop uuid;
  v_existing public.sales%rowtype;
  v_sale_id uuid;
  v_invoice text;
  v_item jsonb;
  v_product uuid;
  v_name text;
  v_barcode text;
  v_qty integer;
  v_price numeric;
  v_cost numeric;
  v_quick_snack_price integer;
  v_before integer;
  v_actual_take integer;
  v_after integer;
  v_shortage integer;
  v_subtotal numeric:=0;
  v_total numeric;
  v_shift uuid;
  v_date date;
  v_payload jsonb;
  v_fingerprint text;
  v_sale_item_id uuid;
  v_existing_cost numeric;
  v_reconciliation_required boolean:=false;
begin
  v_shop := public.assert_shop_access();

  if p_terminal_id is null then raise exception 'TERMINAL_ID_REQUIRED'; end if;
  if p_client_sale_id is null then raise exception 'CLIENT_SALE_ID_REQUIRED'; end if;
  if p_offline_created_at is null then raise exception 'OFFLINE_CREATED_AT_REQUIRED'; end if;
  if p_offline_created_at > now() + interval '5 minutes' then raise exception 'OFFLINE_TIMESTAMP_IN_FUTURE'; end if;
  if coalesce(p_client_sequence,0)<0 then raise exception 'INVALID_CLIENT_SEQUENCE'; end if;
  if upper(trim(coalesce(p_payment_method,''))) not in ('CASH','UPI','CARD') then
    raise exception 'Invalid payment method';
  end if;
  if coalesce(p_discount,0) <> 0 then
    raise exception 'OFFLINE_DISCOUNT_NOT_ALLOWED';
  end if;
  if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then
    raise exception 'Sale items required';
  end if;
  if exists(
    select 1
    from (
      select item->>'product_id' product_id,count(*) c
      from jsonb_array_elements(p_items) item
      group by item->>'product_id'
      having count(*)>1
    ) d
  ) then
    raise exception 'OFFLINE_DUPLICATE_PRODUCT';
  end if;

  perform public.register_terminal_v1(p_terminal_id,null,'{}'::jsonb);

  v_date := public.wsp_business_date(now(),p_offline_created_at);
  v_payload := public.canonical_offline_sale_payload_v1(
    p_items,p_payment_method,p_discount,p_payment_reference,p_offline_created_at
  );
  v_fingerprint := md5(v_payload::text);

  select *
  into v_existing
  from public.sales
  where shop_id=v_shop
    and client_sale_id=p_client_sale_id
  limit 1;

  if found then
    if v_existing.economic_fingerprint is not null
       and v_existing.economic_fingerprint <> v_fingerprint then
      raise exception 'OFFLINE_IDEMPOTENCY_CONFLICT';
    end if;

    return jsonb_build_object(
      'ok',true,
      'status','CONFIRMED',
      'sale_id',v_existing.id,
      'client_sale_id',p_client_sale_id,
      'terminal_id',coalesce(v_existing.terminal_id,p_terminal_id),
      'business_date',public.wsp_business_date(v_existing.created_at,v_existing.offline_created_at),
      'reused',true
    );
  end if;

  select id
  into v_shift
  from public.cashier_shifts
  where shop_id=v_shop
    and cashier_id=auth.uid()
    and business_date=v_date
    and opened_at<=p_offline_created_at
    and coalesce(closed_at,now()+interval '100 years')>=p_offline_created_at
    and status in ('OPEN','CLOSE_REQUIRED','CLOSE_REQUESTED','CLOSED')
  order by opened_at desc
  limit 1;

  if v_shift is null then
    raise exception 'SHIFT_RECONCILIATION_REQUIRED';
  end if;

  v_invoice := public.next_sale_number(v_shop);

  insert into public.sales(
    shop_id,invoice_number,cashier_id,status,payment_status,
    shift_id,client_sale_id,offline_created_at,
    terminal_id,client_sequence,economic_fingerprint
  )
  values(
    v_shop,v_invoice,auth.uid(),'COMPLETED','PAID',
    v_shift,p_client_sale_id,p_offline_created_at,
    p_terminal_id,coalesce(p_client_sequence,0),v_fingerprint
  )
  returning id into v_sale_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_product := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::integer;
    v_price := nullif(v_item->>'unit_price','')::numeric;

    if v_qty<=0 then raise exception 'Invalid sale quantity'; end if;
    if v_price is null or v_price<0 then raise exception 'OFFLINE_PRICE_REQUIRED'; end if;

    select product_name,barcode,coalesce(purchase_price,0),quick_snack_price
    into v_name,v_barcode,v_cost,v_quick_snack_price
    from public.products
    where id=v_product and shop_id=v_shop;

    if v_name is null then raise exception 'Invalid product'; end if;

    insert into public.sale_items(
      shop_id,sale_id,product_id,product_name_snapshot,barcode_snapshot,
      quantity,unit_price,discount,line_total
    )
    values(
      v_shop,v_sale_id,v_product,v_name,v_barcode,
      v_qty,round(v_price,2),0,round(v_qty*v_price,2)
    )
    returning id into v_sale_item_id;

    if v_quick_snack_price is not null then
      if v_price <> v_quick_snack_price then raise exception 'Quick snack price is fixed'; end if;
      -- Fixed purchase cost, no stock movement (F03).
      update public.sale_items
      set fifo_line_cost=round(v_qty*coalesce(v_cost,0),6),fifo_unit_cost=round(coalesce(v_cost,0),6)
      where id=v_sale_item_id;
      v_subtotal := v_subtotal + round(v_qty*v_price,2);
      continue;
    end if;

    select quantity
    into v_before
    from public.inventory
    where shop_id=v_shop and product_id=v_product
    for update;

    if v_before is null then
      insert into public.inventory(shop_id,product_id,quantity,reserved_quantity)
      values(v_shop,v_product,0,0)
      on conflict (shop_id,product_id) do nothing;

      select quantity
      into v_before
      from public.inventory
      where shop_id=v_shop and product_id=v_product
      for update;
    end if;

    v_before := coalesce(v_before,0);
    v_actual_take := least(v_before,v_qty);
    v_after := v_before-v_actual_take;
    v_shortage := v_qty-v_actual_take;

    update public.inventory
    set quantity=v_after
    where shop_id=v_shop and product_id=v_product;

    if v_actual_take>0 then
      insert into public.stock_movements(
        shop_id,product_id,movement_type,quantity_change,
        quantity_before,quantity_after,reference_type,reference_id,
        reason,created_by
      )
      values(
        v_shop,v_product,'OFFLINE_SALE',-v_actual_take,
        v_before,v_after,'SALE',v_sale_id,
        'Synced offline POS sale (frozen economics)',auth.uid()
      );
    end if;

    if v_shortage>0 then
      v_reconciliation_required := true;

      select coalesce(fifo_line_cost,0)
      into v_existing_cost
      from public.sale_items
      where id=v_sale_item_id;

      update public.sale_items
      set fifo_line_cost=round(coalesce(v_existing_cost,0)+v_shortage*coalesce(v_cost,0),6),
          fifo_unit_cost=case
            when v_qty>0 then round((coalesce(v_existing_cost,0)+v_shortage*coalesce(v_cost,0))/v_qty,6)
            else 0
          end
      where id=v_sale_item_id;

      insert into public.inventory_reconciliation_exceptions(
        shop_id,business_date,terminal_id,sale_id,product_id,
        exception_type,expected_delta,applied_delta,shortage_qty
      )
      values(
        v_shop,v_date,p_terminal_id,v_sale_id,v_product,
        'OFFLINE_STOCK_SHORTAGE',-v_qty,-v_actual_take,v_shortage
      );
    elsif v_actual_take=0 then
      update public.sale_items
      set fifo_line_cost=round(v_qty*coalesce(v_cost,0),6),
          fifo_unit_cost=round(coalesce(v_cost,0),6)
      where id=v_sale_item_id;
    end if;

    v_subtotal := v_subtotal + round(v_qty*v_price,2);
  end loop;

  v_total := round(v_subtotal,2);

  update public.sales
  set subtotal=v_subtotal,
      discount=0,
      manual_discount=0,
      grand_total=v_total
  where id=v_sale_id;

  insert into public.payments(
    shop_id,sale_id,payment_method,amount,
    reference_number,payment_type,shift_id
  )
  values(
    v_shop,v_sale_id,upper(trim(p_payment_method)),v_total,
    nullif(trim(coalesce(p_payment_reference,'')),''),
    'PAYMENT',v_shift
  );

  perform public.terminal_heartbeat_v1(
    p_terminal_id,v_date,p_client_sequence,false
  );

  perform public.write_audit(
    v_shop,'OFFLINE_SALE_SYNCED_V2','sale',v_sale_id::text,
    null,null,
    jsonb_build_object(
      'invoice',v_invoice,
      'client_sale_id',p_client_sale_id,
      'terminal_id',p_terminal_id,
      'client_sequence',p_client_sequence,
      'economic_fingerprint',v_fingerprint,
      'reconciliation_required',v_reconciliation_required
    )
  );

  return jsonb_build_object(
    'ok',true,
    'status','CONFIRMED',
    'sale_id',v_sale_id,
    'client_sale_id',p_client_sale_id,
    'terminal_id',p_terminal_id,
    'business_date',v_date,
    'reused',false,
    'reconciliation_required',v_reconciliation_required
  );
end;
$function$;
