import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");
test("Staff tab is owner-only and calls the report with its real arguments", () => {
  assert.match(read("../src/config/navigation.js"), /\{ path: "\/operations\/staff", label: "Staff", roles: \["ADMIN"\][^}]*\}/);
  const app = read("../src/App.jsx");
  const adminGate = app.indexOf('<Route element={<RequireRole roles={["ADMIN"]}/>}>', app.indexOf('<Route path="operations" element='));
  assert.match(app.slice(adminGate, app.indexOf("</Route>", adminGate)), /<Route path="staff" element=\{<OwnerStaff\/>\}\/>/);
  const page = read("../src/pages/OwnerStaff.jsx");
  assert.match(page, /rpc\("owner_staff_performance_v1", \{ p_from: from, p_to: to \}\)/);
  const sql = read("../supabase/migrations/20261219070000_owner_staff_performance_v1.sql");
  assert.match(sql, /owner_staff_performance_v1\(p_from date, p_to date\)/);
  for (const col of ["net_sales", "avg_bill", "returns_value", "discounts", "void_bills", "void_value", "shifts_closed", "cash_difference", "worst_cash_difference"]) assert.ok(page.includes(`r.${col}`) && sql.includes(col), col);
});
