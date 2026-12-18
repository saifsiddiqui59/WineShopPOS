import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { indiaDateKey } from "../lib/businessDate";
import { ALLOCATION_BASES, INFRA_COST_CATEGORIES, monthStartFromInput, summarizeShopCosts, validateInfraCostForm } from "../lib/platformInfraCosts";

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const card = { background: "#0b0b0d", border: "1px solid #27272a", color: "#f8fafc", borderRadius: 16, padding: 20, boxShadow: "0 10px 30px rgba(0,0,0,.22)" };
const labelStyle = { display: "grid", gap: 6, marginBottom: 13, color: "#cbd5e1", fontSize: 13, fontWeight: 700 };
const controlStyle = { width: "100%", background: "#050608", color: "#fff", border: "1px solid #334155", borderRadius: 9, padding: "10px 11px" };
const cell = { padding: "8px 10px", borderBottom: "1px solid #27272a", textAlign: "left", whiteSpace: "nowrap" };
const num = { ...cell, textAlign: "right" };

export default function PlatformInfraCosts() {
  const navigate = useNavigate();
  const currentMonth = indiaDateKey().slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const [rows, setRows] = useState([]);
  const [entries, setEntries] = useState([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ month: currentMonth, shopId: "", category: "DATABASE", amount: "", basis: "EQUAL", description: "", vendorReference: "" });

  const load = useCallback(async () => {
    const start = monthStartFromInput(month);
    if (!start) return;
    const [report, list] = await Promise.all([
      supabase.rpc("platform_infra_cost_by_shop_v1", { p_from_month: start, p_to_month: start }),
      supabase.rpc("platform_infra_cost_entries_v1", { p_month: start }),
    ]);
    if (report.error || list.error) {
      setRows([]); setEntries([]);
      setMessage("Unable to load infrastructure costs. Check that you are signed in as a platform admin.");
      return;
    }
    setRows(Array.isArray(report.data) ? report.data : []);
    setEntries(Array.isArray(list.data) ? list.data : []);
  }, [month]);
  useEffect(() => { void load(); }, [load]);

  const totals = useMemo(() => summarizeShopCosts(rows), [rows]);

  async function addCost(event) {
    event.preventDefault();
    const problem = validateInfraCostForm(form, currentMonth);
    if (problem) { setMessage(problem); return; }
    setBusy(true); setMessage("");
    const { error } = await supabase.rpc("platform_infra_cost_add_v1", {
      p_cost_month: monthStartFromInput(form.month),
      p_shop_id: form.shopId || null,
      p_category: form.category,
      p_amount: Number(form.amount),
      p_description: form.description.trim() || null,
      p_allocation_basis: form.shopId ? "EQUAL" : form.basis,
      p_vendor_reference: form.vendorReference.trim() || null,
    });
    setBusy(false);
    if (error) { setMessage("The cost could not be saved. Check the details and try again."); return; }
    setMessage("Cost saved.");
    setForm((f) => ({ ...f, amount: "", description: "", vendorReference: "" }));
    if (form.month === month) await load(); else setMonth(form.month);
  }

  async function voidEntry(entry) {
    const reason = window.prompt(`Why is this ${money.format(entry.amount)} entry wrong? It will be marked void, not deleted.`);
    if (!reason || reason.trim().length < 3) return;
    setBusy(true); setMessage("");
    const { error } = await supabase.rpc("platform_infra_cost_void_v1", { p_id: entry.id, p_reason: reason.trim() });
    setBusy(false);
    setMessage(error ? "The entry could not be voided." : "Entry voided.");
    await load();
  }

  return (
    <div className="wsp-platform-control-page" style={{ padding: 24, maxWidth: 1280, margin: "0 auto", color: "#f8fafc", background: "#050608", minHeight: "100vh" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
        <button type="button" className="secondary-button" onClick={() => navigate("/platform-admin")}>← Back to Platform Control</button>
        <span style={{ color: "#94a3b8", fontSize: 12 }}>Provider only</span>
      </div>
      <h1 style={{ margin: "0 0 6px" }}>Infrastructure cost per shop</h1>
      <p style={{ color: "#94a3b8", marginTop: 0 }}>
        Record what you pay for the platform each month. Costs for one shop go straight to it; shared costs are split between shops by the basis you choose.
        Plan revenue uses each shop's current plan price while its subscription is active.
      </p>

      <div style={{ display: "flex", gap: 12, alignItems: "end", flexWrap: "wrap", margin: "16px 0" }}>
        <label style={{ ...labelStyle, marginBottom: 0 }}>Month<input type="month" max={currentMonth} value={month} onChange={(e) => setMonth(e.target.value)} style={controlStyle}/></label>
        <button type="button" className="secondary-button" onClick={load}>Refresh</button>
      </div>

      {message ? <div className="purchase-message" role="status" style={{ marginBottom: 16 }}>{message}</div> : null}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12, marginBottom: 16 }}>
        <div style={card}><div style={{ color: "#94a3b8", fontSize: 12 }}>Plan revenue</div><strong style={{ fontSize: 22 }}>{money.format(totals.revenue)}</strong></div>
        <div style={card}><div style={{ color: "#94a3b8", fontSize: 12 }}>Infrastructure cost</div><strong style={{ fontSize: 22 }}>{money.format(totals.totalCost)}</strong><div style={{ color: "#94a3b8", fontSize: 12 }}>{money.format(totals.directCost)} direct + {money.format(totals.sharedCost)} shared</div></div>
        <div style={card}><div style={{ color: "#94a3b8", fontSize: 12 }}>Margin</div><strong style={{ fontSize: 22, color: totals.margin < 0 ? "#f87171" : "#4ade80" }}>{money.format(totals.margin)}</strong><div style={{ color: "#94a3b8", fontSize: 12 }}>{totals.marginPct == null ? "No active paid plans" : `${totals.marginPct.toFixed(2)}% of plan revenue`}</div></div>
      </div>

      <section style={{ ...card, marginBottom: 16, overflowX: "auto" }}>
        <h2 style={{ marginTop: 0 }}>Shops</h2>
        {rows.length === 0 ? <p style={{ color: "#94a3b8" }}>No shops for this month.</p> :
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr style={{ color: "#94a3b8", fontSize: 12 }}>
              <th style={cell}>Shop</th><th style={cell}>Plan</th><th style={num}>Plan revenue</th><th style={num}>Direct</th><th style={num}>Shared</th><th style={num}>Total cost</th><th style={num}>Margin</th><th style={num}>Bills</th><th style={num}>AI</th><th style={num}>Scans</th>
            </tr></thead>
            <tbody>{rows.map((r) => <tr key={r.shop_id}>
              <td style={cell}>{r.shop_name}</td><td style={cell}>{r.plan_code || "—"} · {r.subscription_status || "—"}</td>
              <td style={num}>{money.format(r.plan_revenue)}</td><td style={num}>{money.format(r.direct_cost)}</td><td style={num}>{money.format(r.shared_cost)}</td>
              <td style={num}><strong>{money.format(r.total_cost)}</strong></td>
              <td style={{ ...num, color: Number(r.margin) < 0 ? "#f87171" : "#4ade80" }}>{money.format(r.margin)}</td>
              <td style={num}>{r.sales_count}</td><td style={num}>{r.ai_requests}</td><td style={num}>{r.invoice_scans}</td>
            </tr>)}</tbody>
          </table>}
      </section>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(310px,1fr))", gap: 16 }}>
        <form style={card} onSubmit={addCost}>
          <h2 style={{ marginTop: 0 }}>Add a cost</h2>
          <label style={labelStyle}>Month<input type="month" max={currentMonth} value={form.month} onChange={(e) => setForm({ ...form, month: e.target.value })} style={controlStyle}/></label>
          <label style={labelStyle}>Applies to
            <select value={form.shopId} onChange={(e) => setForm({ ...form, shopId: e.target.value })} style={controlStyle}>
              <option value="">Shared across all shops</option>
              {rows.map((r) => <option key={r.shop_id} value={r.shop_id}>{r.shop_name} only</option>)}
            </select></label>
          {!form.shopId ? <label style={labelStyle}>Split shared cost
            <select value={form.basis} onChange={(e) => setForm({ ...form, basis: e.target.value })} style={controlStyle}>
              {ALLOCATION_BASES.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
            </select></label> : null}
          <label style={labelStyle}>Category
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} style={controlStyle}>
              {INFRA_COST_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select></label>
          <label style={labelStyle}>Amount (₹)<input type="number" inputMode="decimal" min="0.01" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} style={controlStyle}/></label>
          <label style={labelStyle}>Note (optional)<input type="text" maxLength={500} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} style={controlStyle}/></label>
          <label style={labelStyle}>Bill or reference (optional)<input type="text" maxLength={200} value={form.vendorReference} onChange={(e) => setForm({ ...form, vendorReference: e.target.value })} style={controlStyle}/></label>
          <button type="submit" className="primary-button" disabled={busy}>{busy ? "Saving…" : "Save cost"}</button>
        </form>

        <section style={{ ...card, overflowX: "auto" }}>
          <h2 style={{ marginTop: 0 }}>Entries for {month}</h2>
          {entries.length === 0 ? <p style={{ color: "#94a3b8" }}>No costs entered for this month.</p> :
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr style={{ color: "#94a3b8", fontSize: 12 }}><th style={cell}>Applies to</th><th style={cell}>Category</th><th style={num}>Amount</th><th style={cell}>Note</th><th style={cell}></th></tr></thead>
              <tbody>{entries.map((e) => <tr key={e.id} style={e.voided ? { opacity: 0.5, textDecoration: "line-through" } : undefined}>
                <td style={cell}>{e.shop_name || `Shared · ${e.allocation_basis.toLowerCase().replace("_", " ")}`}</td>
                <td style={cell}>{e.category}</td><td style={num}>{money.format(e.amount)}</td>
                <td style={{ ...cell, whiteSpace: "normal" }}>{e.voided ? `Void: ${e.void_reason}` : (e.description || e.vendor_reference || "")}</td>
                <td style={cell}>{e.voided ? null : <button type="button" className="secondary-button" disabled={busy} onClick={() => voidEntry(e)}>Void</button>}</td>
              </tr>)}</tbody>
            </table>}
        </section>
      </div>
    </div>
  );
}
