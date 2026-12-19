import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import PageHeader from "../components/ui/PageHeader";
import EmptyState from "../components/ui/EmptyState";
import { indiaDateKey, indiaMonthStartKey } from "../lib/businessDate";
import { registerCsv, registerTotals } from "../lib/exciseRegister";

// Maharashtra FL/BR-II (beer shop) brand- and pack-wise stock register, from the stock ledger.
export default function ExciseRegister() {
  const [from, setFrom] = useState(indiaMonthStartKey());
  const [to, setTo] = useState(indiaDateKey());
  const [daily, setDaily] = useState(false);
  const [rows, setRows] = useState([]);
  const [profile, setProfile] = useState(null);
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.rpc("excise_stock_register_v1", { p_from: from, p_to: to, p_daily: daily });
    setLoading(false);
    if (error) { setMsg("Unable to build the register. Check the dates and retry."); setRows([]); return; }
    setMsg(""); setRows(data || []);
  }, [from, to, daily]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    supabase.from("compliance_profiles").select("license_number,license_type,state_name,excise_registration_number").maybeSingle()
      .then(({ data }) => setProfile(data || null));
  }, []);

  const totals = useMemo(() => registerTotals(rows), [rows]);
  function downloadCsv() {
    const blob = new Blob(["\ufeff" + registerCsv(rows, daily)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `excise-register-${daily ? "daily" : "summary"}-${from}-to-${to}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return <div className="excise-register">
    <PageHeader title="Excise Stock Register" subtitle="Maharashtra FL/BR-II beer shop · brand- and pack-wise account in bottles and bulk litres, from your stock records."/>
    <div className="excise-licence">
      <strong>{profile?.license_type || "FL/BR-II"} · Licence {profile?.license_number || "— (add it in Liquor Compliance)"}</strong>
      <span>{profile?.state_name || "Maharashtra"} · Period {from} to {to}</span>
    </div>
    <div className="excise-controls no-print">
      <label>From<input type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)}/></label>
      <label>To<input type="date" value={to} min={from} max={indiaDateKey()} onChange={(e) => e.target.value && setTo(e.target.value)}/></label>
      <div className="segmented-control" role="group" aria-label="Register view">
        <button type="button" className={!daily ? "is-active" : ""} aria-pressed={!daily} onClick={() => setDaily(false)}>Summary</button>
        <button type="button" className={daily ? "is-active" : ""} aria-pressed={daily} onClick={() => setDaily(true)}>Day by day</button>
      </div>
      <button type="button" className="secondary-button" onClick={downloadCsv} disabled={!rows.length}>Download CSV</button>
      <button type="button" className="primary-button" onClick={() => window.print()} disabled={!rows.length}>Print</button>
      {loading ? <span className="muted-text">Loading…</span> : null}
    </div>
    {msg ? <div className="purchase-message error" role="status">{msg}</div> : null}
    <section className="panel">
      {rows.length === 0 ? <EmptyState title="Nothing to show" message="No products or stock movements in these dates."/> :
      <div className="table-wrap"><table className="data-table excise-table">
        <thead><tr>{daily ? <th>Date</th> : null}<th>Brand</th><th>Product</th><th>Size</th><th>Opening</th><th>Receipts</th><th>Sales</th><th>Other</th><th>Closing</th><th>Receipt TP / invoice</th><th>Sales (bulk L)</th><th>Closing (bulk L)</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={`${r.business_date || "all"}-${r.product_id}`}>
          {daily ? <td>{r.business_date}</td> : null}
          <td>{r.brand || "—"}</td><td>{r.product_name}</td><td>{r.size_ml ? `${r.size_ml} ml` : "—"}</td>
          <td>{r.opening}</td><td>{r.receipts}</td><td>{r.sales}</td><td>{r.other}</td><td><strong>{r.closing}</strong></td>
          <td>{r.receipt_refs || "—"}</td><td>{Number(r.sales_bulk_litres).toFixed(3)}</td><td>{Number(r.closing_bulk_litres).toFixed(3)}</td>
        </tr>)}</tbody>
        {!daily ? <tfoot><tr><td colSpan={3}><strong>Total</strong></td><td>{totals.opening}</td><td>{totals.receipts}</td><td>{totals.sales}</td><td>{totals.other}</td><td><strong>{totals.closing}</strong></td><td></td><td>{totals.salesLitres.toFixed(3)}</td><td>{totals.closingLitres.toFixed(3)}</td></tr></tfoot> : null}
      </table></div>}
    </section>
    <p className="muted-text">Opening + Receipts − Sales + Other = Closing. "Other" is every non-purchase, non-sale change (customer returns, breakage or count adjustments, transfers). Receipts show your purchase invoice numbers; enter the transport pass (TP) number as the invoice number to have it printed here. Please confirm the exact layout with your excise inspector before relying on it for filing.</p>
    <div className="excise-sign print-only"><span>Licensee signature</span><span>Date</span></div>
  </div>;
}
