import { useState } from "react";
import { chipLabel, formatInr } from "../lib/scanBill";

// Floating mini bill pinned to the bottom of the full-screen camera scanner.
// It only displays the cart; adding, removing and paying still happen on the normal bill.
export default function ScanBillChip({ summary, feedback, onBackToBill }) {
  const [open, setOpen] = useState(false);
  const lines = Array.isArray(summary?.lines) ? summary.lines : [];
  const newestFirst = [...lines].reverse();

  return (
    <div className="scan-bill" data-open={open ? "true" : "false"}>
      <div className="scan-bill-feedback" role="status" aria-live="polite">
        {feedback?.text ? (
          <span className={feedback.ok ? "scan-bill-feedback-ok" : "scan-bill-feedback-bad"}>
            {feedback.ok ? "✓ " : "⚠ "}
            {feedback.text}
          </span>
        ) : null}
      </div>

      {open ? (
        <div className="scan-bill-sheet" role="region" aria-label="Scanned items">
          {newestFirst.length ? (
            <ul className="scan-bill-list">
              {newestFirst.map((line) => (
                <li key={line.id}>
                  <span className="scan-bill-line-name">{line.name}</span>
                  <span className="scan-bill-line-qty">
                    {line.qty} × {formatInr(line.unit)}
                  </span>
                  <strong className="scan-bill-line-amount">{formatInr(line.amount)}</strong>
                </li>
              ))}
            </ul>
          ) : (
            <p className="scan-bill-empty">Nothing scanned yet. Point the camera at a barcode.</p>
          )}
          {summary?.discount > 0 ? (
            <p className="scan-bill-discount">Discount −{formatInr(summary.discount)}</p>
          ) : null}
          <button type="button" className="scan-bill-back" onClick={onBackToBill}>
            Back to bill
          </button>
        </div>
      ) : null}

      <button
        type="button"
        className="scan-bill-chip"
        aria-expanded={open}
        aria-label={`Bill so far: ${chipLabel(summary)}, ${formatInr(summary?.total)}. ${open ? "Collapse" : "Show items"}`}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="scan-bill-count" key={summary?.count || 0}>
          {chipLabel(summary)}
        </span>
        <span className="scan-bill-total">{formatInr(summary?.total)}</span>
        <span className="scan-bill-caret" aria-hidden="true">
          {open ? "▾" : "▴"}
        </span>
      </button>
    </div>
  );
}
