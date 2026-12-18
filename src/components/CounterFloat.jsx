import { IDLE_CHOICES, formatRupees } from "../lib/counterFloat";

// Self-contained styles for the small window (it is a separate document, so the app CSS
// does not reach it). Plain CSS so the shared theme can replace the colours later.
export const FLOAT_CSS = `
html,body{margin:0;height:100%;background:#180b12;color:#fff7ea;font-family:system-ui,"Segoe UI",Roboto,sans-serif}
.cf{box-sizing:border-box;height:100%;display:flex;flex-direction:column;gap:6px;padding:8px 12px 10px;border-top:3px solid #8a1c3d;user-select:none}
.cf-top{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:11px;color:#d9c4b0}
.cf-dot::before{content:"\\25CB  "}
.cf-on::before{content:"\\25CF  ";color:#7ee2a1}
.cf-main{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:2px}
.cf-ready{font-size:22px;font-weight:700;color:#f3c969}
.cf-sub{font-size:12px;color:#d9c4b0}
.cf-count{font-size:14px;font-weight:600;color:#d9c4b0}
.cf-total{font-size:34px;font-weight:800;color:#f3c969;font-variant-numeric:tabular-nums;line-height:1.05}
.cf-list{margin:4px 0 0;padding:0;list-style:none;overflow-y:auto;max-height:max(64px,calc(100vh - 196px));font-size:12px}
.cf-list li{display:flex;justify-content:space-between;gap:8px;padding:2px 0;border-bottom:1px solid rgba(255,255,255,.08)}
.cf-list span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cf-fb{min-height:16px;font-size:12px;font-weight:600}
.cf-ok{color:#7ee2a1}
.cf-bad{color:#ff9b9b}
.cf-actions{display:flex;gap:8px}
.cf-actions button{flex:1;min-height:40px;border:0;border-radius:10px;font:inherit;font-weight:700;cursor:pointer;background:#3a2530;color:#fff7ea}
.cf-actions button:focus-visible{outline:2px solid #f3c969;outline-offset:2px}
.cf-actions .cf-open{background:#8a1c3d}
`;

export function FloatView({ mode, phase, summary, feedback, listening, countdown, canRestore, onRestore, onOpenApp, onNewSale }) {
  const release = (event, action) => {
    // Give focus back so a scanner's trailing Enter can never "press" this button.
    event.currentTarget.blur();
    action?.();
  };
  // Newest first. All lines are listed; the window grows to fit them and scrolls past its cap.
  const latest = [...summary.lines].reverse();
  const done = phase === "DONE";

  return (
    <div className={`cf cf-${mode.toLowerCase()}`}>
      <div className="cf-top">
        <span>WineShop bill</span>
        <span className={listening ? "cf-dot cf-on" : "cf-dot"}>{listening ? "Scanner ready" : "Click here, then scan"}</span>
      </div>

      <div className="cf-main">
        {mode === "READY" ? (
          <>
            <div className="cf-ready">Ready to bill</div>
            <div className="cf-sub">Scan a bottle to start</div>
          </>
        ) : null}
        {mode === "BUILDING" ? (
          <>
            <div className="cf-count">
              {summary.count} {summary.count === 1 ? "item" : "items"}
            </div>
            <div className="cf-total">{formatRupees(summary.total)}</div>
            <ul className="cf-list">
              {latest.map((line) => (
                <li key={line.id}>
                  <span>
                    {line.qty} × {line.name}
                  </span>
                  <b>{formatRupees(line.amount)}</b>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        {mode === "LOCKED" ? (
          <>
            <div className="cf-ready">{done ? "Sale completed" : "Checkout in progress"}</div>
            <div className="cf-sub">{done ? "Press New sale for the next customer" : "Finish it in the app"}</div>
          </>
        ) : null}
      </div>

      <div className="cf-fb" role="status" aria-live="polite">
        {feedback ? (
          <span className={feedback.ok ? "cf-ok" : "cf-bad"}>
            {feedback.ok ? "✓ " : "⚠ "}
            {feedback.text}
          </span>
        ) : countdown ? (
          <span className="cf-sub">Clears if idle in {countdown}</span>
        ) : null}
      </div>

      <div className="cf-actions">
        {canRestore ? (
          <button type="button" onClick={(e) => release(e, onRestore)}>
            Restore last bill
          </button>
        ) : null}
        {done ? (
          <button type="button" onClick={(e) => release(e, onNewSale)}>
            New sale
          </button>
        ) : null}
        <button type="button" className="cf-open" onClick={(e) => release(e, onOpenApp)}>
          Open app
        </button>
      </div>
    </div>
  );
}

// The small control box shown inside the POS page (the floating window itself is `portal`).
export function CounterFloatPanel({ float }) {
  return (
    <section className="panel counter-float-panel">
      <div className="counter-float-head">
        <strong>Floating bill</strong>
        <span>A small always-on-top window for the counter PC. It shows the scanned items and total, and clears itself when idle.</span>
      </div>
      {!float.supported ? (
        <p className="muted-text">This browser cannot show a floating window. Use Microsoft Edge or Chrome on the counter PC.</p>
      ) : (
        <div className="button-row">
          <button type="button" className="primary-button" onClick={float.isOpen ? float.closeFloat : float.openFloat}>
            {float.isOpen ? "Close floating bill" : "Open floating bill"}
          </button>
          <label className="counter-float-idle">
            Clear idle bill after
            <select value={float.idleMinutes} onChange={(event) => float.changeIdle(event.target.value)}>
              {IDLE_CHOICES.map((minutes) => (
                <option key={minutes} value={minutes}>
                  {minutes ? `${minutes} min` : "Never"}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {float.error ? <p className="purchase-message error">{float.error}</p> : null}
      {float.isOpen ? (
        <p className="muted-text">
          Click the floating window once so it can hear the scanner. The browser cannot read scans while another app (such as the CCTV software) has the keyboard focus.
        </p>
      ) : null}
    </section>
  );
}
