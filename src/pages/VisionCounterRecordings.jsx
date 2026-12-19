import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { FolderOpen, RefreshCw, Settings2 } from "lucide-react";
import PageHeader from "../components/ui/PageHeader";
import "../components/vision/vision.css";
import { useAuth } from "../context/AuthContext";
import { folderPermission, folderPickerSupported, listDays, loadClipFolder, pickClipFolder, readDay } from "../lib/vision/clipStore.js";

// Owner review of counter clips saved on this PC, each shown with the bills made
// around it and any no-bill alert. Files never leave the PC.
const time = (ms) => new Date(ms).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const stemTime = (name) => name.slice(0, 8).replace(/-/g, ":");

function clipStart(day, name) {
  const [y, m, d] = day.split("-").map(Number);
  const [hh, mm, ss] = name.slice(0, 8).split("-").map(Number);
  return new Date(y, m - 1, d, hh, mm, ss).getTime();
}

export default function VisionCounterRecordings() {
  const { profile } = useAuth();
  const shopId = profile?.shop_id;
  const [handle, setHandle] = useState(null);
  const [permission, setPermission] = useState("none");
  const [days, setDays] = useState([]);
  const [day, setDay] = useState("");
  const [data, setData] = useState({ clips: [], events: [] });
  const [active, setActive] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");

  const open = useCallback(async (request = false) => {
    setError("");
    const h = await loadClipFolder(shopId);
    setHandle(h);
    const p = await folderPermission(h, request);
    setPermission(p);
    if (h && p === "granted") {
      const list = await listDays(h);
      setDays(list);
      setDay((current) => (current && list.includes(current) ? current : list[0] || ""));
    }
  }, [shopId]);
  useEffect(() => { open(false); }, [open]);

  useEffect(() => {
    if (!handle || permission !== "granted" || !day) { setData({ clips: [], events: [] }); return; }
    readDay(handle, day).then(setData).catch((e) => setError(e.message));
  }, [handle, permission, day]);

  const visits = useMemo(() => data.events.filter((e) => e.type === "visit"), [data.events]);
  const sales = useMemo(() => data.events.filter((e) => e.type === "sale"), [data.events]);
  const noBills = useMemo(() => data.events.filter((e) => e.type === "no_bill"), [data.events]);

  const rows = useMemo(() => data.clips.map((clip) => {
    const visit = visits.find((v) => v.clip?.endsWith(`/${clip.name}`));
    const start = visit?.startedAt || clipStart(day, clip.name);
    const end = visit?.endedAt || start + 60000;
    const bills = sales.filter((s) => s.at >= start - 30000 && s.at <= end + 120000);
    const flagged = noBills.some((n) => n.startedAt <= end && n.endedAt >= start);
    return { clip, start, end, bills, flagged };
  }), [data.clips, visits, sales, noBills, day]);

  const current = rows.find((r) => r.clip.name === active) || null;
  useEffect(() => {
    if (!current) { setUrl(""); return undefined; }
    const u = URL.createObjectURL(current.clip.file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [current]);

  async function choose() {
    try { await pickClipFolder(shopId); await open(true); } catch (e) { if (e?.name !== "AbortError") setError(e.message); }
  }

  return <div className="vision-page">
    <PageHeader title="Counter clips" subtitle="Short clips of the billing counter, recorded on this PC only while something was on the counter, with the bills made at that time."/>
    <div className="button-row">
      <Link className="secondary-button vision-open-billing" to="/admin/hardware/cameras"><Settings2 size={15}/> Camera setup</Link>
      {handle && permission === "granted" ? <button type="button" className="secondary-button" onClick={() => open(false)}><RefreshCw size={15}/> Refresh</button> : null}
    </div>
    {error ? <div className="purchase-message error">{error}</div> : null}
    {!folderPickerSupported() ? <div className="purchase-message error">Open this page in Edge or Chrome on the billing PC, where the clips are saved.</div>
      : !handle ? <section className="panel"><p>No clip folder chosen on this PC yet.</p><button type="button" className="primary-button" onClick={choose}><FolderOpen size={15}/> Choose folder</button><p className="muted-text">Then switch on "Counter clips" in Camera setup, step 4.</p></section>
      : permission !== "granted" ? <section className="panel"><p>Allow WineShopPOS to open the clip folder "{handle.name}".</p><button type="button" className="primary-button" onClick={() => open(true)}><FolderOpen size={15}/> Open clip folder</button></section>
      : <section className="panel">
        <div className="vision-live-head">
          <label className="vision-mode">Day<select value={day} onChange={(e) => { setDay(e.target.value); setActive(""); }}>{days.length ? days.map((d) => <option key={d}>{d}</option>) : <option value="">No clips yet</option>}</select></label>
          <span className="muted-text">{data.clips.length} clips · {sales.length} bills · {noBills.length} no-bill alerts</span>
        </div>
        <div className="vision-rec-layout" style={{ marginTop: 12 }}>
          <div className="vision-rec-list">
            {rows.length ? rows.map((r) => <button type="button" key={r.clip.name} className={r.clip.name === active ? "active" : ""} onClick={() => setActive(r.clip.name)}>
              <strong>{stemTime(r.clip.name)}{r.flagged ? <span className="no-bill"> · no bill</span> : null}</strong>
              <small>{Math.round((r.end - r.start) / 1000)}s · {r.bills.length ? `${r.bills.length} bill${r.bills.length > 1 ? "s" : ""}` : "no bill nearby"} · {r.clip.size >= 1048576 ? `${(r.clip.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(r.clip.size / 1024))} KB`}</small>
            </button>) : <p className="muted-text">No clips on this day.</p>}
          </div>
          <div className="vision-rec-player">
            {current ? <>
              <video key={url} src={url} controls autoPlay muted playsInline/>
              <h4>Bills around this clip</h4>
              {current.bills.length ? current.bills.map((b) => <div key={b.saleId || b.at} className="vision-watch-card" style={{ marginBottom: 8 }}>
                <strong>{time(b.at)} · bill {String(b.saleId || "").slice(0, 8)}</strong>
                <span>{(b.items || []).map((i) => `${i.quantity} × ${i.productName}`).join(", ") || "No items"}</span>
              </div>) : <p className="muted-text">No bill was confirmed on this PC from 30 seconds before to 2 minutes after this clip.</p>}
            </> : <p className="muted-text">Pick a clip to watch it.</p>}
          </div>
        </div>
      </section>}
  </div>;
}
