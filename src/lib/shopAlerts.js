// High-priority shop alerts for the owner (top-bar bell). Pure helpers, no network.
// Sources: owner_recommendations (priority HIGH), loss_control_exceptions_v3 (severity HIGH)
// and, optionally, ready-made purchase planner alerts (purchasePlanAlerts in purchasePlan.js).

const text = (v) => String(v ?? "").trim();

export function alertId(kind, row) {
  return [kind, text(row.entity_id || row.recommendation_type || ""), text(row.title || row.exception_type || ""), text(row.summary || row.message || "")].join("|");
}

export function buildShopAlerts(recommendations, exceptions, planAlerts = []) {
  const out = [];
  for (const row of Array.isArray(exceptions) ? exceptions : []) {
    if (String(row?.severity).toUpperCase() !== "HIGH") continue;
    out.push({
      id: alertId("EXC", row),
      kind: "LOSS",
      title: text(row.exception_type).replaceAll("_", " ") || "Loss / exception",
      detail: text(row.summary),
      path: "/owner/exceptions",
    });
  }
  for (const row of Array.isArray(recommendations) ? recommendations : []) {
    if (String(row?.priority).toUpperCase() !== "HIGH") continue;
    // Cash variance appears in both sources; keep the loss/exception copy only.
    if (String(row?.recommendation_type).toUpperCase() === "CASH_VARIANCE") continue;
    out.push({
      id: alertId("REC", row),
      kind: String(row.recommendation_type || "ACTION").toUpperCase(),
      title: text(row.title) || "Needs attention",
      detail: text(row.message),
      path: text(row.action_path) || "/owner",
    });
  }
  for (const a of Array.isArray(planAlerts) ? planAlerts : []) {
    if (!a?.id || !a?.title) continue;
    out.push({ id: a.id, kind: a.kind || "PURCHASE_PLAN", severity: a.severity || "HIGH", title: text(a.title), detail: text(a.detail), path: text(a.path) || "/purchasing/planner" });
  }
  const seen = new Set();
  return out.filter((a) => (seen.has(a.id) ? false : seen.add(a.id)));
}

export function unseenAlerts(alerts, seenIds) {
  const seen = new Set(Array.isArray(seenIds) ? seenIds : []);
  return (Array.isArray(alerts) ? alerts : []).filter((a) => !seen.has(a.id));
}

// Keep only ids that still exist, so the stored list cannot grow forever.
export function pruneSeen(seenIds, alerts) {
  const live = new Set((Array.isArray(alerts) ? alerts : []).map((a) => a.id));
  return (Array.isArray(seenIds) ? seenIds : []).filter((id) => live.has(id));
}

// Full DEV demo uses a dedicated isolated shop. Suppress stock adjustment
// notifications only in that shop, not in production or ordinary DEV shops.
// Stock history and loss/exception records remain intact for review.
export function filterDemoStockNotifications(exceptions,{isDev=false,shopId=""}={}){
  const rows=Array.isArray(exceptions)?exceptions:[];
  if(!isDev||shopId!=="7f418260-fa26-4f90-8462-1a4672fdcd7d")return rows;
  return rows.filter(row=>String(row?.exception_type||"").toUpperCase()!=="STOCK_ADJUSTMENT");
}
