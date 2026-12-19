import { Component, useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ChevronUp, ScanLine, Video, X } from "lucide-react";
import LiveCameraView from "./LiveCameraView";
import { counterFeatures, loadCameraConfig } from "../../lib/vision/cameraConfig";
import { createCounterAnalyzer, needsNoBillAlert, toGray } from "../../lib/vision/counterAnalyzer.js";
import { createBarcodeGate, createOfflineTracker, fitSize, zoneRect } from "../../lib/vision/counterWatch.js";
import { SALE_CONFIRMED_EVENT, recentSaleTimes } from "../../lib/vision/saleEvents.js";
import { appendEvent, folderPermission, loadClipFolder, pruneOldDays, writeClip } from "../../lib/vision/clipStore.js";
import { validateGtin } from "../../lib/barcode";
import { setCounterFrameGetter } from "../../lib/vision/counterFrame.js";
import { getTerminalId } from "../../lib/terminalIdentity";
import { supabase } from "../../lib/supabase";
import { useScanner } from "../../context/ScannerContext";
import "./vision.css";

// Billing-screen counter watch: optional live dock, no-bill alert, camera offline alert,
// counter clip recorder and CCTV barcode reading. Built for an old dual-core PC:
// presence check = a 64 px grey picture of the counter twice a second; clips are
// recorded only while the counter is busy; barcode reading runs once a second, only
// while something is on the counter. If anything fails, billing is untouched.

const COLLAPSE_KEY = "wineshop_vision_dock_collapsed_v1";
const TICK_MS = 500;
const BARCODE_MS = 1000;
const NO_BILL_GRACE_S = 120;
const CLIP_FPS = 6;
const CLIP_TAIL_MS = 4000;
const CLIP_MAX_MS = 10 * 60 * 1000;
const PRUNE_EVERY_MS = 6 * 60 * 60 * 1000;

class WatchBoundary extends Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { console.warn("[vision] counter watch stopped after an error", error); }
  render() { return this.state.failed ? null : this.props.children; }
}

function frameSource(media) {
  const video = media?.video?.();
  if (video && video.videoWidth > 0 && video.readyState >= 2 && video.style.visibility !== "hidden") {
    return { el: video, width: video.videoWidth, height: video.videoHeight };
  }
  const img = media?.image?.();
  if (img && img.complete && img.naturalWidth > 0) return { el: img, width: img.naturalWidth, height: img.naturalHeight };
  return null;
}

async function recordEvent(kind, camera, startedAt, endedAt, detail = {}) {
  try {
    await supabase.rpc("vision_record_event_v1", {
      p_kind: kind,
      p_camera: camera || null,
      p_started_at: new Date(startedAt).toISOString(),
      p_ended_at: new Date(endedAt).toISOString(),
      p_terminal_id: getTerminalId(),
      p_detail: detail,
    });
  } catch (error) {
    console.warn("[vision] could not record counter event", error);
  }
}

function pickMime() {
  if (typeof MediaRecorder === "undefined") return "";
  return ["video/webm;codecs=vp8", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t)) || "";
}

function Watch({ shopId }) {
  const { injectScan } = useScanner();
  const [config, setConfig] = useState(() => loadCameraConfig(shopId));
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem(COLLAPSE_KEY) === "1"; } catch { return false; } });
  const [busy, setBusy] = useState(false);
  const [clipState, setClipState] = useState("off"); // off | ready | recording | needs-click | no-folder | unsupported
  const [offer, setOffer] = useState(null);
  const mediaRef = useRef(null);
  const statusRef = useRef({ state: "connecting" });
  const folderRef = useRef(null);
  const features = counterFeatures(config);
  const featuresRef = useRef(features);
  const configRef = useRef(config);
  useEffect(() => { featuresRef.current = counterFeatures(config); configRef.current = config; }, [config]);

  useEffect(() => {
    const reload = () => setConfig(loadCameraConfig(shopId));
    reload();
    window.addEventListener("wineshop:vision-camera-config", reload);
    window.addEventListener("storage", reload);
    return () => { window.removeEventListener("wineshop:vision-camera-config", reload); window.removeEventListener("storage", reload); };
  }, [shopId]);

  // Clip folder: remembered per shop on this PC; Edge may need one click after a restart.
  const checkFolder = useCallback(async (request = false) => {
    if (!featuresRef.current.record) { setClipState("off"); return; }
    if (!pickMime() || typeof indexedDB === "undefined") { setClipState("unsupported"); return; }
    const handle = await loadClipFolder(shopId);
    if (!handle) { folderRef.current = null; setClipState("no-folder"); return; }
    const permission = await folderPermission(handle, request);
    folderRef.current = permission === "granted" ? handle : null;
    setClipState(permission === "granted" ? "ready" : "needs-click");
    if (permission === "granted") pruneOldDays(handle, featuresRef.current.watch.keepDays).catch(() => {});
  }, [shopId]);
  useEffect(() => { checkFolder(false); }, [checkFolder, features.record]);
  useEffect(() => {
    if (!features.record) return undefined;
    const t = setInterval(() => { if (folderRef.current) pruneOldDays(folderRef.current, featuresRef.current.watch.keepDays).catch(() => {}); }, PRUNE_EVERY_MS);
    return () => clearInterval(t);
  }, [features.record]);

  // Bills confirmed on this PC go into the day's events file next to the clips.
  useEffect(() => {
    if (!features.record) return undefined;
    const onSale = (e) => {
      const handle = folderRef.current;
      if (!handle) return;
      appendEvent(handle, { type: "sale", ...e.detail }).catch((error) => console.warn("[vision] events file", error));
    };
    window.addEventListener(SALE_CONFIRMED_EVENT, onSale);
    return () => window.removeEventListener(SALE_CONFIRMED_EVENT, onSale);
  }, [features.record]);

  // Main loop.
  useEffect(() => {
    if (!features.any || !config.streamName) return undefined;
    const camera = config.streamName;
    const analyzer = createCounterAnalyzer();
    const offline = createOfflineTracker();
    const gate = createBarcodeGate({ validate: validateGtin });
    const small = document.createElement("canvas");
    const smallCtx = small.getContext("2d", { willReadFrequently: true });
    const timers = new Set();
    let stopped = false;
    let analysisOff = false;
    let lastBarcode = 0;
    let barcodeBusy = false;
    let reader = null;
    let barcodeCanvas = null;
    let rec = null; // { recorder, chunks, startedAt, draw, tailTimer }
    let visitStart = 0;

    const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (!stopped) fn(); }, ms); timers.add(t); };

    function drawZone(ctx, canvas, src, maxW, maxH) {
      const r = zoneRect(configRef.current.zone, src.width, src.height);
      if (!r) return false;
      const size = fitSize(r.sw, r.sh, maxW, maxH);
      if (canvas.width !== size.width || canvas.height !== size.height) { canvas.width = size.width; canvas.height = size.height; }
      ctx.drawImage(src.el, r.sx, r.sy, r.sw, r.sh, 0, 0, size.width, size.height);
      return true;
    }

    function startClip() {
      const handle = folderRef.current;
      const mime = pickMime();
      if (!handle || !mime || rec) return;
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      const src = frameSource(mediaRef.current);
      if (!src || !drawZone(ctx, canvas, src, 640, 360)) return;
      let recorder;
      try {
        recorder = new MediaRecorder(canvas.captureStream(CLIP_FPS), { mimeType: mime, videoBitsPerSecond: 500000 });
      } catch (error) { console.warn("[vision] recorder", error); return; }
      const chunks = [];
      const startedAt = Date.now();
      recorder.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
      recorder.onstop = async () => {
        const blob = new Blob(chunks, { type: "video/webm" });
        if (!blob.size) return;
        try {
          const clip = await writeClip(handle, startedAt, blob, camera);
          await appendEvent(handle, { type: "visit", at: Date.now(), startedAt, endedAt: Date.now(), clip });
        } catch (error) {
          console.warn("[vision] could not save clip", error);
          setClipState("needs-click");
          folderRef.current = null;
        }
      };
      const draw = setInterval(() => {
        const s = frameSource(mediaRef.current);
        if (s) drawZone(ctx, canvas, s, 640, 360);
        if (Date.now() - startedAt > CLIP_MAX_MS) { stopClip(); if (analyzer.occupied) startClip(); }
      }, Math.round(1000 / CLIP_FPS));
      recorder.start(5000);
      rec = { recorder, draw, tailTimer: null };
      setClipState("recording");
    }

    function stopClip() {
      if (!rec) return;
      clearInterval(rec.draw);
      if (rec.tailTimer) clearTimeout(rec.tailTimer);
      try { rec.recorder.stop(); } catch { /* already stopped */ }
      rec = null;
      setClipState(folderRef.current ? "ready" : "needs-click");
    }

    async function readBarcode(src) {
      if (barcodeBusy) return;
      barcodeBusy = true;
      try {
        if (!reader) {
          const { BrowserMultiFormatOneDReader } = await import("@zxing/browser");
          reader = new BrowserMultiFormatOneDReader();
          barcodeCanvas = document.createElement("canvas");
        }
        const ctx = barcodeCanvas.getContext("2d", { willReadFrequently: true });
        if (!drawZone(ctx, barcodeCanvas, src, 1280, 960)) return;
        let text = "";
        try { text = reader.decodeFromCanvas(barcodeCanvas)?.getText?.() || ""; } catch { text = ""; }
        const code = gate.push(text);
        if (code && !stopped) setOffer({ code, at: Date.now() });
      } catch (error) {
        console.warn("[vision] barcode reader unavailable", error);
      } finally {
        barcodeBusy = false;
      }
    }

    function tick() {
      const f = featuresRef.current;
      const now = Date.now();
      if (f.offline) {
        const ev = offline.update(statusRef.current.state, now);
        if (ev) recordEvent(ev.type, camera, ev.since, ev.at, { state: statusRef.current.state });
      }
      if (analysisOff || statusRef.current.state !== "playing" || document.visibilityState === "hidden") return;
      const src = frameSource(mediaRef.current);
      if (!src) return;
      let result;
      try {
        if (!drawZone(smallCtx, small, src, 64, 48)) return;
        const pixels = smallCtx.getImageData(0, 0, small.width, small.height);
        result = analyzer.sample(toGray(pixels.data, small.width * small.height), now);
      } catch (error) {
        // A tainted canvas (camera picture without CORS) cannot be analysed; stop quietly.
        console.warn("[vision] counter picture cannot be analysed", error);
        analysisOff = true;
        return;
      }
      setBusy(result.occupied);
      if (result.event?.type === "start") {
        visitStart = result.event.at;
        if (rec?.tailTimer) { clearTimeout(rec.tailTimer); rec.tailTimer = null; }
        if (f.record) startClip();
      } else if (result.event?.type === "end") {
        const visit = { since: visitStart || result.event.since, at: result.event.at };
        if (f.record && rec) rec.tailTimer = setTimeout(stopClip, CLIP_TAIL_MS);
        if (f.noBill && needsNoBillAlert(visit, [], { minSeconds: f.watch.noBillSeconds, now: Infinity }) !== "short") {
          later(() => {
            const verdict = needsNoBillAlert(visit, recentSaleTimes(), { minSeconds: featuresRef.current.watch.noBillSeconds, graceSeconds: NO_BILL_GRACE_S });
            if (verdict === "alert" && featuresRef.current.noBill) {
              recordEvent("NO_BILL", camera, visit.since, visit.at, { seconds: Math.round((visit.at - visit.since) / 1000) });
              if (folderRef.current) appendEvent(folderRef.current, { type: "no_bill", at: Date.now(), startedAt: visit.since, endedAt: visit.at }).catch(() => {});
            }
          }, NO_BILL_GRACE_S * 1000 + 1000);
        }
      }
      if (f.barcode && result.occupied && now - lastBarcode >= BARCODE_MS) {
        lastBarcode = now;
        readBarcode(src);
      }
    }

    const loop = setInterval(() => { if (!stopped) tick(); }, TICK_MS);
    // Photo-to-bill can take a still of the counter area from this same picture.
    setCounterFrameGetter(() => {
      const src = frameSource(mediaRef.current);
      if (!src) return null;
      const canvas = document.createElement("canvas");
      return drawZone(canvas.getContext("2d"), canvas, src, 1280, 960) ? canvas : null;
    });
    return () => {
      setCounterFrameGetter(null);
      stopped = true;
      clearInterval(loop);
      timers.forEach(clearTimeout);
      stopClip();
    };
  }, [features.any, config.streamName, config.relayUrl]);

  useEffect(() => {
    if (!offer) return undefined;
    const t = setTimeout(() => setOffer(null), 12000);
    return () => clearTimeout(t);
  }, [offer]);

  const onStatus = useCallback((s) => { statusRef.current = s; }, []);

  if (!features.any || !config.streamName) return null;

  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    try { localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0"); } catch { /* ignore */ }
  }
  function addOffer() {
    if (offer) injectScan(offer.code, { source: "CCTV" });
    setOffer(null);
  }

  const showDock = features.dock;
  const watching = features.noBill || features.record || features.barcode || features.offline;
  // The picture must stay mounted while a watch feature runs; collapsing then only hides it.
  const keepPlaying = !collapsed || watching;
  const crop = config.billingView === "counter" && Boolean(config.zone);
  const view = <LiveCameraView relayUrl={config.relayUrl} streamName={config.streamName} mode={config.mode} zone={config.zone} crop={showDock && crop} mediaRef={mediaRef} onStatus={onStatus}/>;

  const chip = offer ? <div className="vision-cctv-offer" role="status">
    <ScanLine size={16}/><span>CCTV read <strong>{offer.code}</strong></span>
    <button type="button" tabIndex={-1} className="primary-button" onClick={addOffer}>Add to bill</button>
    <button type="button" tabIndex={-1} className="icon-button" aria-label="Ignore" onClick={() => setOffer(null)}><X size={14}/></button>
  </div> : null;

  const clipNote = clipState === "needs-click"
    ? <button type="button" tabIndex={-1} className="vision-clip-resume" onClick={() => checkFolder(true)}>Click to resume counter recording</button>
    : clipState === "no-folder" ? <Link to="/admin/hardware/cameras" tabIndex={-1} className="vision-clip-resume">Choose a folder for counter clips</Link> : null;

  // onMouseDown preventDefault keeps focus in the barcode/search box.
  if (!showDock) {
    return <div className="vision-watch-float no-print" onMouseDown={(e) => e.preventDefault()}>
      {chip}{clipNote}
      <div className="vision-watch-hidden" aria-hidden="true">{view}</div>
    </div>;
  }
  return <div className={`vision-dock no-print${collapsed ? " collapsed" : ""}`} onMouseDown={(e) => e.preventDefault()}>
    {chip}
    <div className="vision-dock-bar">
      <span><Video size={14} style={{ verticalAlign: "-2px" }}/> Counter camera{watching ? <i className={`vision-busy-dot${busy ? " on" : ""}`} title={busy ? "Something is on the counter" : "Counter clear"}/> : null}{clipState === "recording" ? <em className="vision-rec">REC</em> : null}</span>
      <span>
        <Link to="/admin/hardware/cameras" tabIndex={-1} title="Camera setup" style={{ fontSize: 11, marginRight: 6 }}>Setup</Link>
        <button type="button" tabIndex={-1} onClick={toggle} title={collapsed ? "Show camera" : "Hide camera"} aria-label={collapsed ? "Show counter camera" : "Hide counter camera"}>{collapsed ? <ChevronUp size={16}/> : <ChevronDown size={16}/>}</button>
      </span>
    </div>
    {clipNote}
    {keepPlaying ? <div className={collapsed ? "vision-watch-hidden" : ""}>{view}</div> : null}
  </div>;
}

export default function CounterWatch({ shopId }) {
  return <WatchBoundary><Watch shopId={shopId}/></WatchBoundary>;
}
