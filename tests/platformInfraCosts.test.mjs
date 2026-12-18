import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ALLOCATION_BASES, INFRA_COST_CATEGORIES, monthStartFromInput, summarizeShopCosts, validateInfraCostForm } from "../src/lib/platformInfraCosts.js";

const good = { month: "2026-11", shopId: "", category: "DATABASE", amount: "100.50", basis: "EQUAL" };

test("month input becomes the first day of the month, anything else is rejected", () => {
  assert.equal(monthStartFromInput("2026-11"), "2026-11-01");
  for (const bad of ["", "2026-13", "2026-00", "26-11", "2026-11-05", null, undefined]) assert.equal(monthStartFromInput(bad), "");
});

test("cost form validation", () => {
  assert.equal(validateInfraCostForm(good, "2026-12"), "");
  assert.match(validateInfraCostForm({ ...good, month: "" }, "2026-12"), /month/i);
  assert.match(validateInfraCostForm({ ...good, month: "2027-01" }, "2026-12"), /future/i);
  for (const amount of ["", "0", "-5", "abc"]) assert.match(validateInfraCostForm({ ...good, amount }, "2026-12"), /greater than zero/);
  assert.match(validateInfraCostForm({ ...good, amount: "10.555" }, "2026-12"), /two decimal/);
  assert.match(validateInfraCostForm({ ...good, category: "BOGUS" }, "2026-12"), /category/i);
  assert.match(validateInfraCostForm({ ...good, basis: "BOGUS" }, "2026-12"), /split/i);
  assert.equal(validateInfraCostForm({ ...good, shopId: "s1", basis: "BOGUS" }, "2026-12"), "", "basis is only needed for shared costs");
});

test("categories and bases match the database constraints", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261218220000_platform_infra_cost_tracking_v1.sql", import.meta.url), "utf8");
  for (const c of INFRA_COST_CATEGORIES) assert.ok(sql.includes(`'${c.value}'`), c.value);
  for (const b of ALLOCATION_BASES) assert.ok(sql.includes(`'${b.value}'`), b.value);
  assert.equal(INFRA_COST_CATEGORIES.length, 8);
  assert.equal(ALLOCATION_BASES.length, 4);
});

test("shop cost summary adds in whole paise", () => {
  const rows = [
    { plan_revenue: 999, direct_cost: 100, shared_cost: 460, total_cost: 560, margin: 439 },
    { plan_revenue: 0, direct_cost: 50.5, shared_cost: 210.01, total_cost: 260.51, margin: -260.51 },
  ];
  const s = summarizeShopCosts(rows);
  assert.equal(s.shops, 2); assert.equal(s.totalCost, 820.51); assert.equal(s.margin, 178.49); assert.equal(s.lossShops, 1);
  assert.equal(s.marginPct, 17.87);
  assert.equal(summarizeShopCosts([{ plan_revenue: 0, total_cost: 5, margin: -5 }]).marginPct, null);
  assert.equal(summarizeShopCosts(null).shops, 0);
});

test("the cost screen is reachable only through the platform-admin guard", () => {
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  const guarded = app.slice(app.indexOf("<RequirePlatformAdmin/>"));
  const guardEnd = guarded.indexOf("</Route>");
  assert.ok(guarded.slice(0, guardEnd).includes('path="platform-admin/infra-costs"'), "infra-costs route must be inside RequirePlatformAdmin");
  const nav = readFileSync(new URL("../src/config/navigation.js", import.meta.url), "utf8");
  assert.ok(!nav.includes("infra-costs"), "shop users must never see a menu entry for provider costs");
});
