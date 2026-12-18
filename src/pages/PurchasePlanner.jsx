import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarDays, ClipboardCopy, FileText, Mail, MessageCircle, Printer, RefreshCw } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";
import PageHeader from "../components/ui/PageHeader";
import EmptyState from "../components/ui/EmptyState";
import LoadingState from "../components/ui/LoadingState";
import { OwnerQuestions } from "../components/SmartPurchaseAssistant";
import {
  BUCKET_LABELS, DEMAND_LEVELS, ensureCalendarSeeded, noRecentSales, EVENT_TYPES, ORDERABLE, daysLeftText, draftPoArgs, filterItems, levelLabel,
  emailLink, money, orderWhen, shortDate, supplierOrderHtml, supplierOrderText, supplierOrders, whatsappLink,
} from "../lib/purchasePlan";

const FILTERS = [
  ["TO_ORDER", "To order"], ["ORDER_NOW", "Order now"], ["ORDER_7D", "Within 7 days"], ["ORDER_14D", "Within 14 days"],
  ["LATER", "Later"], ["AVOID", "Avoid buying"], ["ALL", "All products"],
];
const emptyEvent = () => ({ title: "", type: "DRY_DAY", start: "", end: "", level: "UNKNOWN", notes: "" });

export default function PurchasePlanner() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === "ADMIN";
  const [plan, setPlan] = useState(null);
  const [events, setEvents] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ ok: true, text: "" });
  const [filter, setFilter] = useState("TO_ORDER");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(() => new Set());
  const [cases, setCases] = useState({});
  const [eventForm, setEventForm] = useState(emptyEvent);
  const [showSettings, setShowSettings] = useState(false);

  const say = (ok, text) => setMessage({ ok, text });

  const load = useCallback(async () => {
    setLoading(true);
    await ensureCalendarSeeded({ shopId: profile?.shop_id, isAdmin, hasEvents: false,
      seedFn: async () => {
        const existing = await supabase.rpc("demand_events_v1", { p_from: null, p_to: null });
        if (existing.error) return existing;
        if ((existing.data || []).length) return { error: null };
        return supabase.rpc("seed_demand_calendar_v1");
      } });
    const [p, e, s, st] = await Promise.all([
      supabase.rpc("predictive_purchase_plan_v1", { p_horizon_days: 90 }),
      supabase.rpc("demand_events_v1", { p_from: null, p_to: null }),
      supabase.from("suppliers").select("id,supplier_name,lead_time_days,active,email,mobile").order("supplier_name"),
      supabase.rpc("purchase_plan_settings_v1"),
    ]);
    setLoading(false);
    if (p.error) { say(false, "Unable to build the purchase plan. " + (p.error.message || "")); return; }
    setPlan(p.data || null);
    if (!e.error) setEvents(e.data || []);
    if (!s.error) setSuppliers((s.data || []).filter((x) => x.active !== false));
    if (!st.error) setSettings(st.data || null);
    const items = Array.isArray(p.data?.items) ? p.data.items : [];
    setSelected(new Set(items.filter((it) => ORDERABLE.includes(it.bucket) && Number(it.order_cases) > 0).map((it) => it.product_id)));
    setCases({});
  }, [isAdmin, profile?.shop_id]);

  useEffect(() => { void load(); }, [load]);

  const items = useMemo(() => (Array.isArray(plan?.items) ? plan.items : []), [plan]);
  const visible = useMemo(() => filterItems(items, filter, query), [items, filter, query]);
  const orders = useMemo(() => supplierOrders(items, selected, cases), [items, selected, cases]);
  const summary = plan?.summary || {};

  async function run(call, okText, failText) {
    if (busy) return false;
    setBusy(true);
    const { error } = await call();
    setBusy(false);
    if (error) { say(false, `${failText} ${error.message || ""}`.trim()); return false; }
    say(true, okText);
    await load();
    return true;
  }

  function toggle(id) {
    setSelected((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  }

  function answer(q, level) {
    run(() => supabase.rpc("answer_demand_event_v1", { p_id: q.id, p_demand_level: level }),
      `Saved: ${levelLabel(level)} for ${q.title}. The plan is updated.`, "Unable to save the answer.");
  }

  async function createPo(group) {
    const { args, error } = draftPoArgs(group, `Predictive purchase plan ${plan?.generated_on || ""}`.trim());
    if (error) return say(false, error);
    if (!window.confirm(`Create a draft purchase order for ${group.supplierName} with ${group.lines.length} product(s)? You can review and approve it in Procurement.`)) return;
    await run(() => supabase.rpc("create_purchase_order", args), `Draft PO created for ${group.supplierName}. Review and approve it in Procurement.`, "Unable to create the PO.");
  }

  function printOrder(group) {
    const w = window.open("", "_blank", "width=820,height=900");
    if (!w) return say(false, "Allow pop-ups for this site to open the purchase order.");
    w.document.open();
    w.document.write(supplierOrderHtml({ shopName: profile?.shop_name, group, date: plan?.generated_on }));
    w.document.close();
  }

  async function copyOrder(group) {
    const text = supplierOrderText({ shopName: profile?.shop_name, group, date: plan?.generated_on });
    try { await navigator.clipboard.writeText(text); say(true, `Order for ${group.supplierName} copied.`); }
    catch { say(false, "Copy is blocked by the browser. Use Print or WhatsApp instead."); }
  }

  function supplierEmail(group) {
    return suppliers.find((s) => s.id === group.supplierId)?.email || "";
  }

  function emailOrder(group) {
    window.location.href = emailLink(supplierEmail(group), { shopName: profile?.shop_name, group, date: plan?.generated_on });
  }

  function shareOrder(group) {
    const text = supplierOrderText({ shopName: profile?.shop_name, group, date: plan?.generated_on });
    window.open(whatsappLink(group.mobile, text), "_blank", "noopener");
  }

  async function saveEvent(e) {
    e.preventDefault();
    const ok = await run(() => supabase.rpc("save_demand_event_v1", {
      p_id: null, p_title: eventForm.title, p_event_type: eventForm.type, p_start_date: eventForm.start,
      p_end_date: eventForm.end || eventForm.start, p_demand_level: eventForm.type === "DRY_DAY" ? "NORMAL" : eventForm.level,
      p_notes: eventForm.notes || null,
    }), `${eventForm.title} added to the calendar.`, "Unable to add the event.");
    if (ok) setEventForm(emptyEvent());
  }

  function deleteEvent(ev) {
    if (!window.confirm(`Remove ${ev.title} on ${shortDate(ev.start_date, true)} from the calendar?`)) return;
    run(() => supabase.rpc("delete_demand_event_v1", { p_id: ev.id }), `${ev.title} removed.`, "Unable to remove the event.");
  }

  function seedCalendar() {
    run(() => supabase.rpc("seed_demand_calendar_v1"), "India calendar added. Check the dates match your state.", "Unable to add the calendar.");
  }

  async function saveSettings(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const ok = await run(() => supabase.rpc("set_purchase_plan_settings_v1", {
      p_lead_days: Number(f.get("lead")), p_safety_days: Number(f.get("safety")),
      p_cover_days: Number(f.get("cover")), p_dry_eve_multiplier: Number(f.get("eve")),
    }), "Planning settings saved.", "Unable to save the settings.");
    if (ok) setShowSettings(false);
  }

  function saveLead(supplier, value) {
    const days = value === "" ? null : Number(value);
    if (days === (supplier.lead_time_days ?? null)) return;
    run(() => supabase.rpc("set_supplier_lead_time_v1", { p_supplier_id: supplier.id, p_lead_time_days: days }),
      `Delivery time for ${supplier.supplier_name} saved.`, "Unable to save the delivery time.");
  }

  if (loading && !plan) return <LoadingState label="Building your purchase plan..."/>;

  const st = plan?.settings || {};
  return <div className="purchase-planner">
    <PageHeader title="Purchase Planner"
      subtitle={`What to order, how much and by when. Based on ${plan?.history_days || 0} day(s) of sales, ${st.lead_days ?? 4}-day delivery, ${st.safety_days ?? 2} safety day(s) and ${st.cover_days ?? 14} days of cover per order.`}
      tier="PRO"
      actions={<button type="button" className="secondary-button" onClick={load} disabled={loading || busy}><RefreshCw size={15}/> Refresh</button>}/>
    {message.text ? <div className={message.ok ? "purchase-message" : "purchase-message error"} role="status">{message.text}</div> : null}
    {noRecentSales(items) ? <div className="purchase-message" role="status">No sales were billed in the last 30 days, so every product shows as not selling and there is nothing to forecast yet. Bill through POS and the plan fills in automatically.</div> : null}
    {!noRecentSales(items) && Number(plan?.history_days || 0) < 21 ? <div className="purchase-message" role="status">Sales history is short ({plan?.history_days || 0} days), so forecasts are rough. They improve automatically as you bill.</div> : null}

    <div className="plan-tiles">
      {[["ORDER_NOW", summary.order_now, "plan-tile-urgent"], ["ORDER_7D", summary.order_7d, "plan-tile-soon"], ["ORDER_14D", summary.order_14d, "plan-tile-later"], ["AVOID", summary.avoid, "plan-tile-avoid"]].map(([key, count, cls]) =>
        <button type="button" key={key} className={`plan-tile ${cls}${filter === key ? " is-active" : ""}`} onClick={() => setFilter(key)}>
          <span>{BUCKET_LABELS[key]}</span><strong>{count || 0}</strong><small>product{Number(count) === 1 ? "" : "s"}</small>
        </button>)}
      <div className="plan-tile plan-tile-budget"><span>Purchase budget · next 14 days</span><strong>{money(summary.budget_14d)}</strong>
        <small>{money(summary.budget_30d)} over 30 days{Number(summary.blocked_value) > 0 ? ` · ${money(summary.blocked_value)} stuck in slow stock` : ""}</small></div>
    </div>

    <OwnerQuestions questions={plan?.owner_questions} canAnswer={isAdmin} onAnswer={answer} busy={busy}/>

    <section className="panel">
      <div className="section-row plan-toolbar">
        <div className="plan-filters" role="tablist" aria-label="Filter products">
          {FILTERS.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={filter === key}
            className={filter === key ? "plan-filter is-active" : "plan-filter"} onClick={() => setFilter(key)}>{label}</button>)}
        </div>
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Product, brand or supplier" aria-label="Search the plan"/>
      </div>
      {visible.length === 0 ? <EmptyState title={filter === "TO_ORDER" ? "Nothing to order in the next 14 days" : "No products here"} message="The plan updates every time you open it, from current stock, sales and open purchase orders."/> :
      <div className="table-wrap"><table className="data-table plan-table">
        <thead><tr><th aria-label="Add to order"></th><th>Product</th><th>In stock</th><th>Sells / day</th><th>Lasts</th><th>Runs out</th><th>Order</th><th>Cases</th><th>Supplier</th><th>Est. cost</th><th>Why</th></tr></thead>
        <tbody>{visible.map((it) => {
          const orderable = ORDERABLE.includes(it.bucket) || it.bucket === "LATER";
          return <tr key={it.product_id} className={`plan-row plan-${String(it.bucket).toLowerCase()}`}>
            <td>{orderable ? <input type="checkbox" aria-label={`Add ${it.product_name} to order`} checked={selected.has(it.product_id)} onChange={() => toggle(it.product_id)}/> : null}</td>
            <td><strong>{it.product_name}</strong>{it.size_ml ? <small className="muted-text"> {it.size_ml}ml</small> : null}
              {it.confidence === "LOW" && it.forecast_daily > 0 ? <small className="plan-low-confidence"> · rough</small> : null}</td>
            <td>{it.current_stock}{Number(it.committed_inbound_qty) > 0 ? <small className="muted-text"> +{it.committed_inbound_qty} coming</small> : null}</td>
            <td>{Number(it.forecast_daily || 0).toFixed(1)}</td>
            <td>{daysLeftText(it)}</td>
            <td>{it.stockout_date ? shortDate(it.stockout_date) : "—"}</td>
            <td><span className={`plan-badge plan-badge-${String(it.bucket).toLowerCase()}`}>{ORDERABLE.includes(it.bucket) ? orderWhen(it) : BUCKET_LABELS[it.bucket]}</span></td>
            <td>{orderable ? <input className="plan-cases" type="number" min="0" step="1" aria-label={`Cases of ${it.product_name}`}
              value={cases[it.product_id] ?? it.order_cases ?? 0} onChange={(e) => setCases((c) => ({ ...c, [it.product_id]: e.target.value }))}/> : "—"}
              {orderable ? <small className="muted-text"> ×{it.units_per_case}</small> : null}</td>
            <td>{it.supplier_name || <span className="muted-text">Not set</span>}{it.lead_days ? <small className="muted-text"> · {it.lead_days}d</small> : null}</td>
            <td>{it.bucket === "AVOID" ? (it.blocked_value != null ? <small>{money(it.blocked_value)} held</small> : "—") : (it.estimated_cost != null ? money(it.estimated_cost) : "—")}</td>
            <td className="plan-reason">{it.reason}</td>
          </tr>;
        })}</tbody>
      </table></div>}
    </section>

    <section className="panel">
      <div className="section-row"><h3><FileText size={17}/> Purchase orders to send</h3><small className="muted-text">Ticked products, grouped by supplier. Edit cases in the table above.</small></div>
      {orders.length === 0 ? <p className="muted-text">Tick products in the table to build supplier orders.</p> : orders.map((g) =>
        <div className="plan-po" key={g.supplierId || "none"}>
          <div className="section-row"><strong>{g.supplierName}{g.mobile ? <small className="muted-text"> · {g.mobile}</small> : null}</strong>
            <span>{g.lines.reduce((s, l) => s + l.cases, 0)} cases · {money(g.total)}{g.missingCost ? ` + ${g.missingCost} without cost` : ""}</span></div>
          <table className="data-table compact"><thead><tr><th>Product</th><th>Cases</th><th>Bottles</th><th>Unit cost</th><th>Amount</th></tr></thead>
            <tbody>{g.lines.map((l) => <tr key={l.productId}><td>{l.name}{l.sizeMl ? ` ${l.sizeMl}ml` : ""}</td><td>{l.cases}</td><td>{l.units}</td>
              <td>{l.unitCost == null ? "—" : money(l.unitCost)}</td><td>{l.lineTotal == null ? "—" : money(l.lineTotal)}</td></tr>)}</tbody></table>
          <div className="button-row">
            <button type="button" className="primary-button" disabled={busy || !g.supplierId} onClick={() => createPo(g)}>Create draft PO</button>
            <button type="button" className="secondary-button" onClick={() => shareOrder(g)}><MessageCircle size={15}/> WhatsApp</button>
            <button type="button" className="secondary-button" onClick={() => emailOrder(g)} title={supplierEmail(g) ? `Email ${supplierEmail(g)}` : "No email saved for this supplier; your mail app opens without a recipient"}><Mail size={15}/> Email</button>
            <button type="button" className="secondary-button" onClick={() => printOrder(g)}><Printer size={15}/> Print / PDF</button>
            <button type="button" className="secondary-button" onClick={() => copyOrder(g)}><ClipboardCopy size={15}/> Copy</button>
            {!g.supplierId ? <small className="muted-text">No purchase history with a supplier yet. Receive stock once from a supplier, or order these manually in Procurement.</small> : null}
          </div>
        </div>)}
    </section>

    <div className="settings-grid">
      <section className="panel">
        <div className="section-row"><h3><CalendarDays size={17}/> Dry days & festivals</h3>
          {isAdmin ? <button type="button" className="secondary-button" disabled={busy} onClick={seedCalendar}>Add India calendar</button> : null}</div>
        <p className="muted-text">Dry days: the shop sells nothing, the day before sells more, and deliveries are planned around them. Add election and local dry days as soon as they are announced.</p>
        {events.length === 0 ? <p className="muted-text">No upcoming events yet.</p> :
        <table className="data-table compact"><thead><tr><th>Date</th><th>Event</th><th>Demand</th><th></th></tr></thead>
          <tbody>{events.map((ev) => <tr key={ev.id}>
            <td>{shortDate(ev.start_date, true)}{ev.end_date !== ev.start_date ? ` – ${shortDate(ev.end_date)}` : ""}</td>
            <td>{ev.title}{ev.event_type === "DRY_DAY" ? <span className="plan-badge plan-badge-dry"> Dry day</span> : null}{ev.notes ? <small className="muted-text"> · {ev.notes}</small> : null}</td>
            <td>{ev.event_type === "DRY_DAY" ? "Closed" : levelLabel(ev.demand_level)}</td>
            <td>{isAdmin ? <button type="button" className="text-button" disabled={busy} onClick={() => deleteEvent(ev)}>Remove</button> : null}</td>
          </tr>)}</tbody></table>}
        {isAdmin ? <form className="settings-fields plan-event-form" onSubmit={saveEvent}>
          <label>Event<input required maxLength={80} value={eventForm.title} placeholder="e.g. Municipal election" onChange={(e) => setEventForm({ ...eventForm, title: e.target.value })}/></label>
          <label>Type<select value={eventForm.type} onChange={(e) => setEventForm({ ...eventForm, type: e.target.value })}>
            {EVENT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
          <label>From<input type="date" required value={eventForm.start} onChange={(e) => setEventForm({ ...eventForm, start: e.target.value })}/></label>
          <label>To (optional)<input type="date" value={eventForm.end} min={eventForm.start || undefined} onChange={(e) => setEventForm({ ...eventForm, end: e.target.value })}/></label>
          {eventForm.type !== "DRY_DAY" ? <label>Expected demand<select value={eventForm.level} onChange={(e) => setEventForm({ ...eventForm, level: e.target.value })}>
            <option value="UNKNOWN">Not sure (ask me later)</option>{DEMAND_LEVELS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}</select></label> : null}
          <div className="button-row"><button className="primary-button" disabled={busy}>Add to calendar</button></div>
        </form> : null}
      </section>

      <section className="panel">
        <div className="section-row"><h3>Planning settings</h3>
          {isAdmin && !showSettings ? <button type="button" className="secondary-button" onClick={() => setShowSettings(true)}>Edit</button> : null}</div>
        {showSettings && settings ? <form className="settings-fields" onSubmit={saveSettings}>
          <label>Usual delivery time (days)<input name="lead" type="number" min="1" max="30" required defaultValue={settings.lead_days}/></label>
          <label>Safety days<input name="safety" type="number" min="0" max="14" required defaultValue={settings.safety_days}/></label>
          <label>Days of stock per order<input name="cover" type="number" min="3" max="60" required defaultValue={settings.cover_days}/></label>
          <label>Day-before-dry-day sales (× normal)<input name="eve" type="number" min="1" max="3" step="0.1" required defaultValue={settings.dry_eve_multiplier}/></label>
          <div className="button-row"><button className="primary-button" disabled={busy}>Save</button>
            <button type="button" className="secondary-button" onClick={() => setShowSettings(false)}>Cancel</button></div>
        </form> : <ul className="plan-settings-list">
          <li>Usual delivery time: <strong>{st.lead_days ?? 4} days</strong></li>
          <li>Safety days: <strong>{st.safety_days ?? 2}</strong></li>
          <li>Each order covers: <strong>{st.cover_days ?? 14} days</strong></li>
          <li>Day before a dry day sells: <strong>{st.dry_eve_multiplier ?? 1.5}× normal</strong></li>
        </ul>}
        <h4>Delivery time by supplier</h4>
        <p className="muted-text">Leave blank to use the usual delivery time, or the time learned from your received purchase orders.</p>
        {suppliers.length === 0 ? <p className="muted-text">No suppliers yet.</p> :
        <table className="data-table compact"><thead><tr><th>Supplier</th><th>Delivery days</th></tr></thead>
          <tbody>{suppliers.map((s) => <tr key={s.id}><td>{s.supplier_name}</td>
            <td><input className="plan-cases" type="number" min="1" max="30" defaultValue={s.lead_time_days ?? ""} placeholder="—"
              aria-label={`Delivery days for ${s.supplier_name}`} onBlur={(e) => saveLead(s, e.target.value)}/></td></tr>)}</tbody></table>}
      </section>
    </div>
  </div>;
}
