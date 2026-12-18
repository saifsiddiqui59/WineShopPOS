// Payroll helpers (pure, no network). The money maths lives in the database (payroll_calc_v1);
// these only format, pick defaults and build the printable payslip.

export const PAY_METHODS = Object.freeze(["CASH", "UPI", "BANK_TRANSFER", "CHEQUE", "CARD", "OTHER"]);
export const PAY_METHOD_LABELS = Object.freeze({
  CASH: "Cash", UPI: "UPI", BANK_TRANSFER: "Bank transfer", CHEQUE: "Cheque", CARD: "Card", OTHER: "Other",
});

const rupee = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
export function money(value) {
  const n = Number(value);
  return rupee.format(Number.isFinite(n) ? n : 0);
}

// "2026-11" -> "2026-11-01" (first day, what the database expects)
export function monthStart(monthValue) {
  const m = String(monthValue || "").match(/^(\d{4})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-01` : "";
}

// Current month in India, as "YYYY-MM" for <input type="month">
export function currentIndiaMonth(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit" }).formatToParts(now);
  const get = (t) => parts.find((p) => p.type === t)?.value;
  return `${get("year")}-${get("month")}`;
}

// The month before, as "YYYY-MM". Payroll opens on last month: salaries are paid after the month ends.
export function previousMonth(monthValue) {
  const start = monthStart(monthValue);
  if (!start) return "";
  const [y, m] = start.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

export function monthLabel(monthValue) {
  const start = monthStart(monthValue);
  if (!start) return "";
  const [y, m] = start.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
}

// Last day of the month as "YYYY-MM-DD" (for date input limits)
export function monthEnd(monthValue) {
  const start = monthStart(monthValue);
  if (!start) return "";
  const [y, m] = start.split("-").map(Number);
  const d = new Date(Date.UTC(y, m, 0));
  return d.toISOString().slice(0, 10);
}

export function rateLabel(row) {
  if (!row) return "";
  return row.pay_type === "DAILY" ? `${money(row.rate)} / day` : `${money(row.rate)} / month`;
}

export function emptyEmployeeForm() {
  return { id: null, fullName: "", phone: "", jobTitle: "", payType: "MONTHLY", monthlySalary: "", dailyWage: "", joinedOn: "", profileId: "", active: true };
}

export function employeeFormFromRow(row) {
  return {
    id: row.id,
    fullName: row.full_name || "",
    phone: row.phone || "",
    jobTitle: row.job_title || "",
    payType: row.pay_type || "MONTHLY",
    monthlySalary: row.monthly_salary ?? "",
    dailyWage: row.daily_wage ?? "",
    joinedOn: row.joined_on || "",
    profileId: row.profile_id || "",
    active: row.active !== false,
  };
}

// Arguments for payroll_save_employee_v1. Returns { error } when the form is not usable.
export function employeeSaveArgs(form) {
  const name = String(form.fullName || "").trim();
  if (!name) return { error: "Enter the employee's name." };
  const monthly = form.payType === "MONTHLY";
  const amount = Number(monthly ? form.monthlySalary : form.dailyWage);
  if (String(monthly ? form.monthlySalary : form.dailyWage).trim() === "" || !Number.isFinite(amount) || amount < 0) {
    return { error: monthly ? "Enter the monthly salary." : "Enter the daily wage." };
  }
  return {
    args: {
      p_id: form.id || null,
      p_full_name: name,
      p_pay_type: monthly ? "MONTHLY" : "DAILY",
      p_monthly_salary: monthly ? amount : null,
      p_daily_wage: monthly ? null : amount,
      p_phone: String(form.phone || "").trim() || null,
      p_job_title: String(form.jobTitle || "").trim() || null,
      p_joined_on: form.joinedOn || null,
      p_profile_id: form.profileId || null,
      p_active: form.active !== false,
    },
  };
}

export function sheetTotals(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const sum = (key, only) => list.filter(only || (() => true)).reduce((s, r) => s + (Number(r[key]) || 0), 0);
  return {
    gross: sum("gross"),
    deduction: sum("advance_deduction"),
    net: sum("net"),
    paidNet: sum("net", (r) => r.payment_id),
    dueNet: sum("net", (r) => !r.payment_id),
    paidCount: list.filter((r) => r.payment_id).length,
    dueCount: list.filter((r) => !r.payment_id).length,
  };
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// A self-contained printable payslip. Every value is escaped.
export function payslipHtml({ shopName, row, monthValue }) {
  const lines = [
    ["Pay type", row.pay_type === "DAILY" ? "Daily wage" : "Monthly salary"],
    ["Rate", rateLabel(row)],
    ["Days in month", row.days_in_month],
    ["Days employed", row.eligible_days],
    ["Absent days", row.absent_days],
    ["Paid days", row.payable_days],
  ];
  const money_rows = [
    ["Gross salary", money(row.gross)],
    ["Less: advance recovered", money(row.advance_deduction)],
  ];
  const paid = row.payment_id
    ? `Paid on ${esc(row.paid_on)} by ${esc(PAY_METHOD_LABELS[row.payment_method] || row.payment_method)}`
    : "Not paid yet";
  return `<!doctype html><html><head><meta charset="utf-8"><title>Payslip ${esc(row.full_name)} ${esc(monthLabel(monthValue))}</title>
<style>body{font-family:system-ui,Segoe UI,Arial,sans-serif;color:#241a1c;max-width:560px;margin:24px auto;padding:0 16px}
h1{font-size:20px;margin:0}h2{font-size:15px;margin:4px 0 18px;color:#68575b;font-weight:600}
table{width:100%;border-collapse:collapse;margin:10px 0}td{padding:7px 4px;border-bottom:1px solid #e6dccf}td:last-child{text-align:right}
.net td{font-size:18px;font-weight:800;border-top:2px solid #241a1c;border-bottom:0}.meta{color:#68575b;font-size:13px}
.sign{display:flex;justify-content:space-between;margin-top:48px;font-size:13px;color:#68575b}@media print{button{display:none}}</style></head><body>
<h1>${esc(shopName || "WineShop")}</h1><h2>Payslip · ${esc(monthLabel(monthValue))}</h2>
<p><strong>${esc(row.full_name)}</strong>${row.job_title ? ` · ${esc(row.job_title)}` : ""}${row.phone ? `<br><span class="meta">${esc(row.phone)}</span>` : ""}</p>
<table>${lines.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join("")}</table>
<table>${money_rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join("")}
<tr class="net"><td>Net paid</td><td>${esc(money(row.net))}</td></tr></table>
<p class="meta">${paid}${Number(row.outstanding_advance) > 0 ? ` · Advance still owed: ${esc(money(row.outstanding_advance))}` : ""}</p>
<div class="sign"><span>Employee signature</span><span>Owner signature</span></div>
<p><button onclick="window.print()">Print</button></p></body></html>`;
}
