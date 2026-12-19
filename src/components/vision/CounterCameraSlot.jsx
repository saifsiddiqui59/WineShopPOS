import { Component, Suspense, lazy, useEffect, useState } from "react";
import { counterFeatures, loadCameraConfig } from "../../lib/vision/cameraConfig";

// Tiny, always-loaded slot on the billing screen. The camera code is only
// downloaded when a counter feature (live dock, alerts, clips, CCTV barcode) is ON
// for this PC, and any failure (offline, relay down, chunk error) shows nothing.
const CounterWatch = lazy(() => import("./CounterWatch"));
const active = (shopId) => counterFeatures(loadCameraConfig(shopId)).any;

class SlotBoundary extends Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { console.warn("[vision] counter camera unavailable", error); }
  render() { return this.state.failed ? null : this.props.children; }
}

export default function CounterCameraSlot({ shopId }) {
  const [enabled, setEnabled] = useState(() => active(shopId));
  useEffect(() => {
    const reload = () => setEnabled(active(shopId));
    reload();
    window.addEventListener("wineshop:vision-camera-config", reload);
    window.addEventListener("storage", reload);
    return () => { window.removeEventListener("wineshop:vision-camera-config", reload); window.removeEventListener("storage", reload); };
  }, [shopId]);
  if (!enabled) return null;
  return <SlotBoundary><Suspense fallback={null}><CounterWatch shopId={shopId}/></Suspense></SlotBoundary>;
}
