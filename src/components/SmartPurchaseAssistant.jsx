import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, CalendarPlus, Sparkles } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";
import { DEMAND_LEVELS, ensureCalendarSeeded, levelLabel, money, noRecentSales, rushLabel, shortDate, suggestionText } from "../lib/purchasePlan";

export function OwnerQuestions({ questions, canAnswer, onAnswer, busy }) {
  if (!questions?.length) return null;
  return <div className="plan-questions">
    {questions.map((q) => <div className="plan-question" key={q.id}>
      <div>
        <strong><CalendarDays size={15}/> {q.title} · {shortDate(q.start_date)}{q.end_date !== q.start_date ? ` – ${shortDate(q.end_date)}` : ""}
          {" "}<small className="muted-text">({q.days_away <= 0 ? "today" : `in ${q.days_away} day${q.days_away === 1 ? "" : "s"}`})</small></strong>
        <p>Do you expect customer demand to change for this {q.event_type === "FESTIVAL" ? "festival" : "event"}? Your answer adjusts the order quantities.{q.notes ? ` ${q.notes}.` : ""}</p>
        {q.suggested_level ? <p className="plan-suggestion"><Sparkles size={14}/> {suggestionText(q)} Suggested: <strong>{levelLabel(q.suggested_level)}</strong>.</p> : null}
      </div>
      {canAnswer ? <div className="button-row">
        {DEMAND_LEVELS.map((l) => <button key={l.value} type="button" className={l.value === q.suggested_level ? "primary-button" : "secondary-button"} disabled={busy} onClick={() => onAnswer(q, l.value)}>{l.label}{l.value === q.suggested_level ? " · suggested" : ""}</button>)}
      </div> : <p className="muted-text">The owner can answer this.</p>}
    </div>)}
  </div>;
}


// Owner Center card: the morning answer to "what do I need to buy?"
export default function SmartPurchaseAssistant() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === "ADMIN";
  const [plan, setPlan] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    await ensureCalendarSeeded({ shopId: profile?.shop_id, isAdmin, hasEvents: false,
      seedFn: async () => {
        const existing = await supabase.rpc("demand_events_v1", { p_from: null, p_to: null });
        if (existing.error) return existing;
        if ((existing.data || []).length) return { error: null };
        return supabase.rpc("seed_demand_calendar_v1");
      } });
    const { data, error } = await supabase.rpc("predictive_purchase_plan_v1", { p_horizon_days: 90 });
    if (!error) setPlan(data || null);
  }, [isAdmin, profile?.shop_id]);
  useEffect(() => { void load(); }, [load]);

  async function answer(q, level) {
    if (busy) return;
    setBusy(true);
    const { error } = await supabase.rpc("answer_demand_event_v1", { p_id: q.id, p_demand_level: level });
    setBusy(false);
    setNote(error ? "Unable to save the answer." : `Saved: ${levelLabel(level)} for ${q.title}.`);
    if (!error) await load();
  }

  if (!plan) return null;
  const s = plan.summary || {};
  const urgent = (plan.items || []).filter((it) => it.bucket === "ORDER_NOW").slice(0, 3);
  const nextDry = (plan.upcoming_events || []).find((e) => e.event_type === "DRY_DAY");
  const nothing = !Number(s.order_now) && !Number(s.order_7d) && !Number(s.order_14d) && !(plan.owner_questions || []).length;

  return <section className="panel smart-purchase-assistant">
    <div className="section-row"><h3>Smart Purchase Assistant</h3><span className="spa-links">
      {isAdmin ? <Link to="/purchasing/planner?add=dry"><CalendarPlus size={14}/> Add dry day</Link> : null}
      <Link to="/purchasing/planner">Open purchase plan</Link></span></div>
    {noRecentSales(plan.items) ? <p className="muted-text">No sales billed in the last 30 days yet. Purchase suggestions start once you bill through POS.</p>
      : nothing ? <p className="muted-text">Nothing needs ordering in the next 14 days.</p> : <div className="spa-counts">
      <Link to="/purchasing/planner" className="spa-count urgent"><strong>{s.order_now || 0}</strong><span>order now</span></Link>
      <Link to="/purchasing/planner" className="spa-count soon"><strong>{s.order_7d || 0}</strong><span>within 7 days</span></Link>
      <Link to="/purchasing/planner" className="spa-count later"><strong>{s.order_14d || 0}</strong><span>within 14 days</span></Link>
      <div className="spa-count budget"><strong>{money(s.budget_14d)}</strong><span>budget · 14 days</span></div>
    </div>}
    {urgent.length ? <ul className="spa-urgent">{urgent.map((it) => <li key={it.product_id}><strong>{it.product_name}</strong>
      <span>{it.days_left == null ? "" : `${it.days_left <= 0 ? "runs out today" : `lasts ${it.days_left} day${it.days_left === 1 ? "" : "s"}`} · `}{Number(it.order_in_days) <= 0 ? "order today" : `order by ${shortDate(it.order_by)}`} · {it.order_cases} case{Number(it.order_cases) === 1 ? "" : "s"}</span></li>)}</ul> : null}
    {nextDry ? <p className="spa-dry"><CalendarDays size={14}/> Next dry day: <strong>{nextDry.title}</strong> on {shortDate(nextDry.start_date)}{nextDry.days_away != null ? ` (in ${nextDry.days_away} day${nextDry.days_away === 1 ? "" : "s"})` : ""}. Planned with {rushLabel(nextDry.demand_level, true)} the day before.</p> : null}
    {Number(s.blocked_value) > 0 && !noRecentSales(plan.items) ? <p className="muted-text">{money(s.blocked_value)} is held in stock that is not selling. Avoid buying {s.avoid} product{Number(s.avoid) === 1 ? "" : "s"}.</p> : null}
    <OwnerQuestions questions={plan.owner_questions} canAnswer={isAdmin} onAnswer={answer} busy={busy}/>
    {note ? <p className="muted-text" role="status">{note}</p> : null}
  </section>;
}
