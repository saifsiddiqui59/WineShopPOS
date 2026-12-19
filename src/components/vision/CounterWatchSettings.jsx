import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, Film, FolderOpen, RefreshCw, ScanLine, WifiOff } from "lucide-react";
import { normalizeWatch } from "../../lib/vision/cameraConfig";
import { folderPermission, folderPickerSupported, loadClipFolder, pickClipFolder } from "../../lib/vision/clipStore.js";
import { supabase } from "../../lib/supabase";

const KIND_LABEL = { NO_BILL: "No bill made", CAMERA_OFFLINE: "Camera offline", CAMERA_BACK: "Camera back online" };
const fmt = (iso) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "");

/** Step 4 on the camera page: what the billing PC watches for while billing is open. */
export default function CounterWatchSettings({ shopId, config, persist, notify }) {
  const watch = normalizeWatch(config.watch);
  const [folder, setFolder] = useState({ name: "", permission: "none" });
  const [events, setEvents] = useState({ state: "loading", rows: [], message: "" });
  const set = (patch, note) => persist({ watch: { ...watch, ...patch } }, note);

  const loadFolder = useCallback(async () => {
    const handle = await loadClipFolder(shopId);
    setFolder({ name: handle?.name || "", permission: await folderPermission(handle) });
  }, [shopId]);
  useEffect(() => { loadFolder(); }, [loadFolder]);

  const loadEvents = useCallback(async () => {
    setEvents((e) => ({ ...e, state: "loading" }));
    const { data, error } = await supabase.rpc("vision_events_list_v1", { p_days: 14 });
    if (error) setEvents({ state: "error", rows: [], message: /does not exist|schema cache/i.test(error.message) ? "Counter alerts are being switched on for your shop. Check back shortly." : error.message });
    else setEvents({ state: "ready", rows: Array.isArray(data) ? data : [], message: "" });
  }, []);
  useEffect(() => { loadEvents(); }, [loadEvents]);

  async function chooseFolder() {
    try {
      const handle = await pickClipFolder(shopId);
      await folderPermission(handle, true);
      await loadFolder();
      set({ record: true }, `Counter clips will be saved in "${handle.name}\\WineShopPOS Counter" on this PC.`);
    } catch (error) {
      if (error?.name !== "AbortError") notify?.("error", `Could not use that folder: ${error.message}`);
    }
  }

  const noZone = !config.zone;
  return <section className="panel vision-step">
    <h3><span className="vision-step-no">4</span> Counter watch (runs while billing is open on this PC)</h3>
    <p className="muted-text">No AI model and no internet video: the billing PC compares a tiny grey picture of the counter area twice a second. Light enough for an older PC (tested for dual-core i3 class). Alerts go to Owner alerts below{" "}and to the owner's Telegram once it is linked.</p>
    {noZone ? <div className="purchase-message error">Mark the billing counter area in step 3 first. The no-bill alert, clips and CCTV barcode look only inside that area.</div> : null}
    <div className="vision-watch-grid">
      <div className="vision-watch-card">
        <label><input type="checkbox" checked={watch.noBill} onChange={(e) => set({ noBill: e.target.checked })}/> <Bell size={15}/> No-bill alert</label>
        <span className="muted-text">Alerts the owner when items stay on the counter and no bill is confirmed on this PC within 2 minutes.</span>
        <label>Items on counter at least <input type="number" min="8" max="300" value={watch.noBillSeconds} onChange={(e) => set({ noBillSeconds: e.target.value })}/> seconds</label>
      </div>
      <div className="vision-watch-card">
        <label><input type="checkbox" checked={watch.offline} onChange={(e) => set({ offline: e.target.checked })}/> <WifiOff size={15}/> Camera offline alert</label>
        <span className="muted-text">Alerts when the counter camera or relay sends no video for 3 minutes while billing is open, and again when it is back.</span>
      </div>
      <div className="vision-watch-card">
        <label><input type="checkbox" checked={watch.record} disabled={!folder.name} onChange={(e) => set({ record: e.target.checked })}/> <Film size={15}/> Counter clips</label>
        <span className="muted-text">Records the counter area only while something is on it, saved on this PC next to each bill's items. Nothing is uploaded.</span>
        {folderPickerSupported() ? <button type="button" className="secondary-button" onClick={chooseFolder}><FolderOpen size={15}/> {folder.name ? `Folder: ${folder.name}` : "Choose folder on this PC"}</button> : <span className="muted-text">Needs Edge or Chrome on the billing PC.</span>}
        {folder.name && folder.permission !== "granted" ? <span className="muted-text">Edge will ask once after a restart: click "Click to resume counter recording" on the billing screen, then choose "Allow on every visit".</span> : null}
        <label>Keep clips for <input type="number" min="1" max="60" value={watch.keepDays} onChange={(e) => set({ keepDays: e.target.value })}/> days</label>
        <Link to="/admin/hardware/counter-recordings">Watch counter clips</Link>
      </div>
      <div className="vision-watch-card">
        <label><input type="checkbox" checked={watch.barcode} onChange={(e) => set({ barcode: e.target.checked })}/> <ScanLine size={15}/> Read barcodes from CCTV (trial)</label>
        <span className="muted-text">When the camera can see a barcode clearly, billing shows "CCTV read … Add to bill". Nothing is added until the cashier clicks. Works best with a close camera on the main stream; prices always come from WineShopPOS.</span>
      </div>
    </div>

    <div className="vision-live-head" style={{ marginTop: 16 }}>
      <h4 style={{ margin: 0 }}>Owner alerts (last 14 days)</h4>
      <button type="button" className="secondary-button" onClick={loadEvents} disabled={events.state === "loading"}><RefreshCw size={15}/> Refresh</button>
    </div>
    {events.state === "error" ? <p className="muted-text">{events.message}</p> : events.state === "ready" && !events.rows.length ? <p className="muted-text">No counter alerts yet.</p> : <div className="vision-events">
      {events.rows.map((e) => <div key={e.id}>
        <span>{fmt(e.started_at || e.created_at)}</span>
        <span className={`kind-${e.kind}`}>{KIND_LABEL[e.kind] || e.kind}</span>
        <span className="muted-text">{e.kind === "NO_BILL" ? `${e.duration_s}s on counter · camera ${e.camera || "counter"}` : e.kind === "CAMERA_BACK" ? `after ${Math.max(1, Math.round((e.duration_s || 0) / 60))} min` : `camera ${e.camera || "relay"}`}{e.telegram_queued ? " · sent to Telegram" : ""}</span>
      </div>)}
    </div>}
  </section>;
}
