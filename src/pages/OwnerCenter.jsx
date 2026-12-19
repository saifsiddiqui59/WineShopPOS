import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";
import PageHeader from "../components/ui/PageHeader";
import PeriodSelector from "../components/ui/PeriodSelector";
import { DonutChartCard, HorizontalBarChartCard, LineChartCard } from "../components/charts/BusinessCharts";
import { indiaPeriodLabel, indiaPeriodRange, percentChange, previousPeriod } from "../lib/businessDate";
import SmartPurchaseAssistant from "../components/SmartPurchaseAssistant";

const money = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const dayLabel = (date) =>
  new Date(`${date}T12:00:00`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });

// "▲ 12.5% vs yesterday" under a card value. Hidden when there is nothing fair to compare.
function ChangeLine({ current, previous, label }) {
  if (!label || previous === undefined || previous === null) return null;
  const pct = percentChange(current, previous);
  // No fair baseline (previous period was zero): show nothing rather than a misleading 0% or 100%.
  if (pct === null) return null;
  const dir = pct > 0 ? "up" : pct < 0 ? "down" : "flat";
  return <small className={`change-line ${dir}`}>{dir === "up" ? "▲ +" : dir === "down" ? "▼ −" : "■ "}{Math.abs(pct)}% <span>vs {label}</span></small>;
}

export default function OwnerCenter() {
  const { profile } = useAuth();
  const [period, setPeriod] = useState(() => ({
    preset: "TODAY",
    ...indiaPeriodRange("TODAY"),
  }));
  const [summary, setSummary] = useState({});
  const [recommendations, setRecommendations] = useState([]);
  const [prevSummary, setPrevSummary] = useState(null);
  const [exceptions, setExceptions] = useState([]);
  const [summaryMessage, setSummaryMessage] = useState("");
  const [intelligenceMessage, setIntelligenceMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const summarySeq = useRef(0);

  const loadSummary = useCallback(async () => {
    if (!period.from || !period.to || period.to < period.from) {
      setSummaryMessage("Choose a valid owner period.");
      return;
    }

    const seq = ++summarySeq.current;
    setLoading(true);
    setSummaryMessage("");

    try {
      const prev = previousPeriod(period.preset, period.from, period.to);
      const [{ data, error }, prevResult] = await Promise.all([
        supabase.rpc("owner_center_summary", { p_from: period.from, p_to: period.to }),
        prev ? supabase.rpc("owner_center_summary", { p_from: prev.from, p_to: prev.to }) : Promise.resolve({ data: null }),
      ]);
      if (seq !== summarySeq.current) return;
      if (error) throw error;
      // Comparison is a bonus: if it fails, the cards simply show no change line.
      setPrevSummary(prev && !prevResult?.error && prevResult?.data ? { ...prevResult.data, __label: prev.label } : null);

      const next = data || {};
      setSummary(next);

      if (Math.abs(Number(next.payment_gap || 0)) > 0.01) {
        setSummaryMessage(
          `Financial reconciliation requires review: payment mix gap ${money.format(next.payment_gap)}.`,
        );
      }
    } catch (error) {
      if (seq === summarySeq.current) {
        setSummary({});
        setSummaryMessage(error?.message || "Unable to load Owner Center period performance.");
      }
    } finally {
      if (seq === summarySeq.current) setLoading(false);
    }
  }, [period.from, period.to, period.preset]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    let cancelled = false;

    async function loadIntelligence() {
      const [r, e] = await Promise.all([
        supabase.rpc("owner_recommendations", { p_history_days: 30 }),
        supabase.rpc("loss_control_exceptions_v3", { p_days: 30 }),
      ]);

      if (cancelled) return;

      if (r.error || e.error) {
        setIntelligenceMessage("Unable to load all 30-day Owner intelligence.");
      } else {
        setIntelligenceMessage("");
      }

      setRecommendations(r.data || []);
      setExceptions(e.data || []);
    }

    void loadIntelligence();
    return () => {
      cancelled = true;
    };
  }, []);

  function choosePreset(nextPreset) {
    setPeriod((current) => ({
      preset: nextPreset,
      ...indiaPeriodRange(nextPreset, current),
    }));
  }

  function changeCustom(key, value) {
    setPeriod((current) => ({
      ...current,
      preset: "CUSTOM",
      [key]: value,
    }));
  }

  const label = indiaPeriodLabel(period.preset, period.from, period.to);

  const chartData = useMemo(() => ({
    trend: (summary.trend || []).map((row) => ({
      label: dayLabel(row.date),
      value: Number(row.value || 0),
    })),
    payments: (summary.payment_mix || [])
      .map((row) => ({
        label: String(row.label || "OTHER").replaceAll("_", " "),
        value: Number(row.value || 0),
      }))
      .filter((row) => row.value !== 0),
    topProducts: (summary.top_products || []).map((row) => ({
      label: row.label || "Product",
      value: Number(row.value || 0),
    })),
  }), [summary]);
  // Needs-attention strip shows only tiles with something in them; hidden when everything is zero.
  const hasAttention = Boolean(Number(summary.expenses) || Number(summary.discounts) || Number(summary.low_stock_count) || Number(summary.cash_variance) || exceptions.length);

  // With no sales in the period, the three charts would only show empty boxes. Show one short note instead.
  const hasChartData = useMemo(() => (
    chartData.trend.some((row) => Number(row.value) > 0)
    || chartData.payments.some((row) => Number(row.value) > 0)
    || chartData.topProducts.some((row) => Number(row.value) > 0)
  ), [chartData]);

  return (
    <div className="dashboard-page">
      <PageHeader
        title="Owner Control Center"
        subtitle={`Period performance + current state + 30-day intelligence · ${profile?.shop_name || "Current Shop"}`}
        tier="PRO"
      />

      <PeriodSelector
        preset={period.preset}
        from={period.from}
        to={period.to}
        onPresetChange={choosePreset}
        onFromChange={(value) => changeCustom("from", value)}
        onToChange={(value) => changeCustom("to", value)}
        loading={loading}
        onRefresh={loadSummary}
      />

      {summaryMessage ? <div className="purchase-message">{summaryMessage}</div> : null}
      {intelligenceMessage ? <div className="purchase-message">{intelligenceMessage}</div> : null}

      <div className="metric-grid four executive-metrics">
        <div className="metric-card metric-accent-blue">
          <span>Net Revenue · {label}</span>
          <strong>{money.format(summary.revenue || 0)}</strong>
          <ChangeLine current={summary.revenue} previous={prevSummary?.revenue} label={prevSummary?.__label}/>
          <small>{summary.bills || 0} bills · {money.format(summary.returns || 0)} approved returns</small>
        </div>
        <div className="metric-card metric-accent-indigo">
          <span>Gross Profit · {label}</span>
          <strong>{money.format(summary.gross_profit || 0)}</strong>
          <ChangeLine current={summary.gross_profit} previous={prevSummary?.gross_profit} label={prevSummary?.__label}/>
          <small>After FIFO Cost of Goods Sold</small>
        </div>
        <div className="metric-card metric-accent-green">
          <span>Operating Profit · {label}</span>
          <strong>{money.format(summary.operating_profit || 0)}</strong>
          <ChangeLine current={summary.operating_profit} previous={prevSummary?.operating_profit} label={prevSummary?.__label}/>
          <small>After operating expenses</small>
        </div>
        <div className="metric-card metric-accent-orange">
          <span>Current Inventory Cost</span>
          <strong>{money.format(summary.inventory_cost || 0)}</strong>
          <small>Current state · not historical as-of value</small>
        </div>
      </div>

      {hasChartData ? <div className="dashboard-chart-grid primary" style={{ marginTop: 16 }}>
        <LineChartCard
          title={`${label} Sales Trend`}
          subtitle="Daily net sales after approved returns"
          data={chartData.trend}
          formatValue={(value) => money.format(value)}
        />
        <DonutChartCard
          title={`Payment Mix · ${label}`}
          subtitle="All tenders after approved refunds"
          data={chartData.payments}
          formatValue={(value) => money.format(value)}
          centerLabel="Net Sales"
        />
      </div> : <div className="owner-empty-note" role="status">No sales yet for this period ({label}). Sales trend, payment mix and top products appear after the first bill.</div>}

      {hasChartData || hasAttention ? <div className={hasChartData ? "dashboard-chart-grid" : "dashboard-chart-grid owner-attention-only"} style={{ marginTop: 16 }}>
        {hasChartData ? <HorizontalBarChartCard
          title={`Top Products · ${label}`}
          subtitle="Net product sales after discounts and approved returns"
          data={chartData.topProducts}
          formatValue={(value) => money.format(value)}
        /> : null}
        {hasAttention ? <section className="chart-card attention-card">
          <div className="chart-heading">
            <div>
              <h3>Needs attention</h3>
            </div>
          </div>
          <div className="attention-metrics">
            {Number(summary.expenses) ? <div><span>Expenses · {label}</span><strong>{money.format(summary.expenses)}</strong></div> : null}
            {Number(summary.discounts) ? <div><span>Discount · {label}</span><strong>{money.format(summary.discounts)}</strong></div> : null}
            {Number(summary.low_stock_count) ? <Link className="attention-metric-link" to="/inventory" title="Open Inventory"><span>Low Stock · Current</span><strong>{summary.low_stock_count}</strong></Link> : null}
            {Number(summary.cash_variance) ? <div className="is-warning"><span>Cash Variance · {label}</span><strong>{money.format(summary.cash_variance)}</strong></div> : null}
            {exceptions.length ? <Link className="attention-metric-link" to="/owner/exceptions" title="Open Loss & Exceptions"><span>Requires Review · 30D</span><strong>{exceptions.length}</strong></Link> : null}
          </div>
          <p className="muted-text" style={{ marginTop: 10 }}>Sales and profit already include discounts and approved returns.</p>
        </section> : null}
      </div> : null}

      <div style={{ marginTop: 16 }}><SmartPurchaseAssistant/></div>

      {recommendations.length || exceptions.length ? <div className={recommendations.length && exceptions.length ? "settings-grid" : "owner-single-list"} style={{ marginTop: 16 }}>
        {recommendations.length ? <section className="panel">
          <div className="section-row"><h3>What Should I Do Next?</h3><Link to="/owner/recommendations">View all{recommendations.length > 4 ? ` (${recommendations.length})` : ""}</Link></div>
          {recommendations.slice(0, 4).map((row, index) => (
            <Link
              to={row.action_path || "/owner"}
              className="recommendation-row"
              key={`${row.recommendation_type}-${index}`}
            >
              <div><strong>{row.title}</strong><p>{row.message}</p></div>
              <span className={`priority ${String(row.priority).toLowerCase()}`}>{row.priority}</span>
            </Link>
          ))}
        </section> : null}
        {exceptions.length ? <section className="panel">
          <div className="section-row"><h3>Requires Review · 30D</h3><Link to="/owner/exceptions">Open all{exceptions.length > 4 ? ` (${exceptions.length})` : ""}</Link></div>
          {exceptions.slice(0, 4).map((row, index) => (
            <Link to="/owner/exceptions" className="recommendation-row" key={`${row.entity_id}-${index}`}>
              <div><strong>{String(row.exception_type || "").replaceAll("_", " ")}</strong><p>{row.summary}</p></div>
              <span className={`priority ${String(row.severity).toLowerCase()}`}>{row.severity}</span>
            </Link>
          ))}
        </section> : null}
      </div> : null}

      <div className="quick-action-grid">
        <Link className="quick-action" to="/owner/profit"><strong>Profit Intelligence</strong><span>Net revenue → FIFO COGS → expenses → operating profit</span></Link>
        <Link className="quick-action" to="/inventory/intelligence"><strong>Inventory Health</strong><span>Dead stock, stockout risk and return-adjusted reordering</span></Link>
        <Link className="quick-action" to="/purchasing/planner"><strong>Purchase Planner</strong><span>What to order, how much and by when, with dry days and festivals</span></Link>
        <Link className="quick-action" to="/owner/share"><strong>Share with Owner</strong><span>Prepare a reconciled WhatsApp operating summary</span></Link>
      </div>
    </div>
  );
}
