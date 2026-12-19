import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { groupProfit } from "../src/lib/profitGroups.js";

const products = [
  { id: "a", category: "Whisky", brand: "Royal Stag" },
  { id: "b", category: "Whisky", brand: "Blenders Pride" },
  { id: "c", category: "Beer", brand: "Kingfisher" },
];
const rows = [
  { product_id: "a", quantity: 10, revenue: 8000, cogs: 7000, gross_profit: 1000 },
  { product_id: "b", quantity: 2, revenue: 2400, cogs: 2000, gross_profit: 400 },
  { product_id: "c", quantity: 24, revenue: 3600, cogs: 3800, gross_profit: -200 },
  { product_id: "gone", quantity: 1, revenue: 100, cogs: 50, gross_profit: 50 },
];

test("category totals add up the product rows exactly, sorted by profit", () => {
  const g = groupProfit(rows, products, "category");
  assert.deepEqual(g.map((x) => [x.name, x.products, x.revenue, x.gross_profit]), [["Whisky", 2, 10400, 1400], ["Uncategorised", 1, 100, 50], ["Beer", 1, 3600, -200]]);
  assert.equal(g[0].margin_pct, 13.46);
  const total = g.reduce((s, x) => s + x.gross_profit, 0);
  assert.equal(total, rows.reduce((s, r) => s + r.gross_profit, 0), "nothing lost or double counted");
});

test("brand grouping and product passthrough", () => {
  assert.deepEqual(groupProfit(rows, products, "brand").map((x) => x.name), ["Royal Stag", "Blenders Pride", "No brand", "Kingfisher"]);
  assert.equal(groupProfit(rows, products, "product"), rows);
  assert.deepEqual(groupProfit(null, null, "brand"), []);
});

test("Profit Intelligence offers Product / Category / Brand", () => {
  const src = fs.readFileSync(new URL("../src/pages/OwnerProfit.jsx", import.meta.url), "utf8");
  assert.match(src, /groupProfit\(rows,products,groupBy\)/);
  assert.match(src, /\[\["product","Product"\],\["category","Category"\],\["brand","Brand"\]\]/);
});
