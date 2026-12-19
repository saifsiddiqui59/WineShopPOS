import { Component, Suspense, lazy, useEffect, useState } from "react";
import { loadCameraConfig } from "../../lib/vision/cameraConfig";

// Tiny, always-loaded slot on the billing screen. The camera code is only
// downloaded when "Show counter camera on the billing screen" is ON for this
// PC, and any failure (offline, relay down, chunk error) simply shows nothing.
const CounterCameraDock = lazy(() => import("./CounterCameraDock"));

class SlotBoundary extends Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { console.warn("[vision] counter camera unavailable", error); }
  render() { return this.state.failed ? null : this.props.children; }
}

export default function CounterCameraSlot({ shopId }) {
  const [enabled, setEnabled] = useState(() => loadCameraConfig(shopId).showOnBilling);
  useEffect(() => {
    const reload = () => setEnabled(loadCameraConfig(shopId).showOnBilling);
    reload();
    window.addEventListener("wineshop:vision-camera-config", reload);
    window.addEventListener("storage", reload);
    return () => { window.removeEventListener("wineshop:vision-camera-config", reload); window.removeEventListener("storage", reload); };
  }, [shopId]);
  if (!enabled) return null;
  return <SlotBoundary><Suspense fallback={null}><CounterCameraDock shopId={shopId}/></Suspense></SlotBoundary>;
}
