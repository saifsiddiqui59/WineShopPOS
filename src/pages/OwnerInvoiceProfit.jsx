import { useEffect, useMemo, useState } from "react";
import SortableTable from "../components/ui/SortableTable";
import PageHeader from "../components/ui/PageHeader";
import EmptyState from "../components/ui/EmptyState";
import { supabase } from "../lib/supabase";
import { indiaDateKey, indiaMonthStartKey } from "../lib/businessDate";
import { fetchAllInvoiceProfit, invoiceProfitCsv, summarizeInvoiceProfit } from "../lib/invoiceProfit";

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function OwnerInvoiceProfit() {
  const [from, setFrom] = useState(indiaMonthStartKey());
  const [to, setTo] = useState(indiaDateKey());
  const [search, setSearch] = useState("");
  const [lossOnly, setLossOnly] = useState(false);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");
  const [selected, setSelected] = useState(null);
  const [lines, setLines] = useState([]);
  const [linesMsg, setLinesMsg] = useState("");

  async function load() {
    setLoading(true); setMsg(""); setSelected(null); setLines([]);
    try {
      const result = await fetchAllInvoiceProfit((name, args) => supabase.rpc(name, args), {
        p_from: from, p_to: to, p_search: search.trim() || null, p_loss_only: lossOnly,
      });
      setRows(result.rows);
      if (result.truncated) setMsg("Showing the first 10,000 invoices. Narrow the dates to see the rest.");
    } catch {
      setRows([]); setMsg("Unable to load invoice profit. Check the dates and your owner access, then try again.");
    }
    setLoading(false);
  }
  useEffect(() => { void load(); }, []);

  async function openLines(row) {
    setSelected(row); setLines([]); setLinesMsg("");
    const { data, error } = await supabase.rpc("invoice_profit_lines_v1", { p_sale_id: row.sale_id });
    if (error) setLinesMsg("Unable to load the lines for this invoice.");
    else setLines(Array.isArray(data) ? data : []);
  }

  function downloadCsv() {
    const blob = new Blob([invoiceProfitCsv(rows)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `invoice-profit-${from}-to-${to}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  const totals = useMemo(() => summarizeInvoiceProfit(rows), [rows]);

  return <div>
    <PageHeader title="Invoice Profit" subtitle="Profit on every invoice: net sale after bill discounts and approved returns, minus the cost of the items sold." tier="PRO"
      actions={<span className="no-print"><button type="button" onClick={downloadCsv} disabled={rows.length === 0}>Download for Excel (CSV)</button> <button type="button" onClick={() => window.print()} disabled={rows.length === 0}>Print / Save as PDF</button></span>}/>
    <div className="panel filter-bar no-print">
      <label>From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)}/></label>
      <label>To<input type="date" value={to} onChange={(e) => setTo(e.target.value)}/></label>
      <label>Invoice number<input type="search" value={search} placeholder="Search" onChange={(e) => setSearch(e.target.value)}/></label>
      <label><input type="checkbox" checked={lossOnly} onChange={(e) => setLossOnly(e.target.checked)}/> Loss-making only</label>
      <button type="button" onClick={load} disabled={loading}>{loading ? "Loading…" : "Apply"}</button>
    </div>
    {msg ? <p className="muted-text" role="status">{msg}</p> : null}
    <div className="metric-grid four" style={{ marginTop: 16 }}>
      <div className="metric-card metric-accent-blue"><span>Invoices</span><strong>{totals.invoices}</strong><small>{totals.lossInvoices} at a loss</small></div>
      <div className="metric-card metric-accent-indigo"><span>Net Revenue</span><strong>{money.format(totals.netRevenue)}</strong><small>After {money.format(totals.invoiceDiscount)} bill discounts and {money.format(totals.returnsValue)} returns</small></div>
      <div className="metric-card metric-accent-orange"><span>Cost of Goods</span><strong>{money.format(totals.netCogs)}</strong><small>Returned items' cost removed</small></div>
      <div className="metric-card metric-accent-green"><span>Gross Profit</span><strong>{money.format(totals.grossProfit)}</strong><small>{totals.marginPct.toFixed(2)}% margin</small></div>
    </div>
    <section className="panel" style={{ marginTop: 16 }}>
      <h3>Invoices</h3>
      {rows.length === 0 ? <EmptyState title="No invoices" message="No completed invoices match these filters."/> :
        <div className="data-table-wrapper"><SortableTable className="data-table" resizeKey="owner-invoice-profit-v1">
          <thead><tr><th>Invoice</th><th>Date</th><th>Units</th><th>Selling value</th><th>Bill discount</th><th>Returns</th><th>Net revenue</th><th>Cost</th><th>Gross profit</th><th>Margin</th><th className="no-print">Items</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.sale_id} className={Number(r.gross_profit) < 0 ? "row-loss" : undefined}>
            <td>{r.invoice_number}</td><td>{r.sale_date}</td><td>{r.units}</td><td>{money.format(r.selling_value)}</td><td>{money.format(r.invoice_discount)}</td><td>{money.format(r.returns_value)}</td>
            <td>{money.format(r.net_revenue)}</td><td>{money.format(r.net_cogs)}</td><td><strong>{money.format(r.gross_profit)}</strong></td><td>{Number(r.margin_pct || 0).toFixed(2)}%</td>
            <td className="no-print"><button type="button" onClick={() => openLines(r)}>View items</button></td></tr>)}</tbody>
        </SortableTable></div>}
    </section>
    {selected ? <section className="panel" style={{ marginTop: 16 }}>
      <h3>Items on {selected.invoice_number}</h3>
      {linesMsg ? <p className="muted-text">{linesMsg}</p> : null}
      <div className="data-table-wrapper"><table className="data-table">
        <thead><tr><th>Product</th><th>Qty</th><th>Returned</th><th>Net revenue</th><th>Cost</th><th>Gross profit</th><th>Margin</th></tr></thead>
        <tbody>{lines.map((l) => <tr key={l.sale_item_id}><td>{l.product_name}</td><td>{l.quantity}</td><td>{l.returned_quantity}</td><td>{money.format(l.net_revenue)}</td><td>{money.format(l.net_cogs)}</td><td><strong>{money.format(l.gross_profit)}</strong></td><td>{Number(l.margin_pct || 0).toFixed(2)}%</td></tr>)}</tbody>
      </table></div>
    </section> : null}
    <p className="muted-text">Returns are counted against the original invoice, so an invoice shows its final profit. The SKU report counts a return on the day it was approved. Voided invoices are excluded.</p>
  </div>;
}
