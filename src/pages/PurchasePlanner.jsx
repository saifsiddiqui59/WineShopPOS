import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CalendarDays, CalendarPlus, ClipboardCopy, FileText, Gauge, Mail, MessageCircle, Printer, RefreshCw } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";
import PageHeader from "../components/ui/PageHeader";
import EmptyState from "../components/ui/EmptyState";
import LoadingState from "../components/ui/LoadingState";
import { OwnerQuestions } from "../components/SmartPurchaseAssistant";
import {
  BUCKET_LABELS, DEMAND_LEVELS, DRY_RUSH, ensureCalendarSeeded, nextDryDay, rushLabel, casesForShort, shortOrder, purchaseSummaryText, saveDraft, loadDraft, noRecentSales, EVENT_TYPES, ORDERABLE, daysLeftText, draftPoArgs, filterItems, levelLabel,
  emailLink, money, orderWhen, shortDate, supplierOrderHtml, supplierOrderText, supplierOrders, whatsappLink,
  paydayText, dailyEmailText,
} from "../lib/purchasePlan";
import { telegramShareLink } from "../lib/purchasePlan";
import {resolvePurchaseDraft} from "../lib/sakshPurchase.mjs";
import { Send } from "lucide-react";

const FILTERS = [
  ["TO_ORDER", "To order"], ["SHORT", "Short in 14 days"], ["ORDER_NOW", "Order now"], ["ORDER_7D", "Within 7 days"], ["ORDER_14D", "Within 14 days"],
  ["LATER", "Later"], ["AVOID", "Avoid buying"], ["ALL", "All products"],
];
const emptyEvent = () => ({ id: null, title: "", type: "DRY_DAY", start: "", end: "", level: "UNKNOWN", notes: "" });
const emptyDry = () => ({ open: false, title: "Dry day", date: "", level: "NORMAL" });

export default function PurchasePlanner({sakshDraft=null}={}) {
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
  const [quickDry, setQuickDry] = useState(emptyDry);
  const [accuracy, setAccuracy] = useState(null);
  const [dailyEmail, setDailyEmail] = useState(null);
  const [params, setParams] = useSearchParams();
  const eventFormRef = useRef(null);
  const importedDraft = useRef(null);

  const say = (ok, text) => setMessage({ ok, text });
  const [tgSuppliers, setTgSuppliers] = useState(() => new Set());
  useEffect(() => {
    let cancelled = false;
    supabase.rpc("telegram_supplier_links_v1").then(({ data, error }) => {
      if (!cancelled && !error) setTgSuppliers(new Set((data || []).map((r) => r.supplier_id)));
    });
    return () => { cancelled = true; };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    await ensureCalendarSeeded({ shopId: profile?.shop_id, isAdmin, hasEvents: false,
      seedFn: async () => {
        const existing = await supabase.rpc("demand_events_v1", { p_from: null, p_to: null });
        if (existing.error) return existing;
        if ((existing.data || []).length) return { error: null };
        return supabase.rpc("seed_demand_calendar_v1");
      } });
    const [p, e, s, st, acc, de] = await Promise.all([
      supabase.rpc("predictive_purchase_plan_v1", { p_horizon_days: 90 }),
      supabase.rpc("demand_events_v1", { p_from: null, p_to: null }),
      supabase.from("suppliers").select("id,supplier_name,lead_time_days,active,email,mobile").order("supplier_name"),
      supabase.rpc("purchase_plan_settings_v1"),
      supabase.rpc("purchase_forecast_accuracy_v2", { p_days: 28 }),
      supabase.rpc("purchase_daily_email_setting_v1"),
    ]);
    setLoading(false);
    if (p.error) { say(false, "Unable to build the purchase plan. " + (p.error.message || "")); return; }
    setPlan(p.data || null);
    if (!e.error) setEvents(e.data || []);
    if (!s.error) setSuppliers((s.data || []).filter((x) => x.active !== false));
    if (!st.error) setSettings(st.data || null);
    setAccuracy(acc.error ? null : acc.data || null);
    setDailyEmail(de.error ? null : de.data || null);
    const items = Array.isArray(p.data?.items) ? p.data.items : [];
    const draft = loadDraft(globalThis.localStorage, profile?.shop_id, p.data?.generated_on, items);
    if (draft) { setSelected(draft.selected); setCases(draft.cases); }
    else {
      setSelected(new Set(items.filter((it) => ORDERABLE.includes(it.bucket) && Number(it.order_cases) > 0).map((it) => it.product_id)));
      setCases({});
    }
    // Nothing urgent: show every product so the owner can still build an order.
    if (!items.some((it) => ORDERABLE.includes(it.bucket))) setFilter((f) => (f === "TO_ORDER" ? "ALL" : f));
  }, [isAdmin, profile?.shop_id]);

  useEffect(() => { void load(); }, [load]);
  // Owner Center "+ Dry day" opens the quick form here.
  useEffect(() => {
    if (params.get("add") === "dry" && isAdmin) {
      setQuickDry((q) => ({ ...q, open: true }));
      const next = new URLSearchParams(params); next.delete("add"); setParams(next, { replace: true });
    }
  }, [params, setParams, isAdmin]);

  const items = useMemo(() => (Array.isArray(plan?.items) ? plan.items : []), [plan]);
  const visible = useMemo(() => filterItems(items, filter, query), [items, filter, query]);
  function importSakshDraft(){
    if(!sakshDraft?.id||importedDraft.current===sakshDraft.id||loading||busy)return;
    const result=resolvePurchaseDraft(sakshDraft.rows,items);
    if(!result.ok){say(false,result.error);return;}
    if(!window.confirm("Replace the current purchase planner selection with this reviewed SAKSH draft? No purchase order is created yet."))return;
    importedDraft.current=sakshDraft.id;
    setSelected(result.selected);setCases(result.cases);setFilter("ALL");setQuery("");
    say(true,"SAKSH case quantities loaded. Check current supplier, cost, pack size and delivery date before creating a draft PO.");
  }
  const orders = useMemo(() => supplierOrders(items, selected, cases), [items, selected, cases]);
  const summary = plan?.summary || {};
  // Remember ticks and edited cases for today's plan, so a refresh or a phone lock doesn't lose them.
  useEffect(() => { if (plan?.generated_on) saveDraft(globalThis.localStorage, profile?.shop_id, plan.generated_on, selected, cases); }, [plan?.generated_on, profile?.shop_id, selected, cases]);
  const dry = useMemo(() => nextDryDay(events, items, plan?.generated_on), [events, items, plan?.generated_on]);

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
    const it = items.find((x) => x.product_id === id);
    const adding = !selected.has(id);
    setSelected((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
    // Ticking a product with no suggested cases fills in enough for 14 days (at least 1 case).
    if (adding && it && !(Number(cases[id] ?? it.order_cases) > 0)) setCases((c) => ({ ...c, [id]: Math.max(casesForShort(it), 1) }));
  }

  function shareSummary() {
    const text = purchaseSummaryText({ shopName: profile?.shop_name, plan });
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  }

  function orderAllShort() {
    const { selected: sel, cases: cs } = shortOrder(items);
    if (!sel.size) return say(true, "Nothing is short in the next 14 days.");
    setSelected((prev) => new Set([...prev, ...sel]));
    setCases((prev) => { const next = { ...prev }; for (const [id, c] of Object.entries(cs)) next[id] = Math.max(Number(prev[id]) || 0, c); return next; });
    say(true, `${sel.size} product${sel.size === 1 ? "" : "s"} added to the supplier orders below, sized to cover the next 14 days.`);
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

  // Telegram: send straight to the supplier's Telegram when they joined from Owner > Telegram Alerts;
  // otherwise open Telegram's share sheet so the owner picks the chat.
  async function telegramOrder(group) {
    const text = supplierOrderText({ shopName: profile?.shop_name, group, date: plan?.generated_on });
    if (group.supplierId && tgSuppliers.has(group.supplierId)) {
      const { data, error } = await supabase.rpc("telegram_send_supplier_order_v1", { p_supplier_id: group.supplierId, p_text: text });
      if (!error && Number(data) > 0) { say(true, `Order sent to ${group.supplierName} on Telegram.`); return; }
      if (error) { say(false, `Telegram send failed: ${error.message}`); return; }
    }
    window.open(telegramShareLink(text), "_blank", "noopener,noreferrer");
    say(true, `${group.supplierName} is not on Telegram yet, so Telegram opened for you to pick the chat. Invite them once from Owner > Telegram Alerts and next time the order goes straight to them.`);
  }

  async function telegramSummary() {
    const { data, error } = await supabase.rpc("telegram_send_now_v1", { p_kind: "PURCHASE_SUMMARY" });
    if (!error && Number(data) > 0) { say(true, `Purchase summary sent on Telegram to ${data} chat${Number(data) === 1 ? "" : "s"}.`); return; }
    window.open(telegramShareLink(purchaseSummaryText({ shopName: profile?.shop_name, plan })), "_blank", "noopener,noreferrer");
  }

  function shareOrder(group) {
    const text = supplierOrderText({ shopName: profile?.shop_name, group, date: plan?.generated_on });
    window.open(whatsappLink(group.mobile, text), "_blank", "noopener");
  }

  async function saveEvent(e) {
    e.preventDefault();
    const isDry = eventForm.type === "DRY_DAY";
    const level = isDry ? (DRY_RUSH.some((r) => r.value === eventForm.level) ? eventForm.level : "NORMAL") : eventForm.level;
    const ok = await run(() => supabase.rpc("save_demand_event_v1", {
      p_id: eventForm.id || null, p_title: eventForm.title, p_event_type: eventForm.type, p_start_date: eventForm.start,
      p_end_date: eventForm.end || eventForm.start, p_demand_level: level,
      p_notes: eventForm.notes || null,
    }), eventForm.id ? `${eventForm.title} updated. The plan is recalculated.` : `${eventForm.title} added to the calendar. The plan is recalculated.`,
    eventForm.id ? "Unable to update the event." : "Unable to add the event.");
    if (ok) setEventForm(emptyEvent());
  }

  function editEvent(ev) {
    setEventForm({ id: ev.id, title: ev.title, type: ev.event_type, start: ev.start_date, end: ev.end_date !== ev.start_date ? ev.end_date : "",
      level: ev.demand_level || (ev.event_type === "DRY_DAY" ? "NORMAL" : "UNKNOWN"), notes: ev.notes || "" });
    window.setTimeout(() => eventFormRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 0);
  }

  async function saveQuickDry(e) {
    e.preventDefault();
    if (!quickDry.date) return;
    const ok = await run(() => supabase.rpc("save_demand_event_v1", {
      p_id: null, p_title: quickDry.title || "Dry day", p_event_type: "DRY_DAY", p_start_date: quickDry.date,
      p_end_date: quickDry.date, p_demand_level: quickDry.level, p_notes: null,
    }), `Dry day on ${shortDate(quickDry.date, true)} added. Orders now plan around it.`, "Unable to add the dry day.");
    if (ok) setQuickDry(emptyDry());
  }

  function applyLearnedEve() {
    const v = Number(plan?.settings?.learned_dry_eve_multiplier);
    if (!settings || !Number.isFinite(v)) return;
    run(() => supabase.rpc("set_purchase_plan_settings_v1", {
      p_lead_days: settings.lead_days, p_safety_days: settings.safety_days, p_cover_days: settings.cover_days, p_dry_eve_multiplier: v,
    }), `Day-before-dry-day sales set to ${v}× from your own sales.`, "Unable to save the setting.");
  }

  async function toggleDailyEmail() {
    const on = !(dailyEmail?.enabled !== false);
    setBusy(true);
    const { data, error } = await supabase.rpc("set_purchase_daily_email_v1", { p_enabled: on });
    setBusy(false);
    if (error) { say(false, "Unable to change the daily email. " + (error.message || "")); return; }
    setDailyEmail(data || null);
    say(true, on ? "Daily purchase email turned on (9 AM, only when something needs you)." : "Daily purchase email turned off.");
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
      actions={<div className="button-row">
        {isAdmin ? <button type="button" className="secondary-button" onClick={() => setQuickDry((q) => ({ ...q, open: !q.open }))} aria-expanded={quickDry.open}><CalendarPlus size={15}/> Dry day</button> : null}
        <button type="button" className="secondary-button" onClick={load} disabled={loading || busy}><RefreshCw size={15}/> Refresh</button></div>}/>
    {quickDry.open && isAdmin ? <form className="panel settings-fields plan-quick-dry" onSubmit={saveQuickDry}>
      <strong><CalendarPlus size={16}/> Add a dry day</strong>
      <label>Date<input type="date" required autoFocus value={quickDry.date} min={plan?.generated_on || undefined} onChange={(e) => setQuickDry({ ...quickDry, date: e.target.value })}/></label>
      <label>Name<input maxLength={80} value={quickDry.title} onChange={(e) => setQuickDry({ ...quickDry, title: e.target.value })} placeholder="e.g. Election"/></label>
      <label>Day before<select value={quickDry.level} onChange={(e) => setQuickDry({ ...quickDry, level: e.target.value })}>
        {DRY_RUSH.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</select></label>
      <div className="button-row"><button className="primary-button" disabled={busy || !quickDry.date}>Add dry day</button>
        <button type="button" className="secondary-button" onClick={() => setQuickDry(emptyDry())}>Cancel</button></div>
    </form> : null}
    {sakshDraft?.id&&importedDraft.current!==sakshDraft.id&&<div className="panel"><strong>Reviewed SAKSH purchase draft</strong><p>{sakshDraft.rows.length} product line(s). Import only replaces the planner selection.</p><button type="button" className="primary-button" disabled={loading||busy} onClick={importSakshDraft}>Load reviewed case quantities</button></div>}
    {message.text ? <div className={message.ok ? "purchase-message" : "purchase-message error"} role="status">{message.text}</div> : null}
    {noRecentSales(items) ? <div className="purchase-message" role="status">No sales were billed in the last 30 days, so every product shows as not selling and there is nothing to forecast yet. Bill through POS and the plan fills in automatically.</div> : null}
    {!noRecentSales(items) && Number(plan?.history_days || 0) < 21 ? <div className="purchase-message" role="status">Sales history is short ({plan?.history_days || 0} days), so forecasts are rough. They improve automatically as you bill.</div> : null}

    {dry && dry.daysAway != null && dry.daysAway <= 21 ? <div className="plan-dry-banner" role="status">
      <CalendarDays size={18}/>
      <div><strong>{dry.event.title}: {dry.daysAway <= 0 ? "today" : dry.daysAway === 1 ? "tomorrow" : `in ${dry.daysAway} days`} ({shortDate(dry.event.start_date)})</strong>
        <span>Shop closed. The day before is planned with {rushLabel(dry.event.demand_level, true)}.{" "}
          {dry.atRisk.length ? `${dry.atRisk.length} product${dry.atRisk.length === 1 ? " runs" : "s run"} out before you reopen: ${dry.atRisk.slice(0, 4).map((it) => it.product_name).join(", ")}${dry.atRisk.length > 4 ? "…" : ""}. See them in the table below.` : "Your stock covers it."}</span></div>
      {isAdmin ? <button type="button" className="text-button" onClick={() => editEvent(dry.event)}>Change</button> : null}
    </div> : null}

    <div className="plan-tiles">
      {[["ORDER_NOW", summary.order_now, "plan-tile-urgent"], ["ORDER_7D", summary.order_7d, "plan-tile-soon"], ["ORDER_14D", summary.order_14d, "plan-tile-later"], ["AVOID", summary.avoid, "plan-tile-avoid"]].map(([key, count, cls]) =>
        <button type="button" key={key} className={`plan-tile ${cls}${filter === key ? " is-active" : ""}`} onClick={() => setFilter(key)}>
          <span>{BUCKET_LABELS[key]}</span><strong>{count || 0}</strong><small>product{Number(count) === 1 ? "" : "s"}</small>
        </button>)}
      <div className="plan-tile plan-tile-budget"><span>Purchase budget · next 14 days</span><strong>{money(summary.budget_14d)}</strong>
        <small>{money(summary.budget_30d)} over 30 days{Number(summary.blocked_value) > 0 ? ` · ${money(summary.blocked_value)} stuck in slow stock` : ""}</small></div>
    </div>

    <section className="panel plan-need">
      <div className="section-row"><h3>Stock today vs next 14 days</h3>
        <div className="button-row">
          <button type="button" className="secondary-button" onClick={shareSummary} title="Opens WhatsApp with the summary. You choose who to send it to."><MessageCircle size={15}/> Share summary</button>
          <button type="button" className="secondary-button" onClick={telegramSummary} title="Sends the summary to your Telegram recipients (Owner > Telegram Alerts)."><Send size={15}/> Telegram</button>
          <button type="button" className="primary-button" disabled={!Number(summary.short_14d_products)} onClick={orderAllShort}>Order everything short</button></div></div>
      <div className="plan-need-row">
        <div><span>In stock today</span><strong>{Number(summary.stock_units || 0).toLocaleString("en-IN")} btl</strong><small>worth {money(summary.stock_value)} at cost</small></div>
        <div><span>Expected to sell · 14 days</span><strong>{Math.round(Number(summary.need_14d_units || 0)).toLocaleString("en-IN")} btl</strong><small>forecast incl. dry days &amp; festivals</small></div>
        <div className={Number(summary.short_14d_products) ? "is-short" : ""}><span>Short in 14 days</span>
          <strong>{Number(summary.short_14d_units || 0).toLocaleString("en-IN")} btl</strong>
          <small>{Number(summary.short_14d_products) ? `${summary.short_14d_products} product${Number(summary.short_14d_products) === 1 ? "" : "s"} · ${money(summary.short_14d_cost)} to buy` : "Stock covers the next 14 days"}</small></div>
      </div>
    </section>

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
        <thead><tr><th aria-label="Add to order"></th><th>Product</th><th>In stock</th><th>Need 14 days</th><th>Short by</th><th>Sells / day</th><th>Runs out</th><th>Order</th><th>Cases</th><th>Supplier</th><th>Est. cost</th><th>Why</th></tr></thead>
        <tbody>{visible.map((it) => {
          const orderable = true;
          return <tr key={it.product_id} className={`plan-row plan-${String(it.bucket).toLowerCase()}`}>
            <td data-label="Add">{orderable ? <input type="checkbox" aria-label={`Add ${it.product_name} to order`} checked={selected.has(it.product_id)} onChange={() => toggle(it.product_id)}/> : null}</td>
            <td data-label="Product"><strong>{it.product_name}</strong>{it.size_ml ? <small className="muted-text"> {it.size_ml}ml</small> : null}
              {it.confidence === "LOW" && it.forecast_daily > 0 ? <small className="plan-low-confidence"> · rough</small> : null}
              {Number(it.out_of_stock_days_30) > 0 ? <small className="plan-low-confidence" title="Days with an empty shelf are left out of the forecast"> · out of stock {it.out_of_stock_days_30}d</small> : null}</td>
            <td data-label="In stock">{it.current_stock}{Number(it.committed_inbound_qty) > 0 ? <small className="muted-text"> +{it.committed_inbound_qty} coming</small> : null}</td>
            <td data-label="Need 14 days">{it.forecast_14d == null ? "—" : Math.round(Number(it.forecast_14d))}</td>
            <td data-label="Short by">{Number(it.short_14d) > 0 ? <strong className="plan-short">{it.short_14d}</strong> : <span className="muted-text">0</span>}</td>
            <td data-label="Sells / day">{Number(it.forecast_daily || 0).toFixed(1)}</td>
            <td data-label="Runs out">{it.stockout_date ? <>{shortDate(it.stockout_date)} <small className="muted-text">({daysLeftText(it)})</small></> : daysLeftText(it)}</td>
            <td data-label="Order"><span className={`plan-badge plan-badge-${String(it.bucket).toLowerCase()}`}>{ORDERABLE.includes(it.bucket) ? orderWhen(it) : BUCKET_LABELS[it.bucket]}</span></td>
            <td data-label="Cases">{orderable ? <input className="plan-cases" type="number" min="0" step="1" aria-label={`Cases of ${it.product_name}`}
              value={cases[it.product_id] ?? it.order_cases ?? 0} onChange={(e) => { const v = e.target.value; setCases((c) => ({ ...c, [it.product_id]: v }));
                if (Number(v) > 0 && !selected.has(it.product_id)) toggle(it.product_id); }}/> : "—"}
              {orderable ? <small className="muted-text"> ×{it.units_per_case}</small> : null}</td>
            <td data-label="Supplier">{it.supplier_name || <span className="muted-text">Not set</span>}{it.lead_days ? <small className="muted-text"> · {it.lead_days}d</small> : null}</td>
            <td data-label="Est. cost">{it.bucket === "AVOID" ? (it.blocked_value != null ? <small>{money(it.blocked_value)} held</small> : "—") : (it.estimated_cost != null ? money(it.estimated_cost) : "—")}</td>
            <td data-label="Why" className="plan-reason">{it.reason}</td>
          </tr>;
        })}</tbody>
      </table></div>}
    </section>

    <section className="panel">
      <div className="section-row"><h3><FileText size={17}/> Purchase orders to send</h3><small className="muted-text">Ticked products, grouped by supplier. Change cases or tick any product in the table above.</small></div>
      {orders.length === 0 ? <p className="muted-text">Tick products in the table, or press "Order everything short" above, to build an order table per supplier that you can send on WhatsApp or email.</p> : orders.map((g) =>
        <div className="plan-po" key={g.supplierId || "none"}>
          <div className="section-row"><strong>{g.supplierName}{g.mobile ? <small className="muted-text"> · {g.mobile}</small> : null}</strong>
            <span>{g.lines.reduce((s, l) => s + l.cases, 0)} cases · {money(g.total)}{g.missingCost ? ` + ${g.missingCost} without cost` : ""}</span></div>
          {g.deliverBy ? <p className="muted-text">Deliver by <strong>{shortDate(g.deliverBy, true)}</strong>. This date goes in the message and the draft PO.</p> : null}
          {g.slowLines ? <p className="plan-warning">{g.slowLines} product{g.slowLines === 1 ? " is" : "s are"} slow-moving with plenty of stock. Only order if you are sure.</p> : null}
          <table className="data-table compact"><thead><tr><th>Product</th><th>Cases</th><th>Bottles</th><th>Unit cost</th><th>Amount</th></tr></thead>
            <tbody>{g.lines.map((l) => <tr key={l.productId}><td>{l.name}{l.sizeMl ? ` ${l.sizeMl}ml` : ""}{l.slow ? <small className="plan-low-confidence"> · slow</small> : null}</td><td>{l.cases}</td><td>{l.units}</td>
              <td>{l.unitCost == null ? "—" : money(l.unitCost)}</td><td>{l.lineTotal == null ? "—" : money(l.lineTotal)}</td></tr>)}</tbody></table>
          <div className="button-row">
            <button type="button" className="primary-button" disabled={busy || !g.supplierId} onClick={() => createPo(g)}>Create draft PO</button>
            <button type="button" className="secondary-button" onClick={() => shareOrder(g)}><MessageCircle size={15}/> WhatsApp</button>
            <button type="button" className="secondary-button" onClick={() => telegramOrder(g)} title={g.supplierId && tgSuppliers.has(g.supplierId) ? `Sends the order to ${g.supplierName} on Telegram now` : "Supplier not on Telegram yet: opens Telegram so you pick the chat"}><Send size={15}/> {g.supplierId && tgSuppliers.has(g.supplierId) ? "Send on Telegram" : "Telegram"}</button>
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
            <td>{ev.event_type === "DRY_DAY" ? `Closed · ${rushLabel(ev.demand_level, true)}` : levelLabel(ev.demand_level)}</td>
            <td className="plan-event-actions">{isAdmin ? <><button type="button" className="text-button" disabled={busy} onClick={() => editEvent(ev)}>Edit</button>
              <button type="button" className="text-button" disabled={busy} onClick={() => deleteEvent(ev)}>Remove</button></> : null}</td>
          </tr>)}</tbody></table>}
        {isAdmin ? <form ref={eventFormRef} className={eventForm.id ? "settings-fields plan-event-form is-editing" : "settings-fields plan-event-form"} onSubmit={saveEvent}>
          {eventForm.id ? <p className="plan-editing-note">Editing <strong>{eventForm.title}</strong></p> : null}
          <label>Event<input required maxLength={80} value={eventForm.title} placeholder="e.g. Municipal election" onChange={(e) => setEventForm({ ...eventForm, title: e.target.value })}/></label>
          <label>Type<select value={eventForm.type} onChange={(e) => setEventForm({ ...eventForm, type: e.target.value })}>
            {EVENT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
          <label>From<input type="date" required value={eventForm.start} onChange={(e) => setEventForm({ ...eventForm, start: e.target.value })}/></label>
          <label>To (optional)<input type="date" value={eventForm.end} min={eventForm.start || undefined} onChange={(e) => setEventForm({ ...eventForm, end: e.target.value })}/></label>
          {eventForm.type !== "DRY_DAY" ? <label>Expected demand<select value={eventForm.level} onChange={(e) => setEventForm({ ...eventForm, level: e.target.value })}>
            <option value="UNKNOWN">Not sure (ask me later)</option>{DEMAND_LEVELS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}</select></label>
            : <label>Day before<select value={DRY_RUSH.some((r) => r.value === eventForm.level) ? eventForm.level : "NORMAL"} onChange={(e) => setEventForm({ ...eventForm, level: e.target.value })}>
            {DRY_RUSH.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</select></label>}
          <div className="button-row"><button className="primary-button" disabled={busy}>{eventForm.id ? "Save changes" : "Add to calendar"}</button>
            {eventForm.id ? <button type="button" className="secondary-button" onClick={() => setEventForm(emptyEvent())}>Cancel</button> : null}</div>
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
          <li className="plan-learned">{paydayText(st)}</li>
          {dailyEmail ? <li>{dailyEmailText(dailyEmail)}
            {isAdmin ? <> <button type="button" className="text-button" disabled={busy} onClick={toggleDailyEmail}>{dailyEmail.enabled === false ? "Turn on" : "Turn off"}</button></> : null}</li> : null}
          {Number(st.learned_dry_eve_samples) > 0 && st.learned_dry_eve_multiplier != null ? <li className="plan-learned">
            Your own sales: the day before your last {st.learned_dry_eve_samples} dry day{Number(st.learned_dry_eve_samples) === 1 ? "" : "s"} sold <strong>{Number(st.learned_dry_eve_multiplier).toFixed(2)}× normal</strong>.
            {isAdmin && Number(st.learned_dry_eve_multiplier) !== Number(st.dry_eve_multiplier) ? <> <button type="button" className="text-button" disabled={busy} onClick={applyLearnedEve}>Use this</button></> : null}
          </li> : null}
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

    <ForecastAccuracy accuracy={accuracy}/>
  </div>;
}

function ForecastAccuracy({ accuracy }) {
  if (!accuracy) return null;
  const tracked = Number(accuracy.days_tracked || 0);
  return <section className="panel plan-accuracy">
    <div className="section-row"><h3><Gauge size={17}/> How accurate is the forecast?</h3><small className="muted-text">Last {accuracy.days_requested} days</small></div>
    {tracked === 0 || accuracy.accuracy_pct == null ? <p className="muted-text">
      Every night at 11:50 PM the planner saves its forecast for the next day, then checks it against what you really sold.
      {accuracy.first_snapshot ? ` Tracking started for ${shortDate(accuracy.first_snapshot, true)}; the first score appears the day after.` : " The first score appears after the first night."}</p> : <>
      <div className="plan-accuracy-row">
        <div><strong>{Number(accuracy.accuracy_pct).toFixed(0)}%</strong><span>accuracy</span></div>
        <div><strong>{Number(accuracy.bias_pct) > 0 ? "+" : ""}{Number(accuracy.bias_pct).toFixed(0)}%</strong><span>{Number(accuracy.bias_pct) > 0 ? "forecast too high" : Number(accuracy.bias_pct) < 0 ? "forecast too low" : "no bias"}</span></div>
        <div><strong>{Number(accuracy.actual_units).toFixed(0)}</strong><span>bottles sold vs {Number(accuracy.forecast_units).toFixed(0)} forecast</span></div>
        <div><strong>{tracked}</strong><span>day{tracked === 1 ? "" : "s"} checked</span></div>
      </div>
      {accuracy.worst_products?.length ? <><h4>Biggest misses</h4>
        <table className="data-table compact"><thead><tr><th>Product</th><th>Forecast</th><th>Sold</th><th>Off by</th></tr></thead>
          <tbody>{accuracy.worst_products.map((w) => <tr key={w.product_id}><td>{w.product_name}</td><td>{w.forecast}</td><td>{w.actual}</td><td>{w.error}</td></tr>)}</tbody></table></> : null}
      <p className="muted-text">Accuracy is 100% minus total error over total sold, for whole-day totals per product. Small shops with few bottles per product per day often score 50–70%; what matters is that it improves and the bias stays near zero.</p>
    </>}
  </section>;
}
