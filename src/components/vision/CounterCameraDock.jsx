import { Component, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ChevronUp, Video } from "lucide-react";
import LiveCameraView from "./LiveCameraView";
import { loadCameraConfig } from "../../lib/vision/cameraConfig";
import "./vision.css";

const COLLAPSE_KEY = "wineshop_vision_dock_collapsed_v1";

// If anything in the camera view throws, hide the dock: billing must never break.
class DockBoundary extends Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { console.warn("[vision] counter camera hidden after an error", error); }
  render() { return this.state.failed ? null : this.props.children; }
}

function Dock({ shopId }) {
  const [config, setConfig] = useState(() => loadCameraConfig(shopId));
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem(COLLAPSE_KEY) === "1"; } catch { return false; } });

  useEffect(() => {
    const reload = () => setConfig(loadCameraConfig(shopId));
    reload();
    window.addEventListener("wineshop:vision-camera-config", reload);
    window.addEventListener("storage", reload);
    return () => { window.removeEventListener("wineshop:vision-camera-config", reload); window.removeEventListener("storage", reload); };
  }, [shopId]);

  if (!config.showOnBilling || !config.streamName) return null;

  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    try { localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0"); } catch { /* ignore */ }
  }

  const crop = config.billingView === "counter" && Boolean(config.zone);
  // onMouseDown preventDefault keeps focus in the barcode/search box.
  return <div className={`vision-dock no-print${collapsed ? " collapsed" : ""}`} onMouseDown={(e) => e.preventDefault()}>
    <div className="vision-dock-bar">
      <span><Video size={14} style={{ verticalAlign: "-2px" }}/> Counter camera</span>
      <span>
        <Link to="/admin/hardware/cameras" tabIndex={-1} title="Camera setup" style={{ fontSize: 11, marginRight: 6 }}>Setup</Link>
        <button type="button" tabIndex={-1} onClick={toggle} title={collapsed ? "Show camera" : "Hide camera"} aria-label={collapsed ? "Show counter camera" : "Hide counter camera"}>{collapsed ? <ChevronUp size={16}/> : <ChevronDown size={16}/>}</button>
      </span>
    </div>
    {collapsed ? null : <LiveCameraView relayUrl={config.relayUrl} streamName={config.streamName} mode={config.mode} zone={config.zone} crop={crop}/>}
  </div>;
}

export default function CounterCameraDock({ shopId }) {
  return <DockBoundary><Dock shopId={shopId}/></DockBoundary>;
}
