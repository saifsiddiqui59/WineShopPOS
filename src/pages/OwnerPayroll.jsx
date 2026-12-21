import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";
import PageHeader from "../components/ui/PageHeader";
import EmptyState from "../components/ui/EmptyState";
import {findUniqueActive} from "../lib/sakshFinance.mjs";
import {
  PAY_METHODS,
  PAY_METHOD_LABELS,
  currentIndiaMonth,
  emptyEmployeeForm,
  employeeFormFromRow,
  employeeSaveArgs,
  money,
  monthEnd,
  monthLabel,
  monthStart,
  payslipHtml,
  previousMonth,
  rateLabel,
  sheetTotals,
} from "../lib/payroll";

function friendly(error, fallback) {
  const text = String(error?.message || "");
  // Database messages written for people (see 20261219030000_payroll_v1.sql) are safe to show.
  if (/required|Enter|Choose|already paid|future|Void|not in this shop|must be positive|not found|Owner/i.test(text)) return text;
  return fallback;
}

export default function OwnerPayroll({sakshDraft=null}={}) {
  const { profile } = useAuth();
  const [month, setMonth] = useState(previousMonth(currentIndiaMonth()));
  const [rows, setRows] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [staffLogins, setStaffLogins] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [absences, setAbsences] = useState([]);
  const [advances, setAdvances] = useState([]);
  const [form, setForm] = useState(emptyEmployeeForm());
  const [showForm, setShowForm] = useState(false);
  const [absentDate, setAbsentDate] = useState("");
  const [advance, setAdvance] = useState({ amount: "", date: "", method: "CASH", note: "" });
  const [payMethod, setPayMethod] = useState({});
  const [message, setMessage] = useState({ ok: true, text: "" });
  const [busy, setBusy] = useState(false);
  const thisMonth = currentIndiaMonth();
  const importedDraft=useRef(null),runLock=useRef(false);

  const say = (ok, text) => setMessage({ ok, text });

  const loadSheet = useCallback(async () => {
    const start = monthStart(month);
    const [sheet, emps] = await Promise.all([
      supabase.rpc("payroll_month_v1", { p_month: start }),
      supabase.from("payroll_employees").select("*").order("full_name"),
    ]);
    if (sheet.error) say(false, friendly(sheet.error, "Unable to load payroll. Please retry."));
    setRows(sheet.data || []);
    setEmployees(emps.data || []);
  }, [month]);

  const loadDetails = useCallback(async () => {
    if (!selectedId) { setAbsences([]); setAdvances([]); return; }
    const [ab, adv] = await Promise.all([
      supabase.from("payroll_absences").select("id,absent_on,note").eq("employee_id", selectedId)
        .gte("absent_on", monthStart(month)).lte("absent_on", monthEnd(month)).order("absent_on"),
      supabase.from("payroll_advances").select("id,given_on,amount,payment_method,note,status").eq("employee_id", selectedId)
        .order("given_on", { ascending: false }).limit(20),
    ]);
    setAbsences(ab.data || []);
    setAdvances(adv.data || []);
  }, [selectedId, month]);

  useEffect(() => { loadSheet(); }, [loadSheet]);
  useEffect(() => { loadDetails(); }, [loadDetails]);
  useEffect(() => {
    // Optional: link an employee to an app login. If the list cannot be read, linking is just hidden.
    supabase.from("profiles").select("id,full_name,role").eq("active", true).order("full_name")
      .then(({ data }) => setStaffLogins(data || []));
  }, []);

  const totals = useMemo(() => sheetTotals(rows), [rows]);
  const selectedRow = rows.find((r) => r.employee_id === selectedId);
  const selectedEmployee = employees.find((e) => e.id === selectedId);
  const monthPaid = Boolean(selectedRow?.payment_id);

  function importDraft(){
    const d=sakshDraft?.data;
    if(!d||busy||importedDraft.current===sakshDraft.id)return;
    const employee=findUniqueActive(employees,d.employee,"full_name");
    if(!employee){say(false,"Choose one exact active employee name.");return;}
    if(!window.confirm("Load this reviewed payroll draft? No payment or attendance record will be created yet."))return;
    importedDraft.current=sakshDraft.id;
    setSelectedId(employee.id);setMonth(d.month||d.date.slice(0,7));
    if(d.kind==="absence")setAbsentDate(d.date);
    if(d.kind==="advance")setAdvance({amount:String(d.amount),date:d.date,method:d.method,note:""});
    if(d.kind==="salary")setPayMethod(old=>({...old,[employee.id]:d.method}));
    say(true,"SAKSH payroll draft loaded. Review the employee and date; use the existing payroll controls to record it.");
  }
  async function run(call, okText, fallback) {
    if(runLock.current)return false;
    runLock.current=true;setBusy(true); say(true, "");
    try{
      const { error } = await call();
      if (error) { say(false, friendly(error, fallback)+" Check payroll history before retrying."); return false; }
      say(true, okText);
      await Promise.all([loadSheet(), loadDetails()]);
      return true;
    }catch{say(false,"Outcome unknown. Check payroll history before retrying.");return false;}
    finally{runLock.current=false;setBusy(false);}
  }

  async function saveEmployee(event) {
    event.preventDefault();
    const { args, error } = employeeSaveArgs(form);
    if (error) return say(false, error);
    const ok = await run(() => supabase.rpc("payroll_save_employee_v1", args), form.id ? "Employee updated." : "Employee added.", "Unable to save the employee.");
    if (ok) { setForm(emptyEmployeeForm()); setShowForm(false); }
  }

  function pay(row) {
    const method = payMethod[row.employee_id] || "CASH";
    const text = `Pay ${row.full_name} ${money(row.net)} for ${monthLabel(month)} by ${PAY_METHOD_LABELS[method]}?` +
      (Number(row.advance_deduction) > 0 ? `\n${money(row.advance_deduction)} advance will be taken back.` : "") +
      "\nThis is recorded as a Salary expense." +
      (month === thisMonth ? `\n\nWarning: ${monthLabel(month)} is not over yet. The full month will be paid, including days still to come.` : "");
    if (!window.confirm(text)) return;
    run(() => supabase.rpc("payroll_pay_v1", { p_employee_id: row.employee_id, p_month: monthStart(month), p_payment_method: method }),
      `${row.full_name} paid ${money(row.net)}.`, "Unable to record the payment.");
  }

  function voidPayment(row) {
    const reason = window.prompt(`Void the ${monthLabel(month)} salary of ${row.full_name}? Its expense is voided too. Reason:`);
    if (!reason) return;
    run(() => supabase.rpc("payroll_void_payment_v1", { p_payment_id: row.payment_id, p_reason: reason }), "Payment voided.", "Unable to void the payment.");
  }

  function openPayslip(row) {
    const w = window.open("", "_blank", "width=620,height=760");
    if (!w) return say(false, "Allow pop-ups for this site to open the payslip.");
    w.document.open();
    w.document.write(payslipHtml({ shopName: profile?.shop_name, row, monthValue: month }));
    w.document.close();
  }

  function toggleAbsence(date, absent) {
    if (!date) return;
    if(sakshDraft&&!window.confirm("Confirm the attendance change for "+selectedEmployee?.full_name+" on "+date+"?"))return;
    run(() => supabase.rpc("payroll_set_absence_v1", { p_employee_id: selectedId, p_date: date, p_absent: absent, p_note: null }),
      absent ? `Marked absent on ${date}.` : `Absence on ${date} removed.`, "Unable to update attendance.")
      .then((ok) => { if (ok && absent) setAbsentDate(""); });
  }

  async function giveAdvance(event) {
    event.preventDefault();
    const amount = Number(advance.amount);
    if (!Number.isFinite(amount) || amount <= 0) return say(false, "Enter the advance amount.");
    if(sakshDraft&&!window.confirm("Record this salary advance for "+selectedEmployee?.full_name+"?"))return;
    const ok = await run(() => supabase.rpc("payroll_add_advance_v1", {
      p_employee_id: selectedId, p_amount: amount, p_given_on: advance.date || null, p_payment_method: advance.method, p_note: advance.note || null,
    }), `Advance of ${money(amount)} recorded.`, "Unable to record the advance.");
    if (ok) setAdvance({ amount: "", date: "", method: "CASH", note: "" });
  }

  function voidAdvance(item) {
    const reason = window.prompt(`Void the advance of ${money(item.amount)}? Reason:`);
    if (!reason) return;
    run(() => supabase.rpc("payroll_void_advance_v1", { p_advance_id: item.id, p_reason: reason }), "Advance voided.", "Unable to void the advance.");
  }

  return <div className="payroll-page">
    <PageHeader title="Payroll" subtitle="Staff salaries, absences and advances. Paid salary and advances are recorded as Salary expenses."/>
    {message.text ? <div className={message.ok ? "purchase-message" : "purchase-message error"} role="status">{message.text}</div> : null}

    {sakshDraft?.id&&importedDraft.current!==sakshDraft.id&&<div className="panel"><button type="button" className="primary-button" disabled={busy||!employees.length} onClick={importDraft}>Load reviewed payroll draft</button><p>No salary payment or attendance record is made by importing.</p></div>}
    <div className="payroll-toolbar">
      <label>Month<input type="month" value={month} max={thisMonth} onChange={(e) => e.target.value && setMonth(e.target.value)}/></label>
      <div className="payroll-totals">
        <span><small>Due</small><strong>{money(totals.dueNet)}</strong><small>{totals.dueCount} staff</small></span>
        <span><small>Paid</small><strong>{money(totals.paidNet)}</strong><small>{totals.paidCount} staff</small></span>
        <span><small>Advances recovered</small><strong>{money(totals.deduction)}</strong></span>
      </div>
      <button type="button" className="primary-button" onClick={() => { setForm(emptyEmployeeForm()); setShowForm(true); }}>+ Add employee</button>
    </div>

    {showForm ? <form className="panel payroll-form" onSubmit={saveEmployee}>
      <h3>{form.id ? "Edit employee" : "Add employee"}</h3>
      <div className="settings-fields">
        <label>Name<input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })}/></label>
        <label>Job<input value={form.jobTitle} placeholder="Counter, helper, delivery…" onChange={(e) => setForm({ ...form, jobTitle: e.target.value })}/></label>
        <label>Phone<input value={form.phone} inputMode="tel" onChange={(e) => setForm({ ...form, phone: e.target.value })}/></label>
        <label>Pay type<select value={form.payType} onChange={(e) => setForm({ ...form, payType: e.target.value })}>
          <option value="MONTHLY">Monthly salary</option><option value="DAILY">Daily wage</option></select></label>
        {form.payType === "MONTHLY"
          ? <label>Monthly salary (₹)<input type="number" min="0" step="0.01" required value={form.monthlySalary} onChange={(e) => setForm({ ...form, monthlySalary: e.target.value })}/></label>
          : <label>Daily wage (₹)<input type="number" min="0" step="0.01" required value={form.dailyWage} onChange={(e) => setForm({ ...form, dailyWage: e.target.value })}/></label>}
        <label>Joined on (optional)<input type="date" value={form.joinedOn} onChange={(e) => setForm({ ...form, joinedOn: e.target.value })}/></label>
        {staffLogins.length ? <label>App login (optional)<select value={form.profileId} onChange={(e) => setForm({ ...form, profileId: e.target.value })}>
          <option value="">No app login</option>{staffLogins.map((s) => <option key={s.id} value={s.id}>{s.full_name} · {s.role}</option>)}</select></label> : null}
        {form.id ? <label className="payroll-check"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })}/> Still working here</label> : null}
      </div>
      <p className="muted-text">Monthly salary is paid for the days employed minus absent days. Daily wage is paid for each day employed minus absent days.</p>
      <div className="button-row"><button className="primary-button" disabled={busy}>Save</button>
        <button type="button" className="secondary-button" onClick={() => setShowForm(false)}>Cancel</button></div>
    </form> : null}

    <section className="panel">
      <h3>{monthLabel(month)}</h3>
      {rows.length === 0 ? <EmptyState title="No staff yet" message="Add each employee once with their salary or daily wage. Then mark absences and pay them here every month."/> :
      <div className="table-wrap"><table className="data-table payroll-table">
        <thead><tr><th>Employee</th><th>Rate</th><th>Paid days</th><th>Gross</th><th>Advance cut</th><th>Net</th><th>Payment</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.employee_id} className={r.employee_id === selectedId ? "is-selected" : ""}>
          <td><button type="button" className="link-button" onClick={() => setSelectedId(r.employee_id === selectedId ? "" : r.employee_id)}>{r.full_name}</button>
            {r.job_title ? <small className="muted-text"> · {r.job_title}</small> : null}{r.active === false ? <small className="muted-text"> · left</small> : null}</td>
          <td>{rateLabel(r)}</td>
          <td>{r.payable_days} / {r.eligible_days}{r.absent_days ? <small className="muted-text"> ({r.absent_days} absent)</small> : null}</td>
          <td>{money(r.gross)}</td>
          <td>{Number(r.advance_deduction) > 0 ? money(r.advance_deduction) : "—"}</td>
          <td><strong>{money(r.net)}</strong></td>
          <td>{r.payment_id
            ? <span className="payroll-paid">Paid {r.paid_on} · {PAY_METHOD_LABELS[r.payment_method] || r.payment_method}
                <button type="button" className="link-button" onClick={() => openPayslip(r)}>Payslip</button>
                <button type="button" className="link-button danger" onClick={() => voidPayment(r)}>Void</button></span>
            : <span className="payroll-pay"><select aria-label={`Payment method for ${r.full_name}`} value={payMethod[r.employee_id] || "CASH"}
                onChange={(e) => setPayMethod({ ...payMethod, [r.employee_id]: e.target.value })}>
                {PAY_METHODS.map((m) => <option key={m} value={m}>{PAY_METHOD_LABELS[m]}</option>)}</select>
                <button type="button" className="primary-button" disabled={busy} onClick={() => pay(r)}>Pay</button>
                <button type="button" className="link-button" onClick={() => openPayslip(r)}>Preview</button></span>}</td>
        </tr>)}</tbody>
      </table></div>}
      <p className="muted-text">Click a name to mark absences, give an advance or edit the employee.</p>
    </section>

    {selectedId && selectedEmployee ? <div className="settings-grid payroll-detail">
      <section className="panel">
        <div className="section-row"><h3>{selectedEmployee.full_name} · absences in {monthLabel(month)}</h3>
          <button type="button" className="secondary-button" onClick={() => { setForm(employeeFormFromRow(selectedEmployee)); setShowForm(true); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Edit employee</button></div>
        {monthPaid ? <p className="muted-text">This month is paid. Void the payment to change attendance.</p> :
          <div className="button-row"><input type="date" aria-label="Absent date" value={absentDate} min={monthStart(month)} max={monthEnd(month)} onChange={(e) => setAbsentDate(e.target.value)}/>
            <button type="button" className="primary-button" disabled={busy || !absentDate} onClick={() => toggleAbsence(absentDate, true)}>Mark absent</button></div>}
        {absences.length === 0 ? <p className="muted-text">No absences this month. Full month is paid.</p> :
          <ul className="payroll-list">{absences.map((a) => <li key={a.id}><span>{a.absent_on}</span>
            {!monthPaid ? <button type="button" className="link-button" onClick={() => toggleAbsence(a.absent_on, false)}>Remove</button> : null}</li>)}</ul>}
      </section>
      <section className="panel">
        <h3>Advances{selectedRow && Number(selectedRow.outstanding_advance) > 0 ? ` · ${money(selectedRow.outstanding_advance)} still owed` : ""}</h3>
        <form className="payroll-advance-form" onSubmit={giveAdvance}>
          <input type="number" min="1" step="0.01" placeholder="Amount ₹" aria-label="Advance amount" value={advance.amount} onChange={(e) => setAdvance({ ...advance, amount: e.target.value })}/>
          <input type="date" aria-label="Given on" value={advance.date} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setAdvance({ ...advance, date: e.target.value })}/>
          <select aria-label="Paid by" value={advance.method} onChange={(e) => setAdvance({ ...advance, method: e.target.value })}>
            {PAY_METHODS.map((m) => <option key={m} value={m}>{PAY_METHOD_LABELS[m]}</option>)}</select>
          <input placeholder="Note" aria-label="Note" value={advance.note} onChange={(e) => setAdvance({ ...advance, note: e.target.value })}/>
          <button className="primary-button" disabled={busy}>Give advance</button>
        </form>
        <p className="muted-text">An advance is a Salary expense on the day it is given and is taken back from the next salary paid.</p>
        {advances.length ? <ul className="payroll-list">{advances.map((a) => <li key={a.id} className={a.status === "VOID" ? "is-void" : ""}>
          <span>{a.given_on} · {money(a.amount)} · {PAY_METHOD_LABELS[a.payment_method] || a.payment_method}{a.note ? ` · ${a.note}` : ""}{a.status === "VOID" ? " · voided" : ""}</span>
          {a.status === "ACTIVE" ? <button type="button" className="link-button" onClick={() => voidAdvance(a)}>Void</button> : null}</li>)}</ul> : null}
      </section>
    </div> : null}
  </div>;
}
