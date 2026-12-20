import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { employeeSaveArgs, emptyEmployeeForm, monthEnd, monthStart, payslipHtml, sheetTotals, currentIndiaMonth, employeeFormFromRow } from "../src/lib/payroll.js";
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");

test("month helpers", () => {
  assert.equal(monthStart("2026-11"), "2026-11-01");
  assert.equal(monthEnd("2026-11"), "2026-11-30");
  assert.equal(monthEnd("2028-02"), "2028-02-29");
  assert.equal(monthStart("junk"), "");
  assert.equal(currentIndiaMonth(new Date("2026-11-30T19:00:00Z")), "2026-12", "India is already in December");
});

test("employee form validation and arguments", () => {
  assert.match(employeeSaveArgs({ ...emptyEmployeeForm(), fullName: " " }).error, /name/);
  assert.match(employeeSaveArgs({ ...emptyEmployeeForm(), fullName: "Ravi" }).error, /monthly salary/);
  assert.match(employeeSaveArgs({ ...emptyEmployeeForm(), fullName: "Ravi", payType: "DAILY" }).error, /daily wage/);
  const m = employeeSaveArgs({ ...emptyEmployeeForm(), fullName: " Ravi ", monthlySalary: "30000", dailyWage: "9" }).args;
  assert.deepEqual([m.p_full_name, m.p_pay_type, m.p_monthly_salary, m.p_daily_wage, m.p_id, m.p_profile_id], ["Ravi", "MONTHLY", 30000, null, null, null]);
  const d = employeeSaveArgs({ ...emptyEmployeeForm(), fullName: "Sita", payType: "DAILY", dailyWage: "500", joinedOn: "2026-11-11" }).args;
  assert.deepEqual([d.p_pay_type, d.p_monthly_salary, d.p_daily_wage, d.p_joined_on], ["DAILY", null, 500, "2026-11-11"]);
  const back = employeeFormFromRow({ id: "x", full_name: "A", pay_type: "DAILY", daily_wage: 400, active: false });
  assert.equal(back.dailyWage, 400); assert.equal(back.active, false);
});

test("sheet totals split paid and due", () => {
  const t = sheetTotals([{ net: 100, gross: 150, advance_deduction: 50, payment_id: "p" }, { net: 70, gross: 70, advance_deduction: 0 }]);
  assert.deepEqual([t.paidNet, t.dueNet, t.deduction, t.paidCount, t.dueCount], [100, 70, 50, 1, 1]);
});

test("payslip escapes every value and shows the figures", () => {
  const html = payslipHtml({ shopName: "<b>Shop</b>", monthValue: "2026-11", row: { full_name: "<script>x</script>", pay_type: "MONTHLY", rate: 30000, days_in_month: 30, eligible_days: 30, absent_days: 2, payable_days: 28, gross: 28000, advance_deduction: 5000, net: 23000, payment_id: "p", paid_on: "2026-12-01", payment_method: "UPI", outstanding_advance: 0 } });
  assert.ok(!html.includes("<script>x"), "name not escaped");
  assert.ok(!html.includes("<b>Shop"), "shop not escaped");
  assert.match(html, /23,000/); assert.match(html, /November 2026/); assert.match(html, /UPI/);
});

test("payroll page is an owner-only tab under Day & Staff", () => {
  const app = read("../src/App.jsx");
  const opsStart = app.indexOf('<Route path="operations" element=');
  const adminGate = app.indexOf('<Route element={<RequireRole roles={["ADMIN"]}/>}>', opsStart);
  const gateBlock = app.slice(adminGate, app.indexOf("</Route>", adminGate));
  assert.ok(opsStart > 0 && adminGate > opsStart, "Day & Staff must have an ADMIN-only gate");
  assert.match(gateBlock, /<Route path="payroll" element=\{<OwnerPayroll\/>\}\/>/);
  assert.match(app, /<Route path="payroll" element=\{<Navigate to="\/operations\/payroll" replace\/>\}\/>/);
  assert.match(read("../src/config/navigation.js"), /\{ path: "\/operations\/payroll", label: "Payroll", roles: \["ADMIN"\][^}]*\}/);
});

test("page calls the payroll functions with their real argument names", () => {
  const page = read("../src/pages/OwnerPayroll.jsx");
  const sql = read("../supabase/migrations/20261219030000_payroll_v1.sql");
  for (const [fn, args] of [
    ["payroll_month_v1", ["p_month"]],
    ["payroll_pay_v1", ["p_employee_id", "p_month", "p_payment_method"]],
    ["payroll_void_payment_v1", ["p_payment_id", "p_reason"]],
    ["payroll_set_absence_v1", ["p_employee_id", "p_date", "p_absent", "p_note"]],
    ["payroll_add_advance_v1", ["p_employee_id", "p_amount", "p_given_on", "p_payment_method", "p_note"]],
    ["payroll_void_advance_v1", ["p_advance_id", "p_reason"]],
    ["payroll_save_employee_v1", []],
  ]) {
    assert.ok(page.includes(`"${fn}"`), `${fn} not called`);
    const def = sql.slice(sql.indexOf(`function public.${fn}(`), sql.indexOf(")", sql.indexOf(`function public.${fn}(`) + 30) + 200);
    for (const a of args) assert.ok(def.includes(a), `${fn} has no ${a}`);
  }
  const helper = read("../src/lib/payroll.js");
  for (const a of ["p_id", "p_full_name", "p_pay_type", "p_monthly_salary", "p_daily_wage", "p_phone", "p_job_title", "p_joined_on", "p_profile_id", "p_active"]) {
    assert.ok(helper.includes(a) && sql.includes(a), `save arg ${a}`);
  }
});

test("payroll opens on last month and warns before paying a month that is not over", async () => {
  const { previousMonth } = await import("../src/lib/payroll.js");
  assert.equal(previousMonth("2026-12"), "2026-11");
  assert.equal(previousMonth("2027-01"), "2026-12");
  const page = read("../src/pages/OwnerPayroll.jsx");
  assert.match(page, /useState\(previousMonth\(currentIndiaMonth\(\)\)\)/);
  assert.match(page, /month === thisMonth \? `\\n\\nWarning:/);
});
