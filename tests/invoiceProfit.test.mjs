import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fetchAllInvoiceProfit, invoiceProfitCsv, summarizeInvoiceProfit, INVOICE_PROFIT_CSV_HEADERS } from "../src/lib/invoiceProfit.js";

const row = (over = {}) => ({
  sale_id: "s1", invoice_number: "INV-1", sale_date: "2026-12-18", line_count: 2, units: 3,
  selling_value: 300, invoice_discount: 30, net_value: 270, returns_value: 90, net_revenue: 180,
  cogs: 160, returns_cogs: 60, net_cogs: 100, gross_profit: 80, margin_pct: 44.44, ...over,
});

test("summary adds money in whole paise and counts loss invoices", () => {
  const s = summarizeInvoiceProfit([row(), row({ sale_id: "s2", net_revenue: 0.1, net_cogs: 0, gross_profit: 0.1 }), row({ sale_id: "s3", net_revenue: 50, net_cogs: 70, gross_profit: -20 })]);
  assert.equal(s.invoices, 3);
  assert.equal(s.netRevenue, 230.1);
  assert.equal(s.grossProfit, 60.1);
  assert.equal(s.lossInvoices, 1);
  assert.equal(summarizeInvoiceProfit([0.1, 0.2].map((v, i) => row({ sale_id: `x${i}`, net_revenue: v, gross_profit: v }))).netRevenue, 0.3);
  assert.deepEqual(summarizeInvoiceProfit(null).invoices, 0);
  assert.equal(summarizeInvoiceProfit([]).marginPct, 0);
});

test("csv has a BOM, the headers, and neutralises formula text", () => {
  const csv = invoiceProfitCsv([row({ invoice_number: '=HYPERLINK("x")' }), row({ invoice_number: "A,B" })]);
  assert.ok(csv.startsWith("\uFEFF"));
  const lines = csv.replace("\uFEFF", "").trim().split("\r\n");
  assert.equal(lines[0], INVOICE_PROFIT_CSV_HEADERS.join(","));
  assert.ok(lines[1].startsWith(`"'=HYPERLINK(""x"")"`));
  assert.ok(lines[2].startsWith('"A,B"'));
  assert.ok(lines[2].includes(",-") === false);
  assert.ok(invoiceProfitCsv([row({ gross_profit: -20 })]).includes(",-20,"));
});

test("fetchAll pages until a short page and reports truncation", async () => {
  const calls = [];
  const rpc = async (name, args) => { calls.push(args.p_offset); return { data: Array.from({ length: args.p_offset >= 4 ? 1 : 2 }, (_, i) => row({ sale_id: `${args.p_offset}-${i}` })), error: null }; };
  const result = await fetchAllInvoiceProfit(rpc, { p_from: "a", p_to: "b" }, 2);
  assert.deepEqual(calls, [0, 2, 4]);
  assert.equal(result.rows.length, 5);
  assert.equal(result.truncated, false);
  const endless = await fetchAllInvoiceProfit(async () => ({ data: [row(), row()], error: null }), {}, 2);
  assert.equal(endless.truncated, true);
  await assert.rejects(fetchAllInvoiceProfit(async () => ({ data: null, error: new Error("denied") }), {}), /denied/);
});

test("the Owner Center tab is owner-only and routed", () => {
  const nav = readFileSync(new URL("../src/config/navigation.js", import.meta.url), "utf8");
  assert.match(nav, /path: "\/owner\/invoice-profit"[^}]*roles: \["ADMIN"\]/);
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /path="invoice-profit" element=\{<OwnerInvoiceProfit\/>\}/);
  const ownerBlock = app.slice(app.indexOf('<Route path="owner"'));
  assert.ok(ownerBlock.indexOf("invoice-profit") < ownerBlock.indexOf("</Route>"), "route must sit inside the owner block");
});
