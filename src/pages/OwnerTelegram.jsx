import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import PageHeader from "../components/ui/PageHeader";

const KIND_LABELS = {
  TEST: "Test message",
  PURCHASE_SUMMARY: "Purchase summary",
  TODAY: "Today so far",
  SHIFT_CLOSED: "Shift closed",
  SHIFT_CLOSE_REQUESTED: "Shift waiting for approval",
};
const STATUS_LABELS = { PENDING: "Queued", SENDING: "Sending", SENT: "Sent", FAILED: "Failed" };

function when(value) {
  if (!value) return "";
  return new Date(value).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export default function OwnerTelegram() {
  const [status, setStatus] = useState(null);
  const [link, setLink] = useState(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const linkRef = useRef(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("telegram_status_v1");
    if (error) { setMsg(error.message || "Unable to load Telegram settings."); return; }
    setStatus(data || {});
    // A connect link is open and a chat linked after it was made: done, send a test message.
    const open = linkRef.current;
    const list = Array.isArray(data?.chats) ? data.chats : [];
    if (open && list.some((c) => !open.known.includes(`${c.id}:${c.linked_at}`))) {
      linkRef.current = null;
      setLink(null);
      setMsg("Telegram connected. A test message is on its way.");
      await supabase.rpc("telegram_send_now_v1", { p_kind: "TEST" });
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    supabase.rpc("telegram_status_v1").then(({ data, error }) => {
      if (cancelled) return;
      if (error) setMsg(error.message || "Unable to load Telegram settings.");
      else setStatus(data || {});
    });
    return () => { cancelled = true; };
  }, []);

  // While a connect link is open, check every few seconds so the new chat shows up by itself.
  useEffect(() => {
    if (!link) return undefined;
    const t = setInterval(() => { void load(); }, 4000);
    return () => clearInterval(t);
  }, [link, load]);

  const chats = Array.isArray(status?.chats) ? status.chats : [];
  const recent = Array.isArray(status?.recent) ? status.recent : [];

  async function connect() {
    setBusy(true);
    setMsg("");
    const { data, error } = await supabase.rpc("telegram_create_link_code_v1", { p_app_url: window.location.origin });
    setBusy(false);
    if (error) { setMsg(error.message || "Unable to create a connect link."); return; }
    const next = { ...data, known: chats.map((c) => `${c.id}:${c.linked_at}`) };
    linkRef.current = next;
    setLink(next);
    window.open(data.url, "_blank", "noopener,noreferrer");
  }

  async function sendNow(kind) {
    setBusy(true);
    const { data, error } = await supabase.rpc("telegram_send_now_v1", { p_kind: kind });
    setBusy(false);
    if (error) setMsg(error.message);
    else setMsg(Number(data) > 0 ? `${KIND_LABELS[kind]} sent to ${data} chat${Number(data) === 1 ? "" : "s"}.` : "No connected chat wants this message. Turn a chat on first.");
    setTimeout(load, 2500);
  }

  async function update(chat, patch) {
    const next = { ...chat, ...patch };
    const { error } = await supabase.rpc("telegram_update_chat_v1", {
      p_id: chat.id, p_enabled: next.enabled, p_shift_alerts: next.shift_alerts, p_purchase_summary: next.purchase_summary,
    });
    if (error) setMsg(error.message);
    await load();
  }

  async function remove(chat) {
    if (!window.confirm(`Disconnect ${chat.display_name || "this chat"} from Telegram alerts?`)) return;
    const { error } = await supabase.rpc("telegram_remove_chat_v1", { p_id: chat.id });
    setMsg(error ? error.message : "Chat disconnected.");
    await load();
  }

  const bot = status?.bot_username;

  return <div>
    <PageHeader title="Telegram Alerts" subtitle="Free owner alerts on Telegram: shift summaries and the daily purchase plan, sent automatically."/>
    {msg ? <div className="purchase-message">{msg}</div> : null}
    {status && !status.ready ? <div className="purchase-message">The Telegram bot is not set up on the server yet.</div> : null}

    <div className="settings-grid" style={{ marginTop: 16 }}>
      <section className="panel">
        <h3>Connected chats</h3>
        {chats.length === 0 ? <p className="muted-text">No Telegram chat is connected yet.</p> : chats.map((c) =>
          <div key={c.id} style={{ borderTop: "1px solid var(--border, #e5e7eb)", padding: "10px 0" }}>
            <strong>{c.display_name || "Telegram chat"}</strong>
            <span className="muted-text"> · connected {when(c.linked_at)}</span>
            {!c.enabled && c.disabled_reason ? <div className="muted-text">Stopped: {c.disabled_reason}</div> : null}
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 6 }}>
              <label><input type="checkbox" checked={c.enabled} onChange={(e) => update(c, { enabled: e.target.checked })}/> Alerts on</label>
              <label><input type="checkbox" checked={c.shift_alerts} disabled={!c.enabled} onChange={(e) => update(c, { shift_alerts: e.target.checked })}/> Shift summaries</label>
              <label><input type="checkbox" checked={c.purchase_summary} disabled={!c.enabled} onChange={(e) => update(c, { purchase_summary: e.target.checked })}/> 9 AM purchase summary</label>
              <button type="button" className="secondary-button" onClick={() => remove(c)}>Disconnect</button>
            </div>
          </div>)}
        <div className="filter-bar" style={{ marginTop: 12 }}>
          <button type="button" className="primary-button" onClick={connect} disabled={busy || !status?.ready}>{chats.length ? "Connect another chat" : "Connect Telegram"}</button>
          {chats.length ? <>
            <button type="button" className="secondary-button" onClick={() => sendNow("TEST")} disabled={busy}>Send test</button>
            <button type="button" className="secondary-button" onClick={() => sendNow("PURCHASE_SUMMARY")} disabled={busy}>Send purchase summary now</button>
            <button type="button" className="secondary-button" onClick={() => sendNow("TODAY")} disabled={busy}>Send today so far</button>
          </> : null}
        </div>
        {link ? <p className="muted-text">Telegram should open now. Press <strong>Start</strong> in the chat with @{bot}. If it did not open, <a href={link.url} target="_blank" rel="noopener noreferrer">tap here</a>. This link works once and expires in 30 minutes.</p> : null}
      </section>

      <section className="panel">
        <h3>What you get</h3>
        <ul>
          <li>When a cashier asks to close a shift, and again when the shift is closed: bills, sales, cash / UPI / card and any cash difference.</li>
          <li>Every morning at 9 AM: the purchase summary with what to order today.</li>
          <li>Any time, in the bot: <code>/plan</code> for the purchase summary, <code>/today</code> for today's sales.</li>
        </ul>
        <p className="muted-text">Supplier orders are never sent automatically. In Purchase Planner, the Telegram button opens Telegram so you choose the supplier and press send yourself.</p>
        <p className="muted-text">To stop, untick Alerts on here, or send <code>/stop</code> to {bot ? `@${bot}` : "the bot"}.</p>
      </section>

      <section className="panel">
        <h3>Recent messages</h3>
        {recent.length === 0 ? <p className="muted-text">Nothing sent yet.</p> :
          <table className="data-table"><thead><tr><th>Message</th><th>Status</th><th>Time</th></tr></thead><tbody>
            {recent.map((r, i) => <tr key={i}>
              <td>{KIND_LABELS[r.kind] || r.kind}</td>
              <td title={r.last_error || ""}>{STATUS_LABELS[r.status] || r.status}{r.status === "PENDING" && r.last_error ? " (will retry)" : ""}</td>
              <td>{when(r.sent_at || r.created_at)}</td>
            </tr>)}
          </tbody></table>}
        <button type="button" className="secondary-button" style={{ marginTop: 8 }} onClick={load}>Refresh</button>
      </section>
    </div>
  </div>;
}
