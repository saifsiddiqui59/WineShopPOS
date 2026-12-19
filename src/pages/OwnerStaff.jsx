import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import PageHeader from "../components/ui/PageHeader";
import EmptyState from "../components/ui/EmptyState";
import SortableTable from "../components/ui/SortableTable";
import { indiaDateKey, indiaMonthStartKey } from "../lib/businessDate";

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

// F04: per-cashier performance (owner only). Data: owner_staff_performance_v1.
export default function OwnerStaff() {
  const [from, setFrom] = useState(indiaMonthStartKey());
  const [to, setTo] = useState(indiaDateKey());
  const [rows, setRows] = useState([]);
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.rpc("owner_staff_performance_v1", { p_from: from, p_to: to });
    setLoading(false);
    if (error) { setMsg("Unable to load staff performance. Check the dates and retry."); setRows([]); return; }
    setMsg(""); setRows(data || []);
  }, [from, to]);
  useEffect(() => { void load(); }, [load]);

  return <div>
    <PageHeader title="Staff Performance" subtitle="Sales, returns, voids and cash differences per cashier for the selected dates."/>
    <div className="filters-row" style={{ display: "flex", gap: 10, alignItems: "end", flexWrap: "wrap", marginBottom: 14 }}>
      <label>From<input type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)}/></label>
      <label>To<input type="date" value={to} min={from} max={indiaDateKey()} onChange={(e) => e.target.value && setTo(e.target.value)}/></label>
      <button type="button" className="secondary-button" onClick={load} disabled={loading}>{loading ? "Loading…" : "Refresh"}</button>
    </div>
    {msg ? <div className="purchase-message error" role="status">{msg}</div> : null}
    <section className="panel">
      {rows.length === 0 ? <EmptyState title="No staff activity" message="Nobody billed or closed a shift in these dates."/> :
      <div className="data-table-wrapper"><SortableTable className="data-table" resizeKey="owner-staff-performance-v1">
        <thead><tr><th>Cashier</th><th>Bills</th><th>Net sales</th><th>Avg bill</th><th>Returns</th><th>Discounts</th><th>Voids</th><th>Shifts</th><th>Cash difference</th><th>Largest difference</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.cashier_id} className={Math.abs(Number(r.worst_cash_difference)) >= 500 ? "row-loss" : ""}>
          <td>{r.full_name}{r.role ? <small className="muted-text"> · {r.role}</small> : null}</td>
          <td>{r.bills}</td>
          <td><strong>{money.format(r.net_sales)}</strong></td>
          <td>{money.format(r.avg_bill)}</td>
          <td>{money.format(r.returns_value)}</td>
          <td>{money.format(r.discounts)}</td>
          <td>{r.void_bills ? `${r.void_bills} · ${money.format(r.void_value)}` : "—"}</td>
          <td>{r.shifts_closed}</td>
          <td>{money.format(r.cash_difference)}</td>
          <td>{money.format(r.worst_cash_difference)}</td>
        </tr>)}</tbody>
      </SortableTable></div>}
    </section>
    <p className="muted-text">Net sales = bills (voids excluded) minus approved returns. Rows in red had a single shift cash difference of ₹500 or more.</p>
  </div>;
}
