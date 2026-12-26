import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { fetchRecentSales } from "../src/lib/recentSales.js";

// Real client against a fake server that, like the live gateway, rejects very long addresses.
function clientWithSales(count, seen = []) {
  const sales = Array.from({ length: count }, (_, n) => ({
    id: crypto.randomUUID(), invoice_number: `INV-${n}`,
    sale_items: [{ id: `item-${n}`, quantity: 1 }], payments: [{ id: `pay-${n}`, payment_method: "UPI" }],
  }));
  const fetch = async (input) => {
    const url = new URL(String(input?.url || input));
    seen.push(url);
    if (url.href.length > 24_000) return new Response("Bad Request", { status: 400 });
    const table = url.pathname.split("/").pop();
    const rows = table === "sales" ? sales : sales.flatMap((s) => s[table].map((r) => ({ ...r, sale_id: s.id })));
    return Response.json(rows);
  };
  return createClient("https://example.supabase.co", "test-key", { global: { fetch } });
}

test("1,000 past bills load with their items and payments", async () => {
  const { data, error } = await fetchRecentSales(clientWithSales(1000));
  assert.equal(error, null);
  assert.equal(data.length, 1000);
  assert.ok(data.every((s) => s.sale_items.length === 1 && s.payments[0].payment_method === "UPI"));
});

test("a cashier only asks for their own bills", async () => {
  const seen = [];
  await fetchRecentSales(clientWithSales(1, seen), "cashier-1");
  assert.equal(seen[0].searchParams.get("cashier_id"), "eq.cashier-1");
});
