import { useCallback, useEffect, useMemo, useState } from "react";
import "../components/vision/vision.css";
import { Link } from "react-router-dom";
import { Camera, Download, Film, LayoutGrid, RefreshCw, ScanSearch, ShieldCheck, Trash2 } from "lucide-react";
import PageHeader from "../components/ui/PageHeader";
import LiveCameraView from "../components/vision/LiveCameraView";
import CounterZoneEditor from "../components/vision/CounterZoneEditor";
import CounterWatchSettings from "../components/vision/CounterWatchSettings";
import { useAuth } from "../context/AuthContext";
import { DEFAULT_RELAY_URL, isLoopbackRelay, loadCameraConfig, normalizeRelayUrl, saveCameraConfig } from "../lib/vision/cameraConfig";
import { CAMERA_TEMPLATES, buildCameraSource, deleteStream, discoverOnvif, isValidStreamName, listStreams, maskSource, onvifProfiles, saveStream } from "../lib/vision/go2rtcClient";

const EMPTY_CAMERA = { templateId: "hikvision", host: "", port: "", username: "admin", password: "", channel: 1, quality: "main", name: "counter", customUrl: "", channelCount: 4 };
const RECORDER_TEMPLATES = ["hikvision", "cpplus", "uniview"];
const SETUP_FILE = "/vision-relay/WineShopPOS_Camera_Relay_Setup.cmd";

export default function VisionCameras() {
  const { profile } = useAuth();
  const shopId = profile?.shop_id;
  const [config, setConfig] = useState(() => loadCameraConfig(shopId));
  const [relayInput, setRelayInput] = useState(config.relayUrl);
  const [relay, setRelay] = useState({ state: "idle", streams: [], message: "" });
  const [camera, setCamera] = useState(EMPTY_CAMERA);
  const [found, setFound] = useState(null);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState(null);
  const [editingZone, setEditingZone] = useState(false);
  const [liveStatus, setLiveStatus] = useState(null);

  useEffect(() => {
    const loaded = loadCameraConfig(shopId);
    setConfig(loaded);
    setRelayInput(loaded.relayUrl);
  }, [shopId]);

  const persist = useCallback((patch, note) => {
    setConfig((current) => saveCameraConfig(shopId, { ...current, ...patch }));
    if (note) setMessage({ kind: "success", text: note });
  }, [shopId]);

  const checkRelay = useCallback(async (url = config.relayUrl) => {
    setRelay((r) => ({ ...r, state: "checking", message: "" }));
    try {
      const streams = await listStreams(url);
      setRelay({ state: "online", streams, message: streams.length ? "" : "Relay is running. Add your first camera below." });
      return streams;
    } catch (error) {
      setRelay({ state: "offline", streams: [], message: error.message });
      return null;
    }
  }, [config.relayUrl]);

  useEffect(() => { checkRelay(config.relayUrl); }, [config.relayUrl, checkRelay]);

  function applyRelay(e) {
    e.preventDefault();
    const url = normalizeRelayUrl(relayInput);
    setRelayInput(url);
    persist({ relayUrl: url }, "Relay address saved on this device.");
  }

  const source = useMemo(() => camera.templateId === "custom" ? camera.customUrl.trim() : buildCameraSource(camera), [camera]);

  async function addCamera(e) {
    e.preventDefault();
    setMessage(null);
    if (!isValidStreamName(camera.name)) { setMessage({ kind: "error", text: "Camera name: use lowercase letters, numbers, - or _ (for example counter or counter-2)." }); return; }
    if (!source) { setMessage({ kind: "error", text: "Enter the camera's IP address (or paste its RTSP address)." }); return; }
    setBusy("add");
    try {
      let finalSource = source;
      if (finalSource.startsWith("onvif://")) {
        // Ask the camera for its streams and use the first (main) one.
        const profiles = await onvifProfiles(config.relayUrl, finalSource);
        if (profiles[0]?.url) finalSource = profiles[camera.quality === "sub" && profiles[1] ? 1 : 0].url;
      }
      await saveStream(config.relayUrl, camera.name, finalSource);
      persist({ streamName: camera.name }, `Camera "${camera.name}" saved on the shop PC relay. Its password stays on that PC only.`);
      setCamera((c) => ({ ...c, password: "", customUrl: "" }));
      await checkRelay();
    } catch (error) {
      setMessage({ kind: "error", text: error.message });
    } finally {
      setBusy("");
    }
  }

  async function addAllChannels() {
    setMessage(null);
    const count = Math.max(1, Math.min(32, Number(camera.channelCount) || 0));
    if (!camera.host.trim()) { setMessage({ kind: "error", text: "Enter the DVR/NVR IP address first." }); return; }
    setBusy("bulk");
    let saved = 0;
    try {
      for (let ch = 1; ch <= count; ch += 1) {
        // Sub-stream keeps a wall of many cameras light on Wi-Fi and on the PC.
        await saveStream(config.relayUrl, `ch${ch}`, buildCameraSource({ ...camera, channel: ch, quality: "sub" }));
        saved += 1;
      }
      setMessage({ kind: "success", text: `Added ${saved} DVR/NVR channels (ch1 to ch${saved}) using the lighter sub-stream. Open the camera wall to see them all.` });
      setCamera((c) => ({ ...c, password: "" }));
    } catch (error) {
      setMessage({ kind: "error", text: `Added ${saved} of ${count}. ${error.message}` });
    } finally {
      setBusy("");
      await checkRelay();
    }
  }

  async function findCameras() {
    setBusy("find");
    setFound(null);
    try {
      const list = await discoverOnvif(config.relayUrl);
      setFound(list);
    } catch (error) {
      setMessage({ kind: "error", text: error.message });
    } finally {
      setBusy("");
    }
  }

  async function removeCamera(name) {
    if (!window.confirm(`Remove camera "${name}" from this PC's relay?`)) return;
    try {
      await deleteStream(config.relayUrl, name);
      if (config.streamName === name) persist({ streamName: "", showOnBilling: false });
      await checkRelay();
    } catch (error) {
      setMessage({ kind: "error", text: error.message });
    }
  }

  const streamNames = relay.streams.map((s) => s.name);
  const selected = config.streamName && streamNames.includes(config.streamName) ? config.streamName : "";
  const relayRemote = !isLoopbackRelay(config.relayUrl) && typeof window !== "undefined" && window.location.protocol === "https:";

  return <div className="vision-page">
    <PageHeader title="Vision Checkout · Live CCTV" subtitle="See your existing CCTV inside WineShopPOS and let the billing PC watch the counter: no-bill and camera-offline alerts, counter clips and CCTV barcode reading. Barcode billing works the same with or without the camera."/>
    <div className="button-row"><Link className="primary-button vision-open-billing" to="/admin/hardware/camera-wall"><LayoutGrid size={15}/> Open camera wall</Link><Link className="secondary-button vision-open-billing" to="/admin/hardware/counter-recordings"><Film size={15}/> Counter clips</Link></div>
    {message ? <div className={`purchase-message ${message.kind}`}>{message.text}</div> : null}

    <div className="vision-grid">
      <section className="panel vision-step">
        <h3><span className="vision-step-no">1</span> Camera relay on this PC</h3>
        <p className="muted-text">A free relay (go2rtc, MIT licence) runs on the billing PC and turns the CCTV's RTSP/ONVIF feed into browser video. Video stays inside the shop: nothing is uploaded.</p>
        <div className={`vision-relay-state ${relay.state}`}>
          <strong>{relay.state === "online" ? "Relay running" : relay.state === "checking" ? "Checking relay…" : relay.state === "offline" ? "Relay not reachable" : "Not checked"}</strong>
          {relay.message ? <span>{relay.message}</span> : null}
        </div>
        <form className="vision-inline-form" onSubmit={applyRelay}>
          <label>Relay address<input value={relayInput} onChange={(e) => setRelayInput(e.target.value)} placeholder={DEFAULT_RELAY_URL}/></label>
          <button className="secondary-button">Save</button>
          <button type="button" className="secondary-button" onClick={() => checkRelay()} disabled={relay.state === "checking"}><RefreshCw size={15}/> Check</button>
        </form>
        {relayRemote ? <div className="purchase-message error">This address is another computer. Browsers block plain http video from other PCs inside an https app, so run the relay on this billing PC and keep {DEFAULT_RELAY_URL}.</div> : null}
        <details className="vision-help" open={relay.state === "offline"}>
          <summary>First-time setup on the billing PC (about 5 minutes)</summary>
          <ol>
            <li><a href={SETUP_FILE} download><Download size={14}/> Download the Camera Relay setup</a> and double-click it. It downloads go2rtc from its official GitHub release, keeps it private to this PC (127.0.0.1 only) and starts it with Windows. No administrator rights needed.</li>
            <li>Come back here and press <strong>Check</strong>. If the browser asks to allow access to devices on the local network, choose <strong>Allow</strong>.</li>
            <li>Make sure the camera (or DVR/NVR) and this PC are on the same shop Wi-Fi/router.</li>
          </ol>
        </details>
      </section>

      <section className="panel vision-step">
        <h3><span className="vision-step-no">2</span> Add the counter camera</h3>
        <form className="settings-fields vision-camera-form" onSubmit={addCamera}>
          <label>Camera brand / type<select value={camera.templateId} onChange={(e) => setCamera({ ...camera, templateId: e.target.value })}>
            {CAMERA_TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            <option value="custom">Other: paste the RTSP address</option>
          </select></label>
          {camera.templateId === "custom" ? <label>RTSP address<input value={camera.customUrl} onChange={(e) => setCamera({ ...camera, customUrl: e.target.value })} placeholder="rtsp://user:password@192.168.1.64:554/..." autoComplete="off"/></label> : <>
            <div className="vision-two-col">
              <label>Camera or DVR IP address<input value={camera.host} onChange={(e) => setCamera({ ...camera, host: e.target.value })} placeholder="192.168.1.64" inputMode="decimal"/></label>
              <label>Port (optional)<input value={camera.port} onChange={(e) => setCamera({ ...camera, port: e.target.value.replace(/\D/g, "") })} placeholder={camera.templateId === "onvif" ? "80" : "554"}/></label>
            </div>
            <div className="vision-two-col">
              <label>Username<input value={camera.username} onChange={(e) => setCamera({ ...camera, username: e.target.value })} autoComplete="off"/></label>
              <label>Password<input type="password" value={camera.password} onChange={(e) => setCamera({ ...camera, password: e.target.value })} autoComplete="new-password"/></label>
            </div>
            <div className="vision-two-col">
              {camera.templateId !== "onvif" && camera.templateId !== "tapo" ? <label>Channel (DVR/NVR camera number)<input type="number" min="1" max="64" value={camera.channel} onChange={(e) => setCamera({ ...camera, channel: e.target.value })}/></label> : <span/>}
              <label>Stream<select value={camera.quality} onChange={(e) => setCamera({ ...camera, quality: e.target.value })}><option value="main">Main (full quality, for recognition later)</option><option value="sub">Sub (lighter on Wi-Fi and PC)</option></select></label>
            </div>
          </>}
          <label>Name in WineShopPOS<input value={camera.name} onChange={(e) => setCamera({ ...camera, name: e.target.value.toLowerCase() })} placeholder="counter"/></label>
          {camera.templateId === "hikvision" ? <p className="muted-text vision-source">Hikvision tip: use the same username and password as the Hik-Connect / iVMS login. For a DVR/NVR, the channel is the camera number on the recorder. If the picture stays black, set Video Encoding to H.264 for that camera (Configuration → Video/Audio). For EZVIZ, the password is the 6-letter verification code on the camera sticker (if it does not play, choose Other and paste rtsp://admin:CODE@IP:554/h264/ch1/main/av_stream).</p> : null}
          {source ? <p className="muted-text vision-source">Relay will open: <code>{maskSource(source)}</code></p> : null}
          <div className="button-row">
            <button className="primary-button" disabled={busy === "add" || relay.state !== "online"}><Camera size={15}/> {busy === "add" ? "Saving…" : "Save camera to relay"}</button>
            <button type="button" className="secondary-button" disabled={busy === "find" || relay.state !== "online"} onClick={findCameras}><ScanSearch size={15}/> {busy === "find" ? "Searching Wi-Fi…" : "Find ONVIF cameras"}</button>
          </div>
          {RECORDER_TEMPLATES.includes(camera.templateId) ? <div className="vision-bulk">
            <strong>Cameras go into a DVR/NVR?</strong>
            <span className="muted-text">Add every channel at once for the camera wall (named ch1, ch2…).</span>
            <div className="vision-inline-form">
              <label>Number of channels<input type="number" min="1" max="32" value={camera.channelCount} onChange={(e) => setCamera({ ...camera, channelCount: e.target.value })}/></label>
              <button type="button" className="secondary-button" disabled={busy === "bulk" || relay.state !== "online"} onClick={addAllChannels}>{busy === "bulk" ? "Adding…" : "Add all channels"}</button>
            </div>
          </div> : null}
        </form>
        {found ? <div className="vision-found">{found.length ? found.map((f) => <button type="button" key={f.url} className="secondary-button" onClick={() => { const host = f.name.split(":")[0]; const port = f.name.split(":")[1] || ""; setCamera({ ...camera, templateId: "onvif", host, port }); }}>{f.name}<small>{f.info}</small></button>) : <p className="muted-text">No ONVIF cameras answered. Many DVRs and Wi-Fi cameras keep ONVIF off: pick the brand above and type the IP shown in the camera or DVR app instead.</p>}</div> : null}
        {relay.streams.length ? <div className="vision-stream-list"><strong>Cameras on this relay</strong>{relay.streams.map((s) => <div key={s.name} className={s.name === selected ? "active" : ""}>
          <button type="button" className="link-button" onClick={() => persist({ streamName: s.name, zone: s.name === config.streamName ? config.zone : null }, `Showing "${s.name}".`)}>{s.name}</button>
          <span className="muted-text">{s.producers.map((p) => maskSource(p.url || "")).join(", ")}</span>
          <button type="button" className="icon-button" title={`Remove ${s.name}`} onClick={() => removeCamera(s.name)}><Trash2 size={15}/></button>
        </div>)}</div> : null}
      </section>
    </div>

    <section className="panel vision-step vision-live-step">
      <div className="vision-live-head">
        <h3><span className="vision-step-no">3</span> Live view and billing counter area</h3>
        <div className="button-row">
          <label className="vision-mode">Video mode<select value={config.mode} onChange={(e) => persist({ mode: e.target.value })}>
            <option value="auto">Automatic</option><option value="mse">MSE (recommended on this PC)</option><option value="webrtc">WebRTC (lowest delay)</option><option value="snapshot">Snapshot, 1 frame/second (needs FFmpeg on this PC)</option>
          </select></label>
          {selected ? <button type="button" className={editingZone ? "primary-button" : "secondary-button"} onClick={() => setEditingZone((v) => !v)}>{editingZone ? "Done marking" : config.zone ? "Adjust counter area" : "Mark counter area"}</button> : null}
          {selected && config.zone ? <button type="button" className="secondary-button" onClick={() => persist({ zone: null }, "Counter area cleared.")}>Clear area</button> : null}
        </div>
      </div>
      {!selected ? <div className="vision-empty"><Camera/><p>{relay.state === "online" ? "Pick or add a camera above to see it live." : "Start the relay first (step 1)."}</p></div> : <div className="vision-live-layout">
        <div>
          <LiveCameraView key={`${config.relayUrl}|${selected}|${config.mode}`} relayUrl={config.relayUrl} streamName={selected} mode={config.mode} zone={config.zone} showZone={!editingZone} onStatus={setLiveStatus}>
            {editingZone ? <CounterZoneEditor zone={config.zone} onChange={(zone) => persist({ zone }, "Counter area saved on this device.")}/> : null}
          </LiveCameraView>
          <p className="muted-text vision-live-meta">{liveStatus?.state === "playing" ? `${liveStatus.width ? `${liveStatus.width}×${liveStatus.height} · ` : ""}${liveStatus.codec || ""} · ${String(liveStatus.mode || "").toUpperCase()}` : liveStatus?.message || ""}</p>
        </div>
        <aside className="vision-side">
          <h4>Counter only (what billing sees)</h4>
          {config.zone ? <LiveCameraView key={`crop|${config.relayUrl}|${selected}|${config.mode}`} relayUrl={config.relayUrl} streamName={selected} mode={config.mode} zone={config.zone} crop/> : <p className="muted-text">Mark the counter area to see the cropped view. Later milestones look for products only inside this area.</p>}
          <div className="vision-billing-toggle">
            <label><input type="checkbox" checked={config.showOnBilling} onChange={(e) => persist({ showOnBilling: e.target.checked }, e.target.checked ? "Counter camera will show on the billing screen of this PC." : "Counter camera hidden from billing.")}/> Show counter camera on the billing screen (this PC)</label>
            <label>Billing view<select value={config.billingView} onChange={(e) => persist({ billingView: e.target.value })} disabled={!config.showOnBilling}><option value="counter">Counter area only (recommended, no faces)</option><option value="full">Full camera picture</option></select></label>
          </div>
          <p className="muted-text vision-privacy"><ShieldCheck size={14}/> Video only, no audio. Stored on this PC: relay address, camera name and counter area. Camera passwords stay in the relay on this PC and are never sent to WineShopPOS cloud.</p>
          <Link className="secondary-button vision-open-billing" to="/pos">Open billing</Link>
        </aside>
      </div>}
    </section>

    {selected ? <CounterWatchSettings shopId={shopId} config={config} persist={persist} notify={(kind, text) => setMessage({ kind, text })}/> : null}
  </div>;
}
