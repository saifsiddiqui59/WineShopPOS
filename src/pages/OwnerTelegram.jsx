import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import PageHeader from "../components/ui/PageHeader";
import { useAuth } from "../context/AuthContext";

const KIND_LABELS = {
  TEST: "Test message",
  PURCHASE_SUMMARY: "Purchase summary",
  TODAY: "Today so far",
  SHIFT_CLOSED: "Shift closed",
  SHIFT_CLOSE_REQUESTED: "Shift waiting for approval",
  MESSAGE: "Your message",
  SUPPLIER_ORDER: "Purchase order",
};
const STATUS_LABELS = { PENDING: "Queued", SENDING: "Sending", SENT: "Sent", FAILED: "Failed" };
const ROW = { borderTop: "1px solid var(--border, #e5e7eb)", padding: "10px 0" };

function when(value) {
  if (!value) return "";
  return new Date(value).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

function chatName(c) {
  return c.label || c.supplier_name || c.display_name || "Telegram chat";
}

function chatKind(c) {
  if (c.supplier_id) return "Supplier";
  return c.chat_type === "group" ? "Group" : "Person";
}

function waLink(phone, text) {
  let digits = String(phone || "").replace(/\D/g, "");
  if (digits.length === 10) digits = `91${digits}`;
  return `${digits.length >= 11 ? `https://wa.me/${digits}` : "https://wa.me/"}?text=${encodeURIComponent(text)}`;
}

function inviteText(inv, shopName) {
  const shop = shopName || "our shop";
  const hello = inv.label ? `Hello ${inv.label},` : "Hello,";
  return inv.supplier_id
    ? `${hello} ${shop} will send purchase orders to you on Telegram. Please tap this link once and press Start:`
    : `${hello} please tap this link once and press Start to get ${shop} alerts on Telegram (free):`;
}

const EMPTY_FORM = { type: "PERSON", label: "", phone: "", supplierId: "" };

export default function OwnerTelegram({sakshDraft=null}={}) {
  const { profile } = useAuth();
  const shopName = String(profile?.shop_name || "").replace(/\s+/g, " ").trim();
  const [status, setStatus] = useState(null);
  const [suppliers, setSuppliers] = useState([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [invite, setInvite] = useState(null);
  const [selfLink, setSelfLink] = useState(null);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState(null); // null = default selection (all team chats)

  const selfRef = useRef(null);
  const importedDraft=useRef(null);
  const sendLock=useRef(false);
  useEffect(()=>{if(sakshDraft?.id&&importedDraft.current!==sakshDraft.id){importedDraft.current=sakshDraft.id;setText(String(sakshDraft.text||"").slice(0,4000));setPicked(new Set());}},[sakshDraft?.id]);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("telegram_status_v1");
    if (error) { setMsg(error.message || "Unable to load Telegram settings."); return; }
    setStatus(data || {});
    // "Connect my Telegram" link is open and a chat linked after it was made: done, send a test message.
    const open = selfRef.current;
    const list = Array.isArray(data?.chats) ? data.chats : [];
    if (open && list.some((c) => !open.known.includes(`${c.id}:${c.linked_at}`))) {
      selfRef.current = null;
      setSelfLink(null);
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
    supabase.from("suppliers").select("id,supplier_name,mobile,active").order("supplier_name").then(({ data }) => {
      if (!cancelled) setSuppliers((data || []).filter((s) => s.active !== false));
    });
    return () => { cancelled = true; };
  }, []);

  const chats = useMemo(() => (Array.isArray(status?.chats) ? status.chats : []), [status]);
  const pending = Array.isArray(status?.pending) ? status.pending : [];
  const recent = Array.isArray(status?.recent) ? status.recent : [];
  const team = chats.filter((c) => !c.supplier_id);
  const supplierChats = chats.filter((c) => c.supplier_id);
  const waiting = Boolean(selfLink) || pending.length > 0;

  // While an invite is waiting, check every few seconds so a new person or group shows up by itself.
  useEffect(() => {
    if (!waiting) return undefined;
    const t = setInterval(() => { if (!document.hidden) void load(); }, 5000);
    return () => clearInterval(t);
  }, [waiting, load]);

  const selected = picked ?? new Set(team.filter((c) => c.enabled).map((c) => c.id));

  async function connectSelf() {
    setBusy(true);
    setMsg("");
    const { data, error } = await supabase.rpc("telegram_create_link_code_v1", { p_app_url: window.location.origin });
    setBusy(false);
    if (error) { setMsg(error.message || "Unable to create a connect link."); return; }
    const next = { ...data, known: chats.map((c) => `${c.id}:${c.linked_at}`) };
    selfRef.current = next;
    setSelfLink(next);
    window.open(data.url, "_blank", "noopener,noreferrer");
  }

  async function createInvite(e) {
    e.preventDefault();
    if (form.type === "SUPPLIER" && !form.supplierId) { setMsg("Choose a supplier first."); return; }
    if (form.type === "PERSON" && !form.label.trim()) { setMsg("Type the person's name first."); return; }
    setBusy(true);
    setMsg("");
    const supplier = suppliers.find((s) => s.id === form.supplierId);
    const { data, error } = await supabase.rpc("telegram_create_invite_v1", {
      p_app_url: window.location.origin,
      p_label: form.type === "SUPPLIER" ? (supplier?.supplier_name || null) : (form.label.trim() || null),
      p_phone: form.type === "GROUP" ? null : (form.phone.trim() || null),
      p_supplier_id: form.type === "SUPPLIER" ? form.supplierId : null,
      p_group: form.type === "GROUP",
    });
    setBusy(false);
    if (error) { setMsg(error.message || "Unable to create an invite."); return; }
    setInvite({ ...data, is_group: form.type === "GROUP", supplier_id: form.type === "SUPPLIER" ? form.supplierId : null });
    setForm(EMPTY_FORM);
    await load();
  }

  async function cancelInvite(code) {
    const { error } = await supabase.rpc("telegram_cancel_invite_v1", { p_code: code });
    if (error) setMsg(error.message);
    if (invite?.code === code) setInvite(null);
    await load();
  }

  async function copy(value) {
    try { await navigator.clipboard.writeText(value); setMsg("Link copied."); }
    catch { window.prompt("Copy this link:", value); }
  }

  async function sendNow(kind) {
    setBusy(true);
    const { data, error } = await supabase.rpc("telegram_send_now_v1", { p_kind: kind });
    setBusy(false);
    if (error) setMsg(error.message);
    else setMsg(Number(data) > 0 ? `${KIND_LABELS[kind]} sent to ${data} chat${Number(data) === 1 ? "" : "s"}.` : "No connected chat wants this message. Turn a chat on first.");
    setTimeout(load, 2500);
  }

  async function sendMessage(e) {
    e.preventDefault();
    const ids = [...selected].filter((id) => chats.some((c) => c.id === id && c.enabled));
    if (!text.trim()) { setMsg("Type a message first."); return; }
    if (!ids.length) { setMsg("Tick at least one recipient."); return; }
    if(sendLock.current||busy)return;
    if(sakshDraft&&!window.confirm("Send this message to the "+ids.length+" selected Telegram recipient(s)?"))return;
    sendLock.current=true;setBusy(true);
    try{
      const { data, error } = await supabase.rpc("telegram_send_message_v1", { p_chat_ids: ids, p_text: text });
      if(error){setMsg(error.message+" Check recent messages before retrying.");return;}
      setMsg("Message queued for "+Number(data||0)+" chat(s). Check recent messages for delivery status.");
      setText("");setTimeout(load,2500);
    }catch{setMsg("Message outcome unknown. Check recent messages before retrying.");}
    finally{sendLock.current=false;setBusy(false);}
  }

  function toggle(id, on) {
    const next = new Set(selected);
    if (on) next.add(id); else next.delete(id);
    setPicked(next);
  }

  async function update(chat, patch) {
    const next = { ...chat, ...patch };
    const { error } = await supabase.rpc("telegram_update_chat_v1", {
      p_id: chat.id, p_enabled: next.enabled, p_shift_alerts: next.shift_alerts, p_purchase_summary: next.purchase_summary,
    });
    if (error) setMsg(error.message);
    await load();
  }

  async function setApprover(chat, on) {
    if (on && !window.confirm(`${chatName(chat)} will get the code that approves AI Manager changes to stock, prices and orders. Continue?`)) return;
    const { error } = await supabase.rpc("telegram_set_approver_v1", { p_id: chat.id, p_on: on });
    if (error) setMsg(error.message);
    await load();
  }

  async function rename(chat) {
    const label = window.prompt("Name for this recipient:", chatName(chat));
    if (label === null) return;
    const { error } = await supabase.rpc("telegram_rename_chat_v1", { p_id: chat.id, p_label: label });
    if (error) setMsg(error.message);
    await load();
  }

  async function remove(chat) {
    if (!window.confirm(`Remove ${chatName(chat)} from Telegram?`)) return;
    const { error } = await supabase.rpc("telegram_remove_chat_v1", { p_id: chat.id });
    setMsg(error ? error.message : "Removed.");
    await load();
  }

  const bot = status?.bot_username;
  const ready = Boolean(status?.ready);

  function chatRow(c) {
    return <div key={c.id} style={ROW}>
      <strong>{chatName(c)}</strong>
      <span className="muted-text"> · {chatKind(c)}{c.phone ? ` · ${c.phone}` : ""}{c.label && c.display_name && c.display_name !== c.label ? ` · Telegram: ${c.display_name}` : ""} · joined {when(c.linked_at)}</span>
      {!c.enabled && c.disabled_reason ? <div className="muted-text">Stopped: {c.disabled_reason}</div> : null}
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 6, alignItems: "center" }}>
        <label><input type="checkbox" checked={c.enabled} onChange={(e) => update(c, { enabled: e.target.checked })}/> {c.supplier_id ? "Orders on" : "Alerts on"}</label>
        {c.supplier_id ? <span className="muted-text">Gets only the purchase orders you send.</span> : <>
          <label><input type="checkbox" checked={c.shift_alerts} disabled={!c.enabled} onChange={(e) => update(c, { shift_alerts: e.target.checked })}/> Shift summaries</label>
          <label><input type="checkbox" checked={c.purchase_summary} disabled={!c.enabled} onChange={(e) => update(c, { purchase_summary: e.target.checked })}/> 9 AM purchase summary</label>
        </>}
        {c.supplier_id ? null : <label title="Gets the 6-digit code needed before AI Manager changes stock, prices, products, expenses or purchase orders"><input type="checkbox" checked={Boolean(c.approves_ai_changes)} disabled={!c.enabled} onChange={(e) => setApprover(c, e.target.checked)}/> Approves AI changes</label>}
        <button type="button" className="secondary-button" onClick={() => rename(c)}>Rename</button>
        <button type="button" className="secondary-button" onClick={() => remove(c)}>Remove</button>
      </div>
    </div>;
  }

  function inviteActions(inv) {
    return <div className="filter-bar" style={{ marginTop: 6 }}>
      {inv.is_group ? <a className="primary-button" href={inv.url} target="_blank" rel="noopener noreferrer">Open Telegram and pick the group</a> : <>
        <a className="primary-button" href={waLink(inv.phone, `${inviteText(inv, shopName)} ${inv.url}`)} target="_blank" rel="noopener noreferrer">Send invite on WhatsApp{inv.phone ? ` to ${inv.phone}` : ""}</a>
        <a className="secondary-button" href={`https://t.me/share/url?url=${encodeURIComponent(inv.url)}&text=${encodeURIComponent(inviteText(inv, shopName))}`} target="_blank" rel="noopener noreferrer">Send invite on Telegram</a>
      </>}
      <button type="button" className="secondary-button" onClick={() => copy(inv.url)}>Copy link</button>
      <button type="button" className="secondary-button" onClick={() => cancelInvite(inv.code)}>Cancel</button>
    </div>;
  }

  return <div>
    <PageHeader title="Telegram Alerts" subtitle="Free and automatic: alerts, summaries, messages and purchase orders go to the people and groups you choose."/>
    {msg ? <div className="purchase-message">{msg}</div> : null}
    {status && !ready ? <div className="purchase-message">The Telegram bot is not set up on the server yet.</div> : null}

    <div className="settings-grid" style={{ marginTop: 16 }}>
      <section className="panel">
        <h3>Who gets alerts</h3>
        {team.length === 0 ? <p className="muted-text">Nobody yet. Connect your own Telegram, then add people or groups.</p> : team.map(chatRow)}
        <div className="filter-bar" style={{ marginTop: 12 }}>
          <button type="button" className="secondary-button" onClick={connectSelf} disabled={busy || !ready}>Connect my Telegram (this phone)</button>
          {team.length ? <>
            <button type="button" className="secondary-button" onClick={() => sendNow("TEST")} disabled={busy}>Send test</button>
            <button type="button" className="secondary-button" onClick={() => sendNow("PURCHASE_SUMMARY")} disabled={busy}>Send purchase summary now</button>
            <button type="button" className="secondary-button" onClick={() => sendNow("TODAY")} disabled={busy}>Send today so far</button>
          </> : null}
        </div>
        {selfLink ? <p className="muted-text">Telegram should open now. Press <strong>Start</strong> in the chat with @{bot}. If it did not open, <a href={selfLink.url} target="_blank" rel="noopener noreferrer">tap here</a>. This link works once and expires in 30 minutes.</p> : null}
        {supplierChats.length ? <>
          <h3 style={{ marginTop: 16 }}>Suppliers on Telegram</h3>
          {supplierChats.map(chatRow)}
        </> : null}
      </section>

      <section className="panel">
        <h3>Add a person, group or supplier</h3>
        <form onSubmit={createInvite}>
          <div className="filter-bar">
            {[["PERSON", "Person (number)"], ["GROUP", "Telegram group"], ["SUPPLIER", "Supplier"]].map(([v, l]) =>
              <label key={v}><input type="radio" name="tg-type" checked={form.type === v} onChange={() => setForm({ ...EMPTY_FORM, type: v })}/> {l}</label>)}
          </div>
          {form.type === "PERSON" ? <div className="filter-bar">
            <input className="input" placeholder="Name, e.g. Manager Ravi" value={form.label} maxLength={80} onChange={(e) => setForm({ ...form, label: e.target.value })}/>
            <input className="input" placeholder="Mobile number (for the WhatsApp invite)" inputMode="tel" value={form.phone} maxLength={20} onChange={(e) => setForm({ ...form, phone: e.target.value })}/>
          </div> : null}
          {form.type === "GROUP" ? <div className="filter-bar">
            <input className="input" placeholder="Group name, e.g. Shop staff" value={form.label} maxLength={80} onChange={(e) => setForm({ ...form, label: e.target.value })}/>
          </div> : null}
          {form.type === "SUPPLIER" ? <div className="filter-bar">
            <select className="input" value={form.supplierId} onChange={(e) => setForm({ ...form, supplierId: e.target.value })}>
              <option value="">Choose supplier…</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.supplier_name}{s.mobile ? ` · ${s.mobile}` : ""}</option>)}
            </select>
          </div> : null}
          <button type="submit" className="primary-button" disabled={busy || !ready}>Create invite</button>
        </form>
        <p className="muted-text" style={{ marginTop: 8 }}>
          Telegram does not let a bot message a number directly, so each person taps an invite link once (send it to their number on WhatsApp from here).
          For a group, the button opens Telegram so you pick the group and add @{bot || "the bot"}. After that everything arrives automatically.
        </p>
        {invite ? <div className="purchase-message" style={{ marginTop: 8 }}>
          <strong>Invite ready for {invite.label}.</strong> {invite.is_group ? "Tap the button, choose the group, then confirm adding the bot." : "Send it to them; they tap it and press Start."} It works for 7 days and shows up below once they join.
          {inviteActions(invite)}
        </div> : null}
        {pending.filter((p) => p.code !== invite?.code).length ? <>
          <h4 style={{ marginTop: 16 }}>Waiting to join</h4>
          {pending.filter((p) => p.code !== invite?.code).map((p) => <div key={p.code} style={ROW}>
            <strong>{p.label || p.supplier_name || "Invite"}</strong>
            <span className="muted-text"> · {p.supplier_id ? "Supplier" : p.is_group ? "Group" : "Person"}{p.phone ? ` · ${p.phone}` : ""} · expires {when(p.expires_at)}</span>
            {inviteActions(p)}
          </div>)}
        </> : null}
      </section>

      <section className="panel">
        <h3>Send a message</h3>
        {chats.length === 0 ? <p className="muted-text">Add someone first.</p> : <form onSubmit={sendMessage}>
          <textarea className="input" rows={4} style={{ width: "100%" }} maxLength={4000} placeholder="Type a message for your staff, group or supplier" value={text} onChange={(e) => setText(e.target.value)}/>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", margin: "8px 0" }}>
            {chats.map((c) => <label key={c.id} className={c.enabled ? "" : "muted-text"}>
              <input type="checkbox" disabled={!c.enabled} checked={c.enabled && selected.has(c.id)} onChange={(e) => toggle(c.id, e.target.checked)}/> {chatName(c)} <small className="muted-text">({chatKind(c)})</small>
            </label>)}
          </div>
          <button type="submit" className="primary-button" disabled={busy}>Send on Telegram</button>
        </form>}
      </section>

      <section className="panel">
        <h3>What is sent automatically</h3>
        <ul>
          <li>When a cashier asks to close a shift, and when the shift is closed: bills, sales, cash / UPI / card and any cash difference.</li>
          <li>Every morning at 9 AM: the purchase summary with what to order today.</li>
          <li>Counter watch alerts from the POS camera, when turned on.</li>
          <li>Any time, in the bot: <code>/plan</code> for the purchase summary, <code>/today</code> for today's sales.</li>
        </ul>
        <p className="muted-text">Suppliers only get the orders you send. In Purchase Planner, <strong>Send on Telegram</strong> sends the order straight to a supplier who joined here.</p>
        <p className="muted-text">To stop a chat, untick it here, or send <code>/stop</code> to {bot ? `@${bot}` : "the bot"} in that chat.</p>
      </section>

      <section className="panel">
        <h3>Recent messages</h3>
        {recent.length === 0 ? <p className="muted-text">Nothing sent yet.</p> :
          <table className="data-table"><thead><tr><th>Message</th><th>To</th><th>Status</th><th>Time</th></tr></thead><tbody>
            {recent.map((r, i) => <tr key={i}>
              <td>{KIND_LABELS[r.kind] || r.kind}</td>
              <td>{r.to || ""}</td>
              <td title={r.last_error || ""}>{STATUS_LABELS[r.status] || r.status}{r.status === "PENDING" && r.last_error ? " (will retry)" : ""}</td>
              <td>{when(r.sent_at || r.created_at)}</td>
            </tr>)}
          </tbody></table>}
        <button type="button" className="secondary-button" style={{ marginTop: 8 }} onClick={load}>Refresh</button>
      </section>
    </div>
  </div>;
}
