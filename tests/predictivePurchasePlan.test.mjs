import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { ensureCalendarSeeded, emailLink, noRecentSales, daysLeftText, draftPoArgs, filterItems, orderWhen, shortDate, supplierOrderHtml, supplierOrderText, supplierOrders, whatsappLink } from "../src/lib/purchasePlan.js";
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");

const items = [
  { product_id: "a", product_name: "Steady 750", size_ml: 750, bucket: "ORDER_14D", order_cases: 7, units_per_case: 12, unit_cost: 490, supplier_id: "s1", supplier_name: "Depot A", supplier_mobile: "98765 43210", order_in_days: 14, order_by: "2027-01-02", days_left: 20, current_stock: 120 },
  { product_id: "b", product_name: "Fast <180>", bucket: "ORDER_NOW", order_cases: 2, units_per_case: 48, unit_cost: null, supplier_id: "s1", supplier_name: "Depot A", order_in_days: 0, days_left: 2, current_stock: 10 },
  { product_id: "c", product_name: "Orphan", bucket: "ORDER_7D", order_cases: 1, units_per_case: 6, unit_cost: 100, supplier_id: null, order_in_days: 5, current_stock: 3 },
  { product_id: "d", product_name: "Dead", bucket: "AVOID", order_cases: 0, units_per_case: 6, current_stock: 50, days_left: null },
];

test("filters and labels", () => {
  assert.deepEqual(filterItems(items, "TO_ORDER", "").map((i) => i.product_id), ["a", "b", "c"]);
  assert.deepEqual(filterItems(items, "AVOID", "").map((i) => i.product_id), ["d"]);
  assert.deepEqual(filterItems(items, "ALL", "depot").map((i) => i.product_id), ["a", "b"]);
  assert.equal(orderWhen(items[1]), "Today");
  assert.equal(orderWhen(items[0]), "In 14 days (2 Jan)");
  assert.equal(daysLeftText(items[3]), "Not selling");
  assert.equal(daysLeftText({ current_stock: 0 }), "Out of stock");
  assert.equal(shortDate("2027-01-26", true), "26 Jan 2027");
  assert.equal(noRecentSales([{ sold_30d: 0 }, { sold_30d: null }]), true);
  assert.equal(noRecentSales([{ sold_30d: 0 }, { sold_30d: 3 }]), false);
  assert.equal(noRecentSales([]), false);
});

test("supplier orders honour ticks and edited cases", () => {
  const groups = supplierOrders(items, new Set(["a", "b", "c"]), { a: "3" });
  assert.equal(groups.length, 2);
  assert.equal(groups[0].supplierName, "Depot A", "known suppliers first");
  assert.deepEqual(groups[0].lines.map((l) => [l.cases, l.units]), [[3, 36], [2, 96]]);
  assert.equal(groups[0].total, 36 * 490);
  assert.equal(groups[0].missingCost, 1);
  assert.equal(groups[1].supplierId, null);
  assert.equal(supplierOrders(items, new Set(["a"]), { a: "0" }).length, 0, "zero cases dropped");
  const po = draftPoArgs(groups[0]).args;
  assert.deepEqual(po.p_items, [{ product_id: "a", quantity: 36, purchase_price: 490 }, { product_id: "b", quantity: 96, purchase_price: 0 }]);
  assert.match(draftPoArgs(groups[1]).error, /supplier/);
});

test("supplier order text, WhatsApp link and escaped print view", () => {
  const [g] = supplierOrders(items, new Set(["a", "b"]));
  const text = supplierOrderText({ shopName: "My Shop", group: g, date: "2026-12-19" });
  assert.match(text, /1\. Steady 750 750ml — 7 cases \(84 btl\)/);
  assert.match(text, /Total: 9 cases/);
  assert.match(whatsappLink("98765 43210", "hi"), /^https:\/\/wa\.me\/919876543210\?text=hi$/);
  assert.match(whatsappLink("", "hi"), /^https:\/\/wa\.me\/\?text=hi$/);
  const mail = emailLink("orders@depot.example", { shopName: "My Shop", group: g, date: "2026-12-19" });
  assert.match(mail, /^mailto:orders%40depot\.example\?subject=Purchase%20order%20from%20My%20Shop/);
  assert.ok(decodeURIComponent(mail.split("&body=")[1]).includes("Steady 750 750ml — 7 cases"));
  const html = supplierOrderHtml({ shopName: "<b>Shop</b>", group: g, date: "2026-12-19" });
  assert.ok(!html.includes("<b>Shop</b>") && html.includes("&lt;b&gt;Shop&lt;/b&gt;"));
  assert.ok(html.includes("Fast &lt;180&gt;"));
});

test("planner is wired in and never touches tables directly", () => {
  const app = read("../src/App.jsx"), nav = read("../src/config/navigation.js"), page = read("../src/pages/PurchasePlanner.jsx");
  const card = read("../src/components/SmartPurchaseAssistant.jsx"), owner = read("../src/pages/OwnerCenter.jsx");
  assert.match(app, /path="planner" element={<PurchasePlanner\/>}/);
  assert.match(nav, /\/purchasing\/planner/);
  assert.match(owner, /<SmartPurchaseAssistant\/>/);
  for (const rpc of ["predictive_purchase_plan_v1", "answer_demand_event_v1", "save_demand_event_v1", "seed_demand_calendar_v1", "set_purchase_plan_settings_v1", "set_supplier_lead_time_v1", "create_purchase_order"]) assert.ok(page.includes(rpc), rpc);
  assert.ok(card.includes("predictive_purchase_plan_v1"));
  assert.ok(!page.includes('from("shop_demand_events")') && !card.includes('from("shop_demand_events")'));
  assert.ok(page.includes("window.confirm"), "PO creation asks first");
});

test("migration is additive and locked down", () => {
  const sql = read("../supabase/migrations/20261219070000_predictive_purchase_planning_v1.sql");
  assert.ok(!/\bdrop\s+(table|column|function)\b/i.test(sql), "no drops");
  assert.ok(!/purchase_alert_candidates_v1|purchase_coach_v2\(/.test(sql.replace(/^--.*$/gm, "")), "V1 alerts untouched");
  assert.match(sql, /revoke all on table public\.shop_demand_events from public, anon, authenticated/);
  assert.match(sql, /quick_snack_price is null/);
  assert.match(sql, /status<>'VOID'/);
});

test("India calendar is added once per shop, only for the owner", async () => {
  const mem = new Map(); const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  let calls = 0; const seedFn = async () => { calls += 1; return { error: null }; };
  assert.equal(await ensureCalendarSeeded({ shopId: "s", isAdmin: false, seedFn, storage }), false);
  assert.equal(await ensureCalendarSeeded({ shopId: "s", isAdmin: true, seedFn, storage }), true);
  assert.equal(await ensureCalendarSeeded({ shopId: "s", isAdmin: true, seedFn, storage }), false, "not twice");
  assert.equal(calls, 1);
  assert.equal(await ensureCalendarSeeded({ shopId: "t", isAdmin: true, seedFn: async () => ({ error: { message: "x" } }), storage }), false);
  assert.equal(mem.has("wsp-demand-calendar-seeded-v1:t"), false, "failed seed retried next time");
});
