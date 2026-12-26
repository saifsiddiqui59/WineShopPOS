// The shop's latest 1,000 bills, each with its items and payments. One request on purpose:
// asking for items by a list of bill ids makes the address too long past about 625 bills (HTTP 400).
export function fetchRecentSales(supabase, cashierId = null) {
  let query = supabase
    .from("sales")
    .select("id,invoice_number,subtotal,discount,grand_total,payment_status,cashier_id,status,notes,created_at,shift_id,client_sale_id,offline_created_at,sale_items(id,sale_id,product_id,product_name_snapshot,barcode_snapshot,quantity,unit_price,discount,line_total,fifo_unit_cost,fifo_line_cost),payments(id,sale_id,payment_method,amount,reference_number,payment_type,created_at)")
    .order("created_at", { ascending: false })
    .limit(1000);
  if (cashierId) query = query.eq("cashier_id", cashierId);
  return query;
}
