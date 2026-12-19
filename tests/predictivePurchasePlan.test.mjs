import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { ensureCalendarSeeded, emailLink, noRecentSales, daysLeftText, draftPoArgs, filterItems, orderWhen, shortDate, supplierOrderHtml, supplierOrderText, supplierOrders, whatsappLink, nextDryDay, purchasePlanAlerts, rushLabel, suggestionText, addDays } from "../src/lib/purchasePlan.js";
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
  assert.equal(mem.has("wsp-demand-calendar-seeded-v3:t"), false, "failed seed retried next time");
});

test("supplier order carries a deliver-by date and flags slow stock", () => {
  const list = [
    { ...items[0], expected_arrival: "2027-01-06" },
    { ...items[1], expected_arrival: "2026-12-23" },
    { ...items[3], order_cases: 0, supplier_id: "s1", supplier_name: "Depot A", unit_cost: 900, expected_arrival: null },
  ];
  const [g] = supplierOrders(list, new Set(["a", "b", "d"]), { d: 1 });
  assert.equal(g.deliverBy, "2026-12-23", "earliest arrival wins");
  assert.equal(g.slowLines, 1);
  assert.ok(g.lines.find((l) => l.productId === "d").slow);
  assert.equal(draftPoArgs(g).args.p_expected_date, "2026-12-23");
  const text = supplierOrderText({ shopName: "My Shop", group: g, date: "2026-12-19" });
  assert.match(text, /Please deliver by 23 Dec 2026\./);
  assert.match(supplierOrderHtml({ shopName: "My Shop", group: g, date: "2026-12-19" }), /Please deliver by <strong>23 Dec 2026<\/strong>/);
  const [noDate] = supplierOrders([{ ...items[0] }], new Set(["a"]));
  assert.equal(noDate.deliverBy, null);
  assert.equal(draftPoArgs(noDate).args.p_expected_date, null);
  assert.match(supplierOrderText({ group: noDate }), /confirm availability and delivery date/);
});

test("next dry day lists products that run out before reopening", () => {
  const events = [
    { id: "f", event_type: "FESTIVAL", start_date: "2026-12-25", end_date: "2026-12-25" },
    { id: "d2", event_type: "DRY_DAY", title: "Republic Day", start_date: "2027-01-26", end_date: "2027-01-26", demand_level: "NORMAL" },
    { id: "d1", event_type: "DRY_DAY", title: "Election", start_date: "2026-12-28", end_date: "2026-12-29", demand_level: "HIGH" },
  ];
  const list = [
    { product_id: "x", product_name: "X", stockout_date: "2026-12-31" },
    { product_id: "y", product_name: "Y", stockout_date: "2027-01-01" },
    { product_id: "z", product_name: "Z", stockout_date: "2026-12-27" },
    { product_id: "w", product_name: "W", stockout_date: null },
  ];
  const r = nextDryDay(events, list, "2026-12-19");
  assert.equal(r.event.id, "d1");
  assert.equal(r.daysAway, 9);
  assert.deepEqual(r.atRisk.map((i) => i.product_id), ["z", "x"], "until 2 days after the last dry day");
  assert.equal(nextDryDay([], list, "2026-12-19"), null);
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.match(rushLabel("HIGH"), /Big rush/);
  assert.match(rushLabel(undefined), /Usual/);
});

test("planner alerts for the bell", () => {
  const plan = { generated_on: "2026-12-19",
    items: [{ product_name: "A", bucket: "ORDER_NOW" }, { product_name: "B", bucket: "ORDER_NOW" }, { product_name: "C", bucket: "ORDER_7D" }, { product_name: "D", bucket: "OK" }],
    owner_questions: [
      { id: "q1", title: "Christmas", days_away: 6, suggested_level: "HIGH", suggestion_ratio: 1.8, suggestion_title: "Christmas", suggestion_year: 2025 },
      { id: "q2", title: "Holi", days_away: 40 },
    ] };
  const a = purchasePlanAlerts(plan);
  assert.deepEqual(a.map((x) => x.severity), ["HIGH", "MEDIUM", "MEDIUM"]);
  assert.match(a[0].title, /Order today: 2 products/);
  assert.equal(a[0].detail, "A, B");
  assert.ok(a.every((x) => x.path === "/purchasing/planner" && x.id));
  assert.match(a[2].detail, /In 2025, Christmas sold 1\.8× a normal day\./);
  assert.deepEqual(purchasePlanAlerts(null), []);
  assert.equal(suggestionText({ title: "x" }), "");
});

test("V2 wiring and migration safety", () => {
  const page = read("../src/pages/PurchasePlanner.jsx");
  const card = read("../src/components/SmartPurchaseAssistant.jsx");
  const bell = read("../src/components/ShopAlertCenter.jsx");
  assert.ok(page.includes("purchase_forecast_accuracy_v2"));
  assert.ok(page.includes("p_id: eventForm.id || null"), "events can be edited");
  assert.ok(page.includes('params.get("add") === "dry"'));
  assert.ok(card.includes("/purchasing/planner?add=dry"));
  assert.ok(card.includes("suggested_level"));
  assert.ok(bell.includes("purchasePlanAlerts(plan.data)"));
  const sql = read("../supabase/migrations/20261219090000_predictive_purchase_planning_v2.sql");
  assert.ok(!/\bdrop\s+(table|column|function)\b/i.test(sql), "no drops");
  assert.ok(!/\bdelete\s+from\b/i.test(sql), "no deletes");
  assert.match(sql, /revoke all on table public\.purchase_forecast_snapshots from public, anon, authenticated/);
  assert.match(sql, /revoke all on function public\.purchase_plan_core_v2\(uuid,integer\) from public, anon, authenticated/);
  assert.match(sql, /rr\.status='APPROVED'/);
  assert.match(sql, /cron\.schedule\('wsp-purchase-forecast-snapshot','20 18 \* \* \*'/);
});

test("stock vs 14-day need: short filter and order-everything-short", async () => {
  const { filterItems: f, shortOrder, casesForShort } = await import("../src/lib/purchasePlan.js");
  const list = [
    { product_id: "a", bucket: "OK", short_14d: 30, units_per_case: 12, order_cases: 0 },
    { product_id: "b", bucket: "ORDER_NOW", short_14d: 60, units_per_case: 48, order_cases: 2 },
    { product_id: "c", bucket: "AVOID", short_14d: 0, units_per_case: 6, order_cases: 0 },
  ];
  assert.deepEqual(f(list, "SHORT", "").map((i) => i.product_id), ["a", "b"]);
  assert.equal(casesForShort(list[0]), 3, "30 short at 12/case = 3 cases");
  assert.equal(casesForShort(list[1]), 2, "keeps the plan's own suggestion when larger");
  const { selected, cases } = shortOrder(list);
  assert.deepEqual([...selected], ["a", "b"]);
  assert.deepEqual(cases, { a: 3, b: 2 });
  const page = read("../src/pages/PurchasePlanner.jsx");
  assert.ok(page.includes("Order everything short") && page.includes("summary.short_14d_cost"));
  const sql = read("../supabase/migrations/20261219110000_purchase_plan_need_vs_stock.sql");
  assert.ok(!/\bdrop\s+(table|column|function)\b/i.test(sql) && !/\bdelete\s+from\b/i.test(sql));
  assert.match(sql, /revoke all on function public\.purchase_plan_core_v2\(uuid,integer\) from public, anon, authenticated/);
});

test("owner purchase summary for WhatsApp", async () => {
  const { purchaseSummaryText } = await import("../src/lib/purchasePlan.js");
  const plan = { generated_on: "2026-12-19",
    summary: { stock_units: 2452, stock_value: 421498.36, need_14d_units: 4.9, short_14d_products: 1, short_14d_units: 60, short_14d_cost: 5100, budget_14d: 8160, blocked_value: 45000 },
    items: [{ product_name: "Fast 180", bucket: "ORDER_NOW", order_cases: 2, estimated_cost: 8160, supplier_name: "Depot A" }, { product_name: "X", bucket: "ORDER_7D" }],
    upcoming_events: [{ event_type: "DRY_DAY", title: "Republic Day", start_date: "2027-01-26", days_away: 38 }],
    owner_questions: [{ id: "q" }] };
  const t = purchaseSummaryText({ shopName: "My Shop", plan });
  assert.match(t, /WineShopPOS — Purchase Summary/);
  assert.match(t, /Stock today: 2,452 btl/);
  assert.match(t, /Short in 14 days: 1 product\(s\), 60 btl/);
  assert.match(t, /Order today: 1 · this week: 1/);
  assert.match(t, /• Fast 180: 2 case\(s\), .*8,160 from Depot A/);
  assert.match(t, /Next dry day: Republic Day, 26 Jan \(in 38 days\)/);
  assert.match(t, /Festival questions waiting for the owner: 1/);
  assert.ok(!t.includes("undefined"));
  const share = read("../src/pages/OwnerWhatsApp.jsx");
  assert.ok(share.includes("purchaseSummaryLines(plan)") && share.includes("predictive_purchase_plan_v1"));
  assert.ok(read("../src/pages/PurchasePlanner.jsx").includes("purchaseSummaryText({ shopName: profile?.shop_name, plan })"));
});

test("ticks and edited cases survive a refresh for the same plan date only", async () => {
  const { saveDraft, loadDraft } = await import("../src/lib/purchasePlan.js");
  const mem = new Map(); const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const items = [{ product_id: "a" }, { product_id: "b" }];
  saveDraft(storage, "shop", "2026-12-19", new Set(["a", "gone"]), { a: 3, b: "2", gone: 9, bad: -1 });
  const d = loadDraft(storage, "shop", "2026-12-19", items);
  assert.deepEqual([...d.selected], ["a"]);
  assert.deepEqual(d.cases, { a: 3, b: 2 });
  assert.equal(loadDraft(storage, "shop", "2026-12-20", items), null, "a new day starts fresh");
  assert.equal(loadDraft(storage, "other", "2026-12-19", items), null);
  const bell = read("../src/components/ShopAlertCenter.jsx");
  assert.match(bell, /PLAN_REFRESH_MS = 30 \* 60 \* 1000/);
  const sql = read("../supabase/migrations/20261219130000_purchase_plan_stockout_correction.sql");
  assert.ok(!/\bdrop\s+(table|column|function)\b/i.test(sql) && !/\bdelete\s+from\b/i.test(sql));
  assert.match(sql, /revoke all on function public\.purchase_plan_core_v2\(uuid,integer\) from public, anon, authenticated/);
});

test("payday week text follows what the engine learned", async () => {
  const { paydayText } = await import("../src/lib/purchasePlan.js");
  assert.match(paydayText({ payday_status: "LEARNED", payday_multiplier: 1.3 }), /30% more/);
  assert.match(paydayText({ payday_status: "NO_EFFECT", payday_multiplier: 1 }), /normal/);
  assert.match(paydayText({}), /still learning/);
});

test("payday and calendar migration is chained in CI and keeps the engine private", () => {
  const sql = fs.readFileSync("supabase/migrations/20261219150000_purchase_plan_payday_calendar.sql", "utf8");
  assert.match(sql, /revoke all on function public\.purchase_payday_uplift_v2\(uuid\) from public, anon, authenticated/);
  assert.match(sql, /revoke all on function public\.purchase_plan_core_v2\(uuid,integer\) from public, anon, authenticated/);
  for (const key of ["navratri", "ipl_league", "ipl_final", "anant_chaturdashi"]) assert.ok(sql.includes(`'${key}'`), key);
  const ci = fs.readFileSync(".github/workflows/wineshoppos-source-safety.yml", "utf8");
  assert.ok(ci.includes("20261219150000_purchase_plan_payday_calendar.sql") && ci.includes("purchasePaydayCalendarAssertions.sql"));
});

test("daily email setting text", async () => {
  const { dailyEmailText } = await import("../src/lib/purchasePlan.js");
  assert.match(dailyEmailText({ enabled: false }), /off/);
  assert.match(dailyEmailText({ enabled: true }), /9 AM/);
  assert.match(dailyEmailText({ enabled: true, last_date: "2026-12-20", last_status: "FAILED" }), /failed/);
});
