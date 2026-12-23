import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ShieldAlert, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";
import { buildShopAlerts, pruneSeen, unseenAlerts, filterDemoStockNotifications } from "../lib/shopAlerts";
import { getEnvironment } from "../config/environment";
import { purchasePlanAlerts } from "../lib/purchasePlan";

const REFRESH_MS = 5 * 60 * 1000;
// The purchase plan is heavier and changes slowly: recalculate it at most every 30 minutes.
const PLAN_REFRESH_MS = 30 * 60 * 1000;

function readSeen(key) {
  try { const v = JSON.parse(window.localStorage.getItem(key) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}
function writeSeen(key, ids) {
  try { window.localStorage.setItem(key, JSON.stringify(ids)); } catch { /* storage unavailable: badge just resets */ }
}

// Owner-only bell for HIGH-priority shop problems (cash variance, losses, urgent stock-outs).
export default function ShopAlertCenter() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const isAdmin = profile?.role === "ADMIN";
  const storageKey = `wsp-shop-alerts-seen:${profile?.shop_id || ""}`;
  const [alerts, setAlerts] = useState([]);
  const [seen, setSeen] = useState(() => readSeen(storageKey));
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const lastLoad = useRef(0);
  const planCache = useRef({ at: 0, alerts: [] });

  const load = useCallback(async () => {
    if (!isAdmin) return;
    lastLoad.current = Date.now();
    const planDue = Date.now() - planCache.current.at > PLAN_REFRESH_MS;
    const [rec, exc, plan] = await Promise.all([
      supabase.rpc("owner_recommendations", { p_history_days: 30 }),
      supabase.rpc("loss_control_exceptions_v3", { p_days: 7 }),
      planDue ? supabase.rpc("predictive_purchase_plan_v1", { p_horizon_days: 60 }) : Promise.resolve(null),
    ]);
    if (plan && !plan.error) planCache.current = { at: Date.now(), alerts: purchasePlanAlerts(plan.data) };
    if (rec.error && exc.error && (!plan || plan.error)) { setFailed(true); return; }
    setFailed(false);
    const exceptions = filterDemoStockNotifications(exc.data, {isDev:getEnvironment().qa,shopId:profile?.shop_id});
    const next = buildShopAlerts(rec.data || [], exceptions, planCache.current.alerts);
    setAlerts(next);
    setSeen((prev) => { const kept = pruneSeen(prev, next); writeSeen(storageKey, kept); return kept; });
  }, [isAdmin, storageKey, profile?.shop_id]);

  useEffect(() => { setSeen(readSeen(storageKey)); }, [storageKey]);
  useEffect(() => {
    if (!isAdmin) return undefined;
    load();
    const id = window.setInterval(load, REFRESH_MS);
    const onFocus = () => { if (Date.now() - lastLoad.current > 60 * 1000) load(); };
    window.addEventListener("focus", onFocus);
    return () => { window.clearInterval(id); window.removeEventListener("focus", onFocus); };
  }, [isAdmin, load]);

  const fresh = useMemo(() => unseenAlerts(alerts, seen), [alerts, seen]);
  if (!isAdmin) return null;

  function markAllSeen() {
    const ids = alerts.map((a) => a.id);
    setSeen(ids); writeSeen(storageKey, ids);
  }
  function go(alert) {
    setOpen(false);
    navigate(alert.path);
  }

  return <div className="purchase-alert-host shop-alert-host">
    <button type="button" className={fresh.length ? "purchase-alert-bell shop-alert-bell is-hot" : "purchase-alert-bell shop-alert-bell"}
      aria-label={fresh.length ? `${fresh.length} high-priority shop alert(s)` : "Shop alerts"} title="High-priority shop alerts"
      aria-expanded={open} onClick={() => setOpen((v) => !v)}>
      <ShieldAlert size={18}/>
      {fresh.length ? <span className="purchase-alert-count">{fresh.length > 9 ? "9+" : fresh.length}</span> : null}
    </button>
    {open ? <div className="purchase-alert-panel shop-alert-panel" role="dialog" aria-label="High-priority shop alerts">
      <div className="shop-alert-head"><strong>Shop alerts</strong>
        <button type="button" className="purchase-alert-icon-button" aria-label="Close" onClick={() => setOpen(false)}><X size={16}/></button></div>
      {failed ? <p className="muted-text">Could not load alerts. They will retry automatically.</p> : null}
      {!failed && alerts.length === 0 ? <p className="muted-text">All clear. Nothing high-priority right now.</p> : null}
      <ul className="shop-alert-list">{alerts.map((a) => <li key={a.id} className={seen.includes(a.id) ? "is-seen" : ""}>
        <button type="button" onClick={() => go(a)}><span className={a.severity === "MEDIUM" ? "shop-alert-tag is-soon" : "shop-alert-tag"}>{a.severity === "MEDIUM" ? "SOON" : "HIGH"}</span><strong>{a.title}</strong>{a.detail ? <small>{a.detail}</small> : null}</button>
      </li>)}</ul>
      {fresh.length ? <button type="button" className="secondary-button shop-alert-seen" onClick={markAllSeen}>Mark all as seen</button> : null}
    </div> : null}
  </div>;
}
