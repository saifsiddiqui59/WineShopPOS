import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Eye, EyeOff, Maximize, Minimize2, RefreshCw, Settings2 } from "lucide-react";
import LiveCameraView from "../components/vision/LiveCameraView";
import "../components/vision/vision.css";
import { useAuth } from "../context/AuthContext";
import { loadCameraConfig, saveCameraConfig } from "../lib/vision/cameraConfig";
import { listStreams } from "../lib/vision/go2rtcClient";
import { wallColumns } from "../lib/vision/cameraWall.js";

// Owner monitoring: every camera on this PC's relay in one grid.
// Video stays inside the shop (relay on 127.0.0.1); nothing is recorded.
function usePageVisible() {
  const [visible, setVisible] = useState(() => typeof document === "undefined" || document.visibilityState !== "hidden");
  useEffect(() => {
    const update = () => setVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  return visible;
}

export default function VisionCameraWall() {
  const { profile } = useAuth();
  const shopId = profile?.shop_id;
  const [config, setConfig] = useState(() => loadCameraConfig(shopId));
  const [relay, setRelay] = useState({ state: "checking", streams: [], message: "" });
  const [focus, setFocus] = useState("");
  const [editing, setEditing] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const wallRef = useRef(null);
  const visible = usePageVisible();

  useEffect(() => { setConfig(loadCameraConfig(shopId)); }, [shopId]);

  const refresh = useCallback(async () => {
    setRelay((r) => ({ ...r, state: "checking" }));
    try {
      const streams = await listStreams(config.relayUrl);
      setRelay({ state: "online", streams, message: "" });
    } catch (error) {
      setRelay({ state: "offline", streams: [], message: error.message });
    }
  }, [config.relayUrl]);

  useEffect(() => { refresh(); }, [refresh]);

  // Keep retrying quietly while the relay is down (for example after a PC restart).
  useEffect(() => {
    if (relay.state !== "offline") return undefined;
    const timer = setTimeout(refresh, 15000);
    return () => clearTimeout(timer);
  }, [relay.state, refresh]);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === wallRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  useEffect(() => {
    if (!focus) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setFocus(""); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focus]);

  function toggleHidden(name) {
    setConfig((current) => {
      const hidden = new Set(current.wallHidden);
      if (hidden.has(name)) hidden.delete(name); else hidden.add(name);
      return saveCameraConfig(shopId, { ...current, wallHidden: [...hidden] });
    });
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else wallRef.current?.requestFullscreen?.().catch(() => {});
  }

  const names = relay.streams.map((s) => s.name);
  const shown = names.filter((n) => editing || !config.wallHidden.includes(n));
  const focused = focus && names.includes(focus) ? focus : "";
  const cols = wallColumns(focused ? 1 : shown.length);

  return <div className={`vision-wall-page${fullscreen ? " is-fullscreen" : ""}`} ref={wallRef}>
    <div className="vision-wall-bar">
      <div>
        <h2>Camera wall</h2>
        <p className="muted-text">{relay.state === "online" ? `${shown.length} of ${names.length} camera${names.length === 1 ? "" : "s"} · live from this PC, nothing recorded` : relay.state === "checking" ? "Checking camera relay…" : relay.message}</p>
      </div>
      <div className="button-row">
        {focused ? <button type="button" className="secondary-button" onClick={() => setFocus("")}><Minimize2 size={15}/> All cameras</button> : null}
        <button type="button" className={editing ? "primary-button" : "secondary-button"} onClick={() => setEditing((v) => !v)} disabled={!names.length}>{editing ? "Done" : "Choose cameras"}</button>
        <button type="button" className="secondary-button" onClick={refresh} title="Reload camera list"><RefreshCw size={15}/></button>
        <button type="button" className="secondary-button" onClick={toggleFullscreen}>{fullscreen ? <><Minimize2 size={15}/> Exit full screen</> : <><Maximize size={15}/> Full screen</>}</button>
        {!fullscreen ? <Link className="secondary-button vision-open-billing" to="/admin/hardware/cameras"><Settings2 size={15}/> Camera setup</Link> : null}
      </div>
    </div>

    {relay.state === "offline" ? <div className="vision-empty"><p>Camera relay is not running on this PC.</p><Link className="secondary-button vision-open-billing" to="/admin/hardware/cameras">Open camera setup</Link></div> : null}
    {relay.state === "online" && !names.length ? <div className="vision-empty"><p>No cameras added yet.</p><Link className="secondary-button vision-open-billing" to="/admin/hardware/cameras">Add cameras</Link></div> : null}
    {relay.state === "online" && names.length && !shown.length ? <div className="vision-empty"><p>All cameras are hidden. Press "Choose cameras" to show some.</p></div> : null}

    {visible && shown.length ? <div className="vision-wall-grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {(focused ? [focused] : shown).map((name) => {
        const hidden = config.wallHidden.includes(name);
        return <figure key={name} className={`vision-wall-tile${hidden ? " is-hidden" : ""}`}>
          <button type="button" className="vision-wall-open" onClick={() => !editing && setFocus(focused ? "" : name)} title={focused ? "Back to all cameras" : `Enlarge ${name}`} aria-label={focused ? "Back to all cameras" : `Enlarge ${name}`}>
            {hidden && editing ? <div className="vision-wall-off">Hidden</div> : <LiveCameraView relayUrl={config.relayUrl} streamName={name} mode={config.mode}/>}
          </button>
          <figcaption>
            <span>{name}</span>
            {editing ? <button type="button" className="icon-button" onClick={() => toggleHidden(name)} title={hidden ? `Show ${name}` : `Hide ${name}`}>{hidden ? <EyeOff size={15}/> : <Eye size={15}/>}</button> : null}
          </figcaption>
        </figure>;
      })}
    </div> : null}
    {!visible ? <div className="vision-empty"><p>Paused while this window is in the background.</p></div> : null}
  </div>;
}
