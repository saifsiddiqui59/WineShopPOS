// Purchase-order questions ("create purchase order to give on 30th dec", "what should I order for Friday")
// are answered straight from the Purchase Planner (ai_get_purchase_order_draft), not by the language model.
// The answer is a read-only draft: nothing is ordered or sent.

const MONTHS = { jan:0, feb:1, mar:2, apr:3, may:4, jun:5, jul:6, aug:7, sep:8, sept:8, oct:9, nov:10, dec:11 };
const DAYS = { sun:0, mon:1, tue:2, tues:2, wed:3, thu:4, thur:4, thurs:4, fri:5, sat:6 };

export function isPurchaseOrderIntent(message) {
  const m = String(message || "").toLowerCase();
  if (/\b(how (do|to|can)|where (is|do|can)|steps?)\b/.test(m)) return false; // app-help questions
  return /\bpur\w*\s*orders?\b|\bp\.?o\b(?!s)|\bdraft orders?\b|\border list\b|\bindent\b/.test(m)
    || /\bwhat (should|do|to) (i|we) (order|buy|purchase)\b/.test(m)
    || /\b(order|buy|purchase) (for|by|on|before) /.test(m);
}

// "PO to Sai for 24 bottles Old Monk" names its own items: the language model builds that order.
export function hasExplicitQuantities(message) {
  return /\b\d+\s*(bottles?|btls?|cases?|peti|petis|units?|pcs|pieces|boxes|crates?|cartons?)\b/i.test(String(message || ""));
}

function ymd(d) { return d.toISOString().slice(0, 10); }

// today: "YYYY-MM-DD" in the shop's time zone. Returns "YYYY-MM-DD" or null when no date is named.
export function parseDeliverDate(message, today) {
  const m = String(message || "").toLowerCase();
  const base = new Date(`${today}T00:00:00Z`);
  const add = (n) => { const d = new Date(base); d.setUTCDate(d.getUTCDate() + n); return ymd(d); };
  if (/\bday after tomorrow\b/.test(m)) return add(2);
  if (/\btomorrow\b|\bkal\b/.test(m)) return add(1);
  if (/\btoday\b|\baaj\b/.test(m)) return add(0);
  const inDays = m.match(/\bin (\d{1,2}) days?\b/);
  if (inDays) return add(Number(inDays[1]));
  const monthNames = Object.keys(MONTHS).join("|");
  let day, month;
  let r = m.match(new RegExp(`\\b(\\d{1,2})\\s*(?:st|nd|rd|th|thh)?\\s*(?:of\\s*)?(${monthNames})[a-z]*\\b`));
  if (r) { day = Number(r[1]); month = MONTHS[r[2]]; }
  if (!r) { r = m.match(new RegExp(`\\b(${monthNames})[a-z]*\\s*(\\d{1,2})(?:st|nd|rd|th)?\\b`)); if (r) { month = MONTHS[r[1]]; day = Number(r[2]); } }
  if (!r) { r = m.match(/\b(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?\b/); if (r) { day = Number(r[1]); month = Number(r[2]) - 1; } }
  if (r && day >= 1 && day <= 31 && month >= 0 && month <= 11) {
    let year = base.getUTCFullYear();
    let d = new Date(Date.UTC(year, month, day));
    if (d < base) d = new Date(Date.UTC(year + 1, month, day));
    if (d.getUTCMonth() !== month) return null;
    return ymd(d);
  }
  if (!r) { // "on 30th" with no month: this month, or next month if passed
    const only = m.match(/\b(?:on|by|for|before)\s+(\d{1,2})(?:st|nd|rd|th)\b/);
    if (only) {
      const dd = Number(only[1]);
      let d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), dd));
      if (d < base) d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, dd));
      if (d.getUTCDate() === dd) return ymd(d);
    }
  }
  const wd = m.match(/\b(?:on|by|for|before|this|next)?\s*(sun|mon|tues?|wed|thu(?:rs?)?|fri|sat)[a-z]*\b/);
  if (wd && /(day|sun|mon|tue|wed|thu|fri|sat)/.test(wd[0])) {
    const target = DAYS[wd[1]];
    if (target !== undefined) { let n = (target - base.getUTCDay() + 7) % 7; if (n === 0) n = 7; return add(n); }
  }
  return null;
}

function inr(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "cost not set";
  return `₹${Math.round(Number(n)).toLocaleString("en-IN")}`;
}

function niceDate(iso) {
  if (!iso) return "";
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
}

export function formatPurchaseOrderDraft(draft) {
  const when = niceDate(draft?.deliver_by);
  const suppliers = Array.isArray(draft?.suppliers) ? draft.suppliers : [];
  if (!suppliers.length) {
    return [
      `Draft purchase order for delivery on ${when}: nothing needs ordering yet.`,
      `The Purchase Planner checked your stock against expected sales up to ${when} (festivals, dry days, paydays, supplier delivery time and open orders included) and no item runs short.`,
      `If you still want to order, open Purchase Planner to pick items and create the PO.`,
    ].join("\n\n");
  }
  const lines = [`Draft purchase order for delivery on ${when} (from the Purchase Planner, nothing has been ordered or sent):`];
  for (const s of suppliers) {
    lines.push("");
    lines.push(`**${s.supplier_name}**: ${s.item_count} item${s.item_count === 1 ? "" : "s"}, ${s.cases || 0} cases, about ${inr(s.est_cost)}`);
    for (const it of (s.items || []).slice(0, 25)) {
      const qty = it.cases ? `${it.cases} case${it.cases === 1 ? "" : "s"} (${it.units} bottles)` : `${it.units} bottles`;
      lines.push(`- ${it.product}: ${qty}${it.runs_out_before_delivery ? " ⚠ may run out before delivery" : ""}`);
    }
    if ((s.items || []).length > 25) lines.push(`- …and ${(s.items.length - 25)} more in Purchase Planner`);
  }
  lines.push("");
  lines.push(`Estimated total: ${inr(draft.estimated_total)}${draft.missing_cost_items ? ` (${draft.missing_cost_items} item(s) have no cost price yet)` : ""}.`);
  if ((draft.runs_out_before_delivery || []).length) {
    lines.push(`${draft.runs_out_before_delivery.length} item(s) may run out before ${when}; consider an earlier delivery for those.`);
  }
  lines.push("To place it: open Purchase Planner, check the quantities, create the PO and share it with the supplier on WhatsApp or email.");
  return lines.join("\n");
}
