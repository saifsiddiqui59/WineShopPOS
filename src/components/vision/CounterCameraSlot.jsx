import { Component, Suspense, lazy, useEffect, useState } from "react";
import { counterFeatures, loadCameraConfig } from "../../lib/vision/cameraConfig";

// Tiny, always-loaded slot on the billing screen. The camera code is only
// downloaded when a counter feature (live dock, alerts, clips, CCTV barcode) is ON
// for this PC, and any failure (offline, relay down, chunk error) shows nothing.
const CounterWatch = lazy(() => import("./CounterWatch"));
const PhotoToBill = lazy(() => import("./PhotoToBill"));
const state = (shopId) => { const c = loadCameraConfig(shopId); return { watch: counterFeatures(c).any, photo: Boolean(c.photoBill) }; };

class SlotBoundary extends Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { console.warn("[vision] counter camera unavailable", error); }
  render() { return this.state.failed ? null : this.props.children; }
}

export default function CounterCameraSlot({ shopId, products }) {
  const [enabled, setEnabled] = useState(() => state(shopId));
  useEffect(() => {
    const reload = () => setEnabled((old) => { const next = state(shopId); return old.watch === next.watch && old.photo === next.photo ? old : next; });
    reload();
    window.addEventListener("wineshop:vision-camera-config", reload);
    window.addEventListener("storage", reload);
    return () => { window.removeEventListener("wineshop:vision-camera-config", reload); window.removeEventListener("storage", reload); };
  }, [shopId]);
  if (!enabled.watch && !enabled.photo) return null;
  return <>
    {enabled.watch ? <SlotBoundary><Suspense fallback={null}><CounterWatch shopId={shopId}/></Suspense></SlotBoundary> : null}
    {enabled.photo ? <SlotBoundary><Suspense fallback={null}><PhotoToBill shopId={shopId} products={products || []}/></Suspense></SlotBoundary> : null}
  </>;
}
