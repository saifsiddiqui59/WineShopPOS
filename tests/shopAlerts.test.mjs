import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildShopAlerts, unseenAlerts, pruneSeen } from "../src/lib/shopAlerts.js";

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
  assert.match(fs.readFileSync(new URL("../src/components/Layout.jsx", import.meta.url), "utf8"), /<div className="topbar-actions"><ShopAlertCenter\/><PurchaseAlertCenter\/>/);
});
