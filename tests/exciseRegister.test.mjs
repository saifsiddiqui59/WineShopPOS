import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { registerCsv, registerTotals } from "../src/lib/exciseRegister.js";
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");
const rows = [
  { business_date: "2026-12-17", brand: "Kingfisher", product_name: "Kingfisher Strong", size_ml: 650, opening: 10, receipts: 48, sales: 3, other: 0, closing: 55, receipt_refs: "INV-552", sales_bulk_litres: 1.95, closing_bulk_litres: 35.75 },
  { business_date: "2026-12-17", brand: "=HYPERLINK(1)", product_name: 'Bud "500"', size_ml: 500, opening: 0, receipts: 24, sales: 0, other: -1, closing: 23, receipt_refs: "", sales_bulk_litres: 0, closing_bulk_litres: 11.5 },
];
test("totals add up and keep three decimals of litres", () => {
  const t = registerTotals(rows);
  assert.deepEqual([t.opening, t.receipts, t.sales, t.other, t.closing, t.closingLitres], [10, 72, 3, -1, 78, 47.25]);
});
test("CSV has a date column only in daily mode, quotes text and neutralises formulas", () => {
  const daily = registerCsv(rows, true).split("\r\n");
  assert.match(daily[0], /^Date,Brand,Product/);
  assert.equal(daily.length, 3);
  assert.ok(daily[2].includes("'=HYPERLINK(1)"), "formula neutralised");
  assert.ok(daily[2].includes('"Bud ""500"""'), "quotes escaped");
  assert.match(registerCsv(rows, false).split("\r\n")[0], /^Brand,Product/);
});
test("Excise Register tab is wired for owner and manager and calls the register with real arguments", () => {
  assert.match(read("../src/config/navigation.js"), /\{ path: "\/reports\/excise-register", label: "Excise Register", roles: \["ADMIN", "MANAGER"\][^}]*\}/);
  assert.match(read("../src/App.jsx"), /<Route path="excise-register" element=\{<ExciseRegister\/>\}\/>/);
  assert.match(read("../src/pages/ExciseRegister.jsx"), /rpc\("excise_stock_register_v1", \{ p_from: from, p_to: to, p_daily: daily \}\)/);
  assert.match(read("../supabase/migrations/20261219080000_excise_stock_register_v1.sql"), /excise_stock_register_v1\(p_from date, p_to date, p_daily boolean default false\)/);
});
