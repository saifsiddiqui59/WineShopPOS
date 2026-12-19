// Predictive Purchase Planning helpers (pure, no network). The forecast maths lives in the
// database (predictive_purchase_plan_v1); these only group, label and build the supplier order.

export const BUCKETS = Object.freeze(["ORDER_NOW", "ORDER_7D", "ORDER_14D", "LATER", "OK", "AVOID"]);
export const BUCKET_LABELS = Object.freeze({
  ORDER_NOW: "Order now",
  ORDER_7D: "Order within 7 days",
  ORDER_14D: "Order within 14 days",
  LATER: "Order later",
  OK: "Stock is fine",
  AVOID: "Avoid buying",
});
export const ORDERABLE = Object.freeze(["ORDER_NOW", "ORDER_7D", "ORDER_14D"]);

export const DEMAND_LEVELS = Object.freeze([
  { value: "NORMAL", label: "Normal demand" },
  { value: "MODERATE", label: "Moderately higher (+30%)" },
  { value: "HIGH", label: "Much higher (+60%)" },
  { value: "LOWER", label: "Lower demand (-20%)" },
]);
export const EVENT_TYPES = Object.freeze([
  { value: "DRY_DAY", label: "Dry day (shop closed)" },
  { value: "FESTIVAL", label: "Festival" },
  { value: "LOCAL_EVENT", label: "Local event" },
]);
// For a dry day the stored level is the rush on the day before (shop setting × this).
export const DRY_RUSH = Object.freeze([
  { value: "NORMAL", label: "Usual rush the day before", short: "usual rush" },
  { value: "MODERATE", label: "More rush (+25%)", short: "more rush (+25%)" },
  { value: "HIGH", label: "Big rush (+60%), e.g. election", short: "big rush (+60%)" },
  { value: "LOWER", label: "No extra rush", short: "no extra rush" },
]);
export function rushLabel(level, short = false) {
  const r = DRY_RUSH.find((l) => l.value === level) || DRY_RUSH[0];
  return short ? r.short : r.label;
}
export function levelLabel(level) {
  if (level === "UNKNOWN") return "Not answered";
  return DEMAND_LEVELS.find((l) => l.value === level)?.label || level || "";
}

const rupee = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
export function money(value) {
  const n = Number(value);
  return Number.isFinite(n) ? rupee.format(n) : "—";
}

// "2026-12-25" -> "25 Dec" (or "25 Dec 2027" with year)
export function shortDate(value, withYear = false) {
  const m = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return "—";
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" });
}

export function orderWhen(item) {
  if (!item || item.order_in_days == null) return "—";
  const n = Number(item.order_in_days);
  if (n <= 0) return "Today";
  if (n === 1) return "Tomorrow";
  return `In ${n} days (${shortDate(item.order_by)})`;
}

export function daysLeftText(item) {
  if (!item) return "—";
  if (Number(item.current_stock) <= 0) return "Out of stock";
  if (item.days_left == null) return item.bucket === "AVOID" ? "Not selling" : "90+ days";
  const n = Number(item.days_left);
  return n <= 0 ? "Runs out today" : `${n} day${n === 1 ? "" : "s"}`;
}

// The India calendar is added once per shop automatically (owner can still remove rows).
// Returns true when it ran. seedFn calls seed_demand_calendar_v1; storage defaults to localStorage.
export async function ensureCalendarSeeded({ shopId, isAdmin, hasEvents, seedFn, storage = globalThis.localStorage }) {
  if (!isAdmin || !shopId || hasEvents || typeof seedFn !== "function") return false;
  const key = `wsp-demand-calendar-seeded-v3:${shopId}`;
  try { if (storage?.getItem(key)) return false; } catch { /* private mode */ }
  const { error } = await seedFn();
  if (error) return false;
  try { storage?.setItem(key, new Date().toISOString()); } catch { /* ignore */ }
  return true;
}

// True when nothing was billed in the last 30 days: every product then looks "not selling".
export function noRecentSales(items) {
  const list = Array.isArray(items) ? items : [];
  return list.length > 0 && list.every((it) => !(Number(it.sold_30d) > 0));
}

export function filterItems(items, bucket, query) {
  const q = String(query || "").trim().toLowerCase();
  return (Array.isArray(items) ? items : []).filter((it) => {
    if (bucket === "TO_ORDER" && !ORDERABLE.includes(it.bucket)) return false;
    if (bucket === "SHORT" && !(Number(it.short_14d) > 0)) return false;
    if (bucket && !["ALL", "TO_ORDER", "SHORT"].includes(bucket) && it.bucket !== bucket) return false;
    if (!q) return true;
    return [it.product_name, it.brand, it.supplier_name].some((v) => String(v || "").toLowerCase().includes(q));
  });
}

// Group the chosen lines by supplier, with case quantities the owner may have edited.
// quantities: { [product_id]: cases }
export function supplierOrders(items, selected, quantities = {}) {
  const groups = new Map();
  for (const it of Array.isArray(items) ? items : []) {
    if (!selected?.has?.(it.product_id)) continue;
    const cases = Math.max(0, Math.floor(Number(quantities[it.product_id] ?? it.order_cases) || 0));
    if (cases <= 0) continue;
    const key = it.supplier_id || "NONE";
    if (!groups.has(key)) {
      groups.set(key, { supplierId: it.supplier_id || null, supplierName: it.supplier_name || "No supplier yet", mobile: it.supplier_mobile || "", lines: [], total: 0, missingCost: 0, deliverBy: null, slowLines: 0 });
    }
    const g = groups.get(key);
    const upc = Math.max(1, Number(it.units_per_case) || 1);
    const units = cases * upc;
    const cost = it.unit_cost == null ? null : Number(it.unit_cost);
    g.lines.push({ productId: it.product_id, name: it.product_name, sizeMl: it.size_ml, cases, upc, units, unitCost: cost, lineTotal: cost == null ? null : cost * units, slow: it.bucket === "AVOID" });
    if (it.bucket === "AVOID") g.slowLines += 1;
    // Deliver by the earliest date any line needs to arrive.
    const need = /^\d{4}-\d{2}-\d{2}/.test(String(it.expected_arrival || "")) ? String(it.expected_arrival).slice(0, 10) : null;
    if (need && (!g.deliverBy || need < g.deliverBy)) g.deliverBy = need;
    if (cost == null) g.missingCost += 1; else g.total += cost * units;
  }
  return [...groups.values()].sort((a, b) => (a.supplierId ? 0 : 1) - (b.supplierId ? 0 : 1) || a.supplierName.localeCompare(b.supplierName));
}

// Arguments for the existing create_purchase_order RPC (a DRAFT PO; approval flow unchanged).
export function draftPoArgs(group, notes = "Predictive purchase plan") {
  if (!group?.supplierId) return { error: "Choose a supplier for these products before creating a PO." };
  if (!group.lines?.length) return { error: "No lines to order." };
  return {
    args: {
      p_supplier_id: group.supplierId,
      p_items: group.lines.map((l) => ({ product_id: l.productId, quantity: l.units, purchase_price: l.unitCost ?? 0 })),
      p_expected_date: group.deliverBy || null,
      p_notes: notes,
    },
  };
}

// Plain text for WhatsApp / SMS / copy.
export function supplierOrderText({ shopName, group, date }) {
  const lines = group.lines.map((l, i) => `${i + 1}. ${l.name}${l.sizeMl ? ` ${l.sizeMl}ml` : ""} — ${l.cases} case${l.cases === 1 ? "" : "s"} (${l.units} btl)`);
  return [
    `Purchase order from ${shopName || "our shop"}`,
    date ? `Date: ${shortDate(date, true)}` : null,
    `To: ${group.supplierName}`,
    "",
    ...lines,
    "",
    `Total: ${group.lines.reduce((s, l) => s + l.cases, 0)} cases`,
    group.deliverBy ? `Please deliver by ${shortDate(group.deliverBy, true)}.` : null,
    group.deliverBy ? "Please confirm availability." : "Please confirm availability and delivery date.",
  ].filter((x) => x !== null).join("\n");
}

export function whatsappLink(mobile, text) {
  let digits = String(mobile || "").replace(/\D/g, "");
  if (digits.length === 10) digits = `91${digits}`;
  const base = digits.length >= 11 ? `https://wa.me/${digits}` : "https://wa.me/";
  return `${base}?text=${encodeURIComponent(text)}`;
}

// mailto: link with the order as the body (opens the owner's mail app; nothing is sent by the server).
export function emailLink(email, { shopName, group, date }) {
  const subject = `Purchase order from ${shopName || "our shop"}${date ? ` · ${shortDate(date, true)}` : ""}`;
  const body = supplierOrderText({ shopName, group, date });
  return `mailto:${encodeURIComponent(String(email || "").trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// A self-contained printable purchase order. Every value is escaped.
export function supplierOrderHtml({ shopName, group, date, showCost = true }) {
  const rows = group.lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.name)}${l.sizeMl ? ` ${esc(l.sizeMl)}ml` : ""}</td><td>${esc(l.cases)}</td><td>${esc(l.units)}</td>${showCost ? `<td>${l.unitCost == null ? "—" : esc(money(l.unitCost))}</td><td>${l.lineTotal == null ? "—" : esc(money(l.lineTotal))}</td>` : ""}</tr>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>Purchase order ${esc(group.supplierName)}</title>
<style>body{font-family:system-ui,Segoe UI,Arial,sans-serif;color:#241a1c;max-width:760px;margin:24px auto;padding:0 16px}
h1{font-size:20px;margin:0}h2{font-size:15px;margin:4px 0 18px;color:#68575b;font-weight:600}
table{width:100%;border-collapse:collapse;margin:10px 0}th,td{padding:7px 6px;border-bottom:1px solid #e6dccf;text-align:left}
th{font-size:12px;text-transform:uppercase;color:#68575b}td:nth-child(n+3),th:nth-child(n+3){text-align:right}
.total td{font-weight:800;border-top:2px solid #241a1c;border-bottom:0}.meta{color:#68575b;font-size:13px}
.sign{display:flex;justify-content:space-between;margin-top:48px;font-size:13px;color:#68575b}@media print{button{display:none}}</style></head><body>
<h1>${esc(shopName || "WineShop")}</h1><h2>Purchase order · ${esc(shortDate(date, true))}</h2>
<p><strong>To: ${esc(group.supplierName)}</strong>${group.mobile ? `<br><span class="meta">${esc(group.mobile)}</span>` : ""}</p>
<table><thead><tr><th>#</th><th>Product</th><th>Cases</th><th>Bottles</th>${showCost ? "<th>Unit cost</th><th>Amount</th>" : ""}</tr></thead><tbody>${rows}
<tr class="total"><td></td><td>Total</td><td>${esc(group.lines.reduce((s, l) => s + l.cases, 0))}</td><td>${esc(group.lines.reduce((s, l) => s + l.units, 0))}</td>${showCost ? `<td></td><td>${esc(money(group.total))}${group.missingCost ? " + items without cost" : ""}</td>` : ""}</tr></tbody></table>
<p class="meta">${group.deliverBy ? `Please deliver by <strong>${esc(shortDate(group.deliverBy, true))}</strong>. Please confirm availability.` : "Please confirm availability and delivery date."}</p>
<div class="sign"><span>Prepared by</span><span>Supplier acknowledgement</span></div>
<p><button onclick="window.print()">Print</button></p></body></html>`;
}

// The next dry day and the products that will run out before the shop reopens.
export function nextDryDay(events, items, today) {
  const t = String(today || "").slice(0, 10);
  const dry = (Array.isArray(events) ? events : [])
    .filter((e) => e.event_type === "DRY_DAY" && String(e.end_date || e.start_date) >= t)
    .sort((a, b) => String(a.start_date).localeCompare(String(b.start_date)))[0];
  if (!dry) return null;
  const end = String(dry.end_date || dry.start_date).slice(0, 10);
  const atRisk = (Array.isArray(items) ? items : [])
    .filter((it) => it.stockout_date && String(it.stockout_date).slice(0, 10) <= addDays(end, 2))
    .sort((a, b) => String(a.stockout_date).localeCompare(String(b.stockout_date)));
  return { event: dry, daysAway: diffDays(t, String(dry.start_date).slice(0, 10)), atRisk };
}

export function addDays(iso, n) {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return "";
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + n));
  return d.toISOString().slice(0, 10);
}

function diffDays(a, b) {
  const pa = Date.parse(`${a}T00:00:00Z`), pb = Date.parse(`${b}T00:00:00Z`);
  return Number.isFinite(pa) && Number.isFinite(pb) ? Math.round((pb - pa) / 86400000) : null;
}

// "Last time: 3.0× normal sales" -> suggested answer for a festival question.
export function suggestionText(q) {
  if (!q?.suggested_level || q.suggestion_ratio == null) return "";
  const r = Number(q.suggestion_ratio);
  return `In ${q.suggestion_year || "the past"}, ${q.suggestion_title || "this"} sold ${r.toFixed(1)}× a normal day.`;
}

// Bell alerts from the plan: urgent orders, orders due this week, unanswered festivals within 10 days.
export function purchasePlanAlerts(plan) {
  if (!plan || typeof plan !== "object") return [];
  const items = Array.isArray(plan.items) ? plan.items : [];
  const out = [];
  const now = items.filter((it) => it.bucket === "ORDER_NOW");
  const soon = items.filter((it) => it.bucket === "ORDER_7D");
  if (now.length) out.push({
    id: `plan-now-${plan.generated_on}-${now.length}`, severity: "HIGH", kind: "PURCHASE_PLAN",
    title: `Order today: ${now.length} product${now.length === 1 ? "" : "s"}`,
    detail: now.slice(0, 3).map((it) => it.product_name).join(", ") + (now.length > 3 ? ` and ${now.length - 3} more` : ""),
    path: "/purchasing/planner",
  });
  if (soon.length) out.push({
    id: `plan-7d-${plan.generated_on}-${soon.length}`, severity: "MEDIUM", kind: "PURCHASE_PLAN",
    title: `Order this week: ${soon.length} product${soon.length === 1 ? "" : "s"}`,
    detail: soon.slice(0, 3).map((it) => it.product_name).join(", ") + (soon.length > 3 ? ` and ${soon.length - 3} more` : ""),
    path: "/purchasing/planner",
  });
  for (const q of Array.isArray(plan.owner_questions) ? plan.owner_questions : []) {
    if (Number(q.days_away) > 10) continue;
    out.push({
      id: `plan-q-${q.id}`, severity: "MEDIUM", kind: "PURCHASE_PLAN",
      title: `${q.title} in ${Number(q.days_away) <= 0 ? "0 days" : `${q.days_away} day${Number(q.days_away) === 1 ? "" : "s"}`}: expected demand?`,
      detail: suggestionText(q) || "Tell the planner if you expect more customers, so orders are sized right.",
      path: "/purchasing/planner",
    });
  }
  return out;
}

// Cases that cover a product's 14-day shortfall (at least the plan's own suggestion).
export function casesForShort(item) {
  const upc = Math.max(1, Number(item?.units_per_case) || 1);
  const short = Math.max(0, Number(item?.short_14d) || 0);
  return Math.max(Number(item?.order_cases) || 0, Math.ceil(short / upc));
}

// "Order everything short": tick every product short in the next 14 days, sized to cover it.
export function shortOrder(items) {
  const selected = new Set();
  const cases = {};
  for (const it of Array.isArray(items) ? items : []) {
    const c = casesForShort(it);
    if (Number(it.short_14d) > 0 && c > 0) { selected.add(it.product_id); cases[it.product_id] = c; }
  }
  return { selected, cases };
}

// Owner purchase summary for WhatsApp (like the end-of-shift summary). Nothing is sent automatically:
// the device opens WhatsApp and the user picks the recipient.
export function purchaseSummaryLines(plan) {
  if (!plan || typeof plan !== "object") return [];
  const s = plan.summary || {};
  const items = Array.isArray(plan.items) ? plan.items : [];
  const now = items.filter((it) => it.bucket === "ORDER_NOW");
  const week = items.filter((it) => it.bucket === "ORDER_7D");
  const dry = (Array.isArray(plan.upcoming_events) ? plan.upcoming_events : []).find((e) => e.event_type === "DRY_DAY");
  const lines = [
    `Stock today: ${Number(s.stock_units || 0).toLocaleString("en-IN")} btl (${money(s.stock_value)} at cost)`,
    `Expected to sell in 14 days: ${Math.round(Number(s.need_14d_units || 0)).toLocaleString("en-IN")} btl`,
    Number(s.short_14d_products) > 0
      ? `Short in 14 days: ${s.short_14d_products} product(s), ${Number(s.short_14d_units || 0).toLocaleString("en-IN")} btl, ${money(s.short_14d_cost)} to buy`
      : "Short in 14 days: none",
    `Order today: ${now.length} · this week: ${week.length} · budget 14 days: ${money(s.budget_14d)}`,
  ];
  for (const it of now.slice(0, 8)) lines.push(`  • ${it.product_name}: ${it.order_cases} case(s)${it.estimated_cost != null ? `, ${money(it.estimated_cost)}` : ""}${it.supplier_name ? ` from ${it.supplier_name}` : ""}`);
  if (now.length > 8) lines.push(`  • and ${now.length - 8} more`);
  if (dry) lines.push(`Next dry day: ${dry.title}, ${shortDate(dry.start_date)}${dry.days_away != null ? ` (in ${dry.days_away} day${dry.days_away === 1 ? "" : "s"})` : ""}`);
  const q = Array.isArray(plan.owner_questions) ? plan.owner_questions.length : 0;
  if (q) lines.push(`Festival questions waiting for the owner: ${q}`);
  if (Number(s.blocked_value) > 0) lines.push(`Money stuck in slow stock: ${money(s.blocked_value)}`);
  return lines;
}

export function purchaseSummaryText({ shopName, plan }) {
  return [
    "WineShopPOS — Purchase Summary",
    `Shop: ${shopName || "Current Shop"}`,
    plan?.generated_on ? `Date: ${shortDate(plan.generated_on, true)}` : null,
    ...purchaseSummaryLines(plan),
    "Open Purchase Planner to review and approve orders.",
  ].filter((x) => x !== null).join("\n");
}

// Keep the owner's ticked products and edited cases across refreshes, for the same plan date only.
export function draftKey(shopId) { return `wsp-purchase-draft-v1:${shopId || ""}`; }
export function saveDraft(storage, shopId, generatedOn, selected, cases) {
  try { storage?.setItem(draftKey(shopId), JSON.stringify({ on: generatedOn, selected: [...(selected || [])], cases: cases || {} })); } catch { /* storage unavailable */ }
}
export function loadDraft(storage, shopId, generatedOn, items) {
  try {
    const d = JSON.parse(storage?.getItem(draftKey(shopId)) || "null");
    if (!d || d.on !== generatedOn) return null;
    const ids = new Set((Array.isArray(items) ? items : []).map((it) => it.product_id));
    const selected = new Set((d.selected || []).filter((id) => ids.has(id)));
    const cases = {};
    for (const [id, c] of Object.entries(d.cases || {})) if (ids.has(id) && Number.isFinite(Number(c)) && Number(c) >= 0) cases[id] = Math.floor(Number(c));
    return { selected, cases };
  } catch { return null; }
}

// Payday week (1st-5th of the month), learned from the shop's own sales.
export function paydayText(settings) {
  const s = settings || {};
  const m = Number(s.payday_multiplier);
  if (s.payday_status === "LEARNED" && m > 1) {
    return `Payday week (1st–5th) sells ${Math.round((m - 1) * 100)}% more than other days in your shop. The forecast already counts it.`;
  }
  if (s.payday_status === "NO_EFFECT") return "Payday week (1st–5th): no extra sales seen in your shop, so the forecast treats it as normal.";
  return "Payday week (1st–5th): still learning. It is counted automatically once you have 8 weeks of sales.";
}

// Daily 9 AM owner email (sent by the app's own email account, only when something needs the owner).
export function dailyEmailText(setting) {
  const s = setting || {};
  if (s.enabled === false) return "Daily purchase email: off.";
  const last = s.last_date ? ` Last: ${shortDate(s.last_date, true)}${s.last_status && s.last_status !== "SENT" ? ` (${String(s.last_status).toLowerCase()})` : ""}.` : "";
  return `Daily purchase email: on, 9 AM to the owner's email, only when something needs you.${last}`;
}

// Telegram share sheet with the text filled in. Nothing is sent by the server:
// the user picks the chat (owner, partner or supplier) and presses send.
export function telegramShareLink(text) {
  return `https://t.me/share/url?url=${encodeURIComponent(String(text || ""))}`;
}
