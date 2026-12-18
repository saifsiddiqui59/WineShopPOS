-- The legacy built-in "Snacks Rs10/Rs15" rows (sku WSP-SNACK-10/15) are no longer used: Quick Add bills
-- real stocked products since 2026-12-18 (PR #20/#21). Left active, they showed up as false "Low Stock"
-- and "Stockout risk" items in Owner Center. This allows them to be inactive (every other rule of the
-- contract is unchanged) and switches off rows that never sold and hold no stock.
alter table public.products drop constraint if exists products_quick_snack_contract;
alter table public.products add constraint products_quick_snack_contract check (
  ((quick_snack_price is null) and (sku <> all (array['WSP-SNACK-10'::text, 'WSP-SNACK-15'::text])))
  or ((quick_snack_price is not null) and (quick_snack_price = any (array[10, 15]))
      and (sku = ('WSP-SNACK-'::text || (quick_snack_price)::text))
      and (product_name = ('Snacks ₹'::text || (quick_snack_price)::text))
      and (barcode is null) and (selling_price = (quick_snack_price)::numeric) and (mrp = (quick_snack_price)::numeric)
      and (purchase_price = (0)::numeric) and (minimum_stock = 0) and (size_ml = 1) and (units_per_case = 1))
);

update public.products p set active = false, updated_at = now()
where p.quick_snack_price is not null and p.active
  and not exists (select 1 from public.sale_items si where si.product_id = p.id)
  and coalesce((select sum(i.quantity) from public.inventory i where i.product_id = p.id), 0) = 0;
