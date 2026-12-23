import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildShopAlerts, unseenAlerts, pruneSeen, filterDemoStockNotifications } from "../src/lib/shopAlerts.js";

const exc = [
  { exception_type: "CASH_VARIANCE", summary: "Shift cash difference 2845.00", severity: "HIGH", entity_id: "s1" },
  { exception_type: "VOID", summary: "small", severity: "MEDIUM", entity_id: "s2" },
];
const rec = [
  { priority: "HIGH", recommendation_type: "REORDER", title: "Stockout risk: Old Monk", message: "Stock 1", action_path: "/inventory/intelligence" },
  { priority: "HIGH", recommendation_type: "CASH_VARIANCE", title: "Shift variance requires review", message: "dup", action_path: "/owner/exceptions" },
  { priority: "MEDIUM", recommendation_type: "INVENTORY_HEALTH", title: "DEAD: X", message: "m" },
];

test("only HIGH items become alerts; cash variance is not counted twice", () => {
  const a = buildShopAlerts(rec, exc);
  assert.deepEqual(a.map((x) => x.title), ["CASH VARIANCE", "Stockout risk: Old Monk"]);
  assert.equal(a[0].path, "/owner/exceptions");
  assert.equal(a[1].path, "/inventory/intelligence");
});

test("seen alerts stop counting, new ones count, and the seen list is pruned", () => {
  const a = buildShopAlerts(rec, exc);
  assert.equal(unseenAlerts(a, [a[0].id]).length, 1);
  assert.deepEqual(pruneSeen([a[0].id, "gone"], a), [a[0].id]);
  assert.deepEqual(buildShopAlerts(null, undefined), []);
});

test("bell is owner-only and placed in the top bar", () => {
  const comp = fs.readFileSync(new URL("../src/components/ShopAlertCenter.jsx", import.meta.url), "utf8");
  assert.match(comp, /const isAdmin = profile\?\.role === "ADMIN";/);
  assert.match(comp, /if \(!isAdmin\) return null;/);
  assert.match(comp, /rpc\("loss_control_exceptions_v3", \{ p_days: 7 \}\)/);
  assert.match(fs.readFileSync(new URL("../src/components/Layout.jsx", import.meta.url), "utf8"), /<div className="topbar-actions">[^\n]*<ShopAlertCenter\/><PurchaseAlertCenter\/>/);
});


test("only the isolated DEV demo hides stock adjustment notifications; other alerts and records remain",()=>{
  const demo="7f418260-fa26-4f90-8462-1a4672fdcd7d";
  const rows=[{exception_type:"STOCK_ADJUSTMENT",severity:"HIGH",entity_id:"seed",summary:"Stock adjustment 100"},{exception_type:"CASH_VARIANCE",severity:"HIGH",entity_id:"cash",summary:"Cash difference"},{exception_type:"REFUND",severity:"HIGH",entity_id:"refund",summary:"Refund"}];
  assert.deepEqual(filterDemoStockNotifications(rows,{isDev:true,shopId:demo}),rows.slice(1));
  assert.deepEqual(filterDemoStockNotifications(rows,{isDev:false,shopId:demo}),rows);
  assert.deepEqual(filterDemoStockNotifications(rows,{isDev:true,shopId:"ordinary-dev"}),rows);
  assert.equal(rows.length,3);
  assert.deepEqual(buildShopAlerts([],filterDemoStockNotifications(rows,{isDev:true,shopId:demo})).map(a=>a.title),["CASH VARIANCE","REFUND"]);
});
