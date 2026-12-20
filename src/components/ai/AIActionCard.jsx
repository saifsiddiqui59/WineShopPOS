import { useState } from "react";
import { Check, ExternalLink, MessageCircle, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../../lib/supabase";

const RS = (n) => (n === null || n === undefined || n === "" ? "–" : `₹${Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`);
const PRICE_FIELDS = new Set(["Selling price", "MRP", "Purchase price"]);

function whatsappUrl(mobile, text) {
  let digits = String(mobile || "").replace(/\D/g, "");
  if (digits.length === 10) digits = `91${digits}`;
  const msg = encodeURIComponent(String(text || ""));
  return digits ? `https://wa.me/${digits}?text=${msg}` : `https://wa.me/?text=${msg}`;
}

function Preview({ type, preview }) {
  if (!preview) return null;
  if (type === "PRODUCT_UPDATE" && Array.isArray(preview.changes)) {
    return (
      <table className="ai-action-table">
        <tbody>
          {preview.changes.map((c) => (
            <tr key={c.field}>
              <td>{c.field}</td>
              <td className="ai-action-before">{PRICE_FIELDS.has(c.field) ? RS(c.before) : String(c.before ?? "–")}</td>
              <td>→</td>
              <td className="ai-action-after">{PRICE_FIELDS.has(c.field) ? RS(c.after) : String(c.after ?? "–")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  if (type === "PURCHASE_ORDER_CREATE" && Array.isArray(preview.items)) {
    return (
      <>
        <table className="ai-action-table">
          <thead><tr><th>Product</th><th>Qty</th><th>Price</th><th>Total</th></tr></thead>
          <tbody>
            {preview.items.map((i) => (
              <tr key={i.product_id}>
                <td>{i.product}</td><td>{i.quantity}</td><td>{RS(i.purchase_price)}</td>
                <td>{RS(Number(i.quantity) * Number(i.purchase_price))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="ai-action-meta">Estimated total {RS(preview.estimated_total)}{preview.expected_date ? ` · Expected ${preview.expected_date}` : ""}</div>
      </>
    );
  }
  if ((type === "TELEGRAM_SEND" || type === "SUPPLIER_MESSAGE") && preview.message) {
    return (
      <>
        <div className="ai-action-message">{preview.message}</div>
        {type === "SUPPLIER_MESSAGE" ? <div className="ai-action-meta">{preview.supplier}{preview.mobile ? ` · ${preview.mobile}` : " · no mobile saved"}</div> : null}
      </>
    );
  }
  if (type === "STOCK_ADJUST" && preview.note) return <div className="ai-action-meta">{preview.note}</div>;
  return null;
}

export default function AIActionCard({ action, onDone }) {
  const navigate = useNavigate();
  const [state, setState] = useState(action.state || "PENDING");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(action.resultMessage || "");
  const [result, setResult] = useState(action.result || null);
  const [needsCode, setNeedsCode] = useState(Boolean(action.needsCode));
  const [code, setCode] = useState("");
  const [codeMsg, setCodeMsg] = useState(action.codeMsg || "");

  function finish(next, msg, res) {
    setState(next); setMessage(msg); setResult(res || null);
    onDone?.(action.action_id, { state: next, resultMessage: msg, result: res || null });
  }

  async function confirm(withCode = null) {
    if (busy || state !== "PENDING") return;
    // Open the WhatsApp window inside the tap itself, so the browser does not block it as a pop-up.
    const waWindow = action.action_type === "SUPPLIER_MESSAGE" ? window.open("", "_blank") : null;
    setBusy(true);
    try {
      const params = { p_action_id: action.action_id };
      if (withCode) params.p_code = withCode;
      const { data, error } = await supabase.rpc("ai_confirm_action_v1", params);
      if (error) throw error;
      if (!data?.ok && data?.needs_code) {
        waWindow?.close();
        setNeedsCode(true);
        setCodeMsg(data.message || "Type the code sent to your Telegram.");
        if (withCode) setCode("");
        onDone?.(action.action_id, { needsCode: true, codeMsg: data.message || "" });
        return;
      }
      if (!data?.ok) {
        waWindow?.close();
        finish(data?.status === "DONE" ? "DONE" : (data?.status === "CANCELLED" ? "CANCELLED" : "FAILED"), data?.message || "This change could not be applied.");
        return;
      }
      const res = data.result || {};
      if (res.open_whatsapp) {
        const url = whatsappUrl(res.mobile, res.message);
        if (waWindow) waWindow.location.href = url; else window.open(url, "_blank");
        finish("DONE", "WhatsApp opened with the message. Press Send in WhatsApp.", res);
      } else if (action.action_type === "STOCK_ADJUST") {
        finish("DONE", `Done. Stock is now ${res.stock_after}.`, res);
      } else if (action.action_type === "PURCHASE_ORDER_CREATE") {
        finish("DONE", `Draft purchase order ${res.po_number || ""} saved. Nothing was sent to the supplier.`, res);
      } else if (action.action_type === "TELEGRAM_SEND") {
        finish("DONE", "Sent to your Telegram.", res);
      } else {
        finish("DONE", "Done.", res);
      }
      if (data.note) setMessage((m) => `${m} ${data.note}`);
    } catch (e) {
      waWindow?.close();
      finish("FAILED", e?.message || "This change could not be applied.");
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (busy || state !== "PENDING") return;
    setBusy(true);
    try { await supabase.rpc("ai_cancel_action_v1", { p_action_id: action.action_id }); } catch {}
    setBusy(false);
    finish("CANCELLED", "Cancelled. Nothing was changed.");
  }

  return (
    <div className={`ai-action-card ai-action-${state.toLowerCase()}`}>
      <div className="ai-action-title">{action.title}</div>
      <div className="ai-action-summary">{action.summary}</div>
      <Preview type={action.action_type} preview={action.preview}/>
      {state === "PENDING" && needsCode ? (
        <form className="ai-action-code" onSubmit={(e) => { e.preventDefault(); if (code.trim().length === 6) confirm(code.trim()); }}>
          <div className="ai-action-meta">{codeMsg}</div>
          <div className="ai-action-buttons">
            <input
              className="ai-action-code-input"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="6-digit code"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              disabled={busy}
              autoFocus
            />
            <button type="submit" className="btn btn-primary" disabled={busy || code.length !== 6}><Check size={14}/> {busy ? "Checking…" : "Apply change"}</button>
            <button type="button" className="btn" onClick={() => confirm(null)} disabled={busy}>Send new code</button>
            <button type="button" className="btn" onClick={cancel} disabled={busy}><X size={14}/> Cancel</button>
          </div>
        </form>
      ) : state === "PENDING" ? (
        <div className="ai-action-buttons">
          <button type="button" className="btn btn-primary" onClick={() => confirm(null)} disabled={busy}>
            {action.action_type === "SUPPLIER_MESSAGE" ? <MessageCircle size={14}/> : <Check size={14}/>}
            {busy ? "Working…" : action.action_type === "SUPPLIER_MESSAGE" ? "Open in WhatsApp" : "Confirm"}
          </button>
          <button type="button" className="btn" onClick={cancel} disabled={busy}><X size={14}/> Cancel</button>
        </div>
      ) : (
        <div className="ai-action-result">
          <span>{message}</span>
          {state === "DONE" && result?.open_path ? (
            <button type="button" onClick={() => navigate(result.open_path)}>Open purchase orders <ExternalLink size={13}/></button>
          ) : null}
        </div>
      )}
    </div>
  );
}
