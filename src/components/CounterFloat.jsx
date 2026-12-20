import { IDLE_CHOICES, formatRupees } from "../lib/counterFloat";

// Self-contained styles for the small window (it is a separate document, so the app CSS
// does not reach it). Plain CSS so the shared theme can replace the colours later.
export const FLOAT_CSS = `
:root{--bg:#FFFCF7;--well:#EFE7DA;--hover:#F4EBDD;--text:#241A1C;--muted:#68575B;--subtle:#746266;--border:#D8CBBB;--strong:#A89482;
  --primary:#6E1734;--primary-hover:#571027;--primary-active:#420A1D;--soft:#F1DFE2;--soft-text:#6E1734;--on-primary:#FFF9F0;
  --accent:#8B5E13;--focus:#8B5E13;--ok:#176B45;--ok-soft:#E2F1E8;--warn:#7A4B00;--warn-soft:#F7EACB;--bad:#A52734;color-scheme:light}
html[data-theme="dark"]{--bg:#181316;--well:#0B090A;--hover:#2B2025;--text:#F8F0E7;--muted:#C4B5B3;--subtle:#AA9998;--border:#403237;--strong:#675057;
  --primary:#A43B5B;--primary-hover:#BC4C6E;--primary-active:#8E2D4B;--soft:#351B25;--soft-text:#F1B8C6;--accent:#D7B56D;--focus:#F2C66D;
  --ok:#6ED7A4;--ok-soft:#153027;--warn:#F4C56A;--warn-soft:#352A17;--bad:#FF929B;color-scheme:dark}
html,body{margin:0;height:100%;background:var(--bg);color:var(--text);font-family:"DM Sans",system-ui,"Segoe UI",Roboto,sans-serif}
*{box-sizing:border-box}
.cf{height:100%;display:grid;grid-template-rows:28px minmax(0,1fr) 56px 36px;row-gap:10px;padding:12px;border:1px solid var(--strong);user-select:none;font-variant-numeric:tabular-nums}
.cf.cf-building{grid-template-rows:28px minmax(0,1fr) 34px 56px 30px 40px;row-gap:8px}
.cf-quick{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.cf-quick button{height:34px;border-radius:9px;border:1px solid var(--strong);background:var(--bg);color:var(--text);font:inherit;font-size:13px;font-weight:700;cursor:pointer}
.cf-quick button:hover{background:var(--hover)}
.cf-quick button.is-off{opacity:.5;border-style:dashed}
.cf-quick button.is-low{border-color:var(--warn)}
.cf-pay{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.cf-pay button{height:30px;border-radius:8px;border:1px solid var(--strong);background:transparent;color:var(--muted);font:inherit;font-size:11px;font-weight:800;letter-spacing:.06em;cursor:pointer}
.cf-pay button[aria-pressed="true"]{background:var(--soft);color:var(--soft-text);border-color:var(--primary)}
.cf-quick button:focus-visible,.cf-pay button:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
.cf-actions .cf-complete{flex:2.4;height:40px;font-size:14px;font-weight:800;background:var(--primary);color:var(--on-primary);border-color:var(--primary)}
.cf-actions .cf-complete:hover{background:var(--primary-hover)}
.cf-actions .cf-complete.is-blocked{opacity:.6}
.cf-building .cf-actions button{height:40px}
.cf-top{display:flex;justify-content:space-between;align-items:center;gap:8px;min-width:0}
.cf-pill{display:inline-flex;align-items:center;gap:6px;height:24px;padding:0 10px;border-radius:999px;font-size:11px;line-height:14px;font-weight:700;border:1px solid currentColor;white-space:nowrap}
.cf-pill::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor}
.cf-pill.ready{background:var(--ok-soft);color:var(--ok)}
.cf-pill.idle{background:var(--well);color:var(--muted)}
.cf-pill.locked{background:var(--warn-soft);color:var(--warn)}
.cf-pill.done{background:var(--soft);color:var(--soft-text);border-color:var(--primary)}
.cf-meta{font-size:12px;line-height:16px;font-weight:600;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.cf-meta .cf-ok{color:var(--ok)}
.cf-meta .cf-bad{color:var(--bad)}
.cf-main{min-height:0;display:flex;flex-direction:column}
.cf-empty{margin:auto;text-align:center;font-size:12px;line-height:16px;font-weight:500;color:var(--muted)}
.cf-empty strong{display:block;font-size:14px;line-height:20px;color:var(--text);margin-bottom:2px}
.cf-list{margin:0;padding:0;list-style:none;overflow-y:auto;max-height:max(84px,calc(100vh - 176px));scrollbar-width:thin;scrollbar-color:var(--strong) transparent}
.cf-building .cf-list{max-height:max(84px,calc(100vh - 256px))}
.cf-list li{height:21px;display:grid;grid-template-columns:minmax(0,1fr) 32px 76px;column-gap:8px;align-items:center;border-bottom:1px solid var(--border)}
.cf-list li:last-child{border-bottom:0}
.cf-list li:hover{background:var(--hover)}
.cf-name{font-size:12px;line-height:15px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cf-qty{font-size:11px;line-height:15px;font-weight:600;color:var(--muted);text-align:right}
.cf-amt{font-size:12px;line-height:15px;font-weight:700;text-align:right}
.cf-total{display:grid;grid-template-columns:1fr auto;align-items:center;padding:8px 10px;background:var(--well);border:1px solid var(--border);border-left:3px solid var(--accent);border-radius:10px}
.cf-total span{font-size:10px;line-height:12px;font-weight:700;letter-spacing:.08em;color:var(--muted)}
.cf-total b{font-size:28px;line-height:32px;font-weight:700}
.cf-actions{display:flex;gap:8px}
.cf-actions button{flex:1;height:36px;border-radius:10px;font:inherit;font-size:12px;line-height:16px;font-weight:600;cursor:pointer;background:transparent;color:var(--soft-text);border:1px solid transparent}
.cf-actions button:hover{background:var(--soft)}
.cf-actions .cf-secondary{background:var(--bg);color:var(--primary);border-color:var(--strong)}
html[data-theme="dark"] .cf-actions .cf-secondary{color:var(--text)}
.cf-actions .cf-secondary:hover{background:var(--hover)}
.cf-actions .cf-open{background:var(--primary);color:var(--on-primary);border-color:var(--primary)}
.cf-actions .cf-open:hover{background:var(--primary-hover)}
.cf-actions .cf-open:active{background:var(--primary-active)}
.cf-actions button:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
@media (prefers-reduced-motion:no-preference){.cf-list li{transition:background-color .12s}}
`;

export function FloatView({ mode, phase, summary, feedback, listening, countdown, canRestore, onRestore, onOpenApp, onNewSale,
  quickItems = [], onQuickAdd, paymentMethod = "CASH", onPaymentMethod, sale = {}, onCompleteSale }) {
  const release = (event, action) => {
    // Give focus back so a scanner's trailing Enter can never "press" this button.
    event.currentTarget.blur();
    action?.();
  };
  // Newest first. All lines are listed; the window grows to fit them and scrolls past its cap.
  const latest = [...summary.lines].reverse();
  const done = phase === "DONE";
  const building = mode === "BUILDING";

  const pill = done ? ["done", "Sale done"] : mode === "LOCKED" ? ["locked", "Locked"] : listening ? ["ready", "Scanner ready"] : ["idle", "Click here, then scan"];
  const meta = feedback
    ? <span className={feedback.ok ? "cf-ok" : "cf-bad"}>{feedback.ok ? "✓ " : "⚠ "}{feedback.text}</span>
    : countdown
      ? `Clears if idle in ${countdown}`
      : building ? `${summary.count} ${summary.count === 1 ? "item" : "items"}` : "";

  return (
    <div className={`cf cf-${mode.toLowerCase()}`}>
      <div className="cf-top">
        <span className={`cf-pill ${pill[0]}`}>{pill[1]}</span>
        <span className="cf-meta" role="status" aria-live="polite">{meta}</span>
      </div>

      <div className="cf-main">
        {building ? (
          <ul className="cf-list">
            {latest.map((line) => (
              <li key={line.id}>
                <span className="cf-name">{line.name}</span>
                <span className="cf-qty">{line.qty}×</span>
                <span className="cf-amt">{formatRupees(line.amount)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="cf-empty">
            {mode === "READY" ? <><strong>Ready to bill</strong>Waiting for first scan</> : null}
            {mode === "LOCKED" ? <><strong>{done ? "Sale completed" : "Checkout in progress"}</strong>{done ? "Press New sale for the next customer" : "Please wait…"}</> : null}
          </div>
        )}
      </div>

      {building ? (
        <div className="cf-quick" aria-label="Quick add">
          {quickItems.map((item) => {
            const ready = item.status === "READY";
            const title = ready ? `${item.product.name} · ${item.stock ?? "?"} left` : item.status === "AMBIGUOUS" ? "Several products match this price" : "Not set up yet";
            return (
              <button
                key={item.price}
                type="button"
                className={ready ? (item.low ? "is-low" : "") : "is-off"}
                title={title}
                aria-label={`Add ₹${item.price} item`}
                onClick={(e) => release(e, () => onQuickAdd?.(item))}
              >
                +₹{item.price}
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="cf-total"><span>GRAND TOTAL</span><b>{formatRupees(building ? summary.total : 0)}</b></div>

      {building ? (
        <div className="cf-pay" role="group" aria-label="Payment method">
          {["CASH", "UPI", "CARD"].map((method) => (
            <button key={method} type="button" aria-pressed={paymentMethod === method} onClick={(e) => release(e, () => onPaymentMethod?.(method))}>
              {method}
            </button>
          ))}
        </div>
      ) : null}

      <div className="cf-actions">
        {canRestore ? (
          <button type="button" className="cf-secondary" onClick={(e) => release(e, onRestore)}>
            Restore
          </button>
        ) : null}
        {done ? (
          <button type="button" className="cf-secondary" onClick={(e) => release(e, onNewSale)}>
            New sale
          </button>
        ) : null}
        {building ? (
          <button
            type="button"
            className={sale.blocked ? "cf-complete is-blocked" : "cf-complete"}
            title={sale.blocked || undefined}
            onClick={(e) => release(e, onCompleteSale)}
          >
            {sale.label || `Complete sale · ${formatRupees(summary.total)}`}
          </button>
        ) : null}
        <button type="button" className={building ? "cf-secondary" : "cf-open"} onClick={(e) => release(e, onOpenApp)}>
          {building ? "App" : "Open app"}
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
        <span className="pos-help">A small always-on-top window for the counter PC. It shows the scanned items and total, has ₹5/10/15/20 quick add and Complete sale, and clears itself when idle.</span>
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
