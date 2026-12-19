// Vision Checkout · Milestone 1 (live CCTV).
// Camera setup is stored on THIS device only, per shop. Nothing here is sent to
// the cloud: camera passwords live in go2rtc.yaml on the shop PC, and the
// browser only keeps the relay address, the stream name and the counter area.

const PREFIX = "wineshop_vision_camera_v1";
export const DEFAULT_RELAY_URL = "http://127.0.0.1:1984";

export const DEFAULT_CAMERA_CONFIG = Object.freeze({
  relayUrl: DEFAULT_RELAY_URL,
  streamName: "",
  mode: "auto", // auto | mse | webrtc | snapshot
  zone: null, // { x, y, w, h } as 0..1 fractions of the camera frame
  showOnBilling: false,
  billingView: "counter", // counter (crop to counter area) | full
  wallHidden: [], // camera names hidden from the camera wall on this device
  watch: null, // counter watch settings, see DEFAULT_WATCH (null = defaults)
  photoBill: false, // show the "Photo bill" button on this PC's billing screen
  updatedAt: null,
});

// Counter watch runs on the billing screen while it is open. All of it is light enough
// for an old dual-core PC: it looks at a tiny grey picture of the counter twice a second.
export const DEFAULT_WATCH = Object.freeze({
  noBill: true, // alert the owner when items sit on the counter and no bill follows
  noBillSeconds: 20, // minimum time items must stay on the counter to count
  offline: true, // alert when the counter camera or relay stops sending video
  record: false, // save short counter clips to a folder on this PC (needs a folder)
  keepDays: 7, // delete clip folders older than this
  barcode: false, // try to read barcodes from the CCTV picture (cashier confirms)
});

export function normalizeWatch(value) {
  const v = value && typeof value === "object" ? value : {};
  const int = (x, lo, hi, d) => { const n = Math.round(Number(x)); return Number.isFinite(n) ? Math.min(Math.max(n, lo), hi) : d; };
  return {
    noBill: v.noBill === undefined ? DEFAULT_WATCH.noBill : Boolean(v.noBill),
    noBillSeconds: int(v.noBillSeconds, 8, 300, DEFAULT_WATCH.noBillSeconds),
    offline: v.offline === undefined ? DEFAULT_WATCH.offline : Boolean(v.offline),
    record: Boolean(v.record),
    keepDays: int(v.keepDays, 1, 60, DEFAULT_WATCH.keepDays),
    barcode: Boolean(v.barcode),
  };
}

/** Which counter features should run on the billing screen for this config. */
export function counterFeatures(config) {
  const watch = normalizeWatch(config?.watch);
  const camera = Boolean(config?.streamName);
  const zone = Boolean(config?.zone);
  const f = {
    dock: camera && Boolean(config?.showOnBilling),
    offline: camera && watch.offline,
    noBill: camera && zone && watch.noBill,
    record: camera && watch.record,
    barcode: camera && watch.barcode,
  };
  return { ...f, any: f.dock || f.offline || f.noBill || f.record || f.barcode, watch };
}

const key = (shopId) => `${PREFIX}_${shopId || "unknown"}`;

export function clampZone(zone) {
  if (!zone || typeof zone !== "object") return null;
  const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : NaN);
  let x = n(zone.x), y = n(zone.y), w = n(zone.w), h = n(zone.h);
  if ([x, y, w, h].some(Number.isNaN)) return null;
  x = Math.min(Math.max(x, 0), 1);
  y = Math.min(Math.max(y, 0), 1);
  w = Math.min(Math.max(w, 0), 1 - x);
  h = Math.min(Math.max(h, 0), 1 - y);
  // Ignore accidental clicks: the counter must cover at least 3% of each side.
  if (w < 0.03 || h < 0.03) return null;
  const r = (v) => Math.round(v * 10000) / 10000;
  return { x: r(x), y: r(y), w: r(w), h: r(h) };
}

export function normalizeRelayUrl(value) {
  const text = String(value || "").trim().replace(/\/+$/, "");
  if (!text) return DEFAULT_RELAY_URL;
  return /^https?:\/\//i.test(text) ? text : `http://${text}`;
}

export function isLoopbackRelay(url) {
  try {
    const host = new URL(normalizeRelayUrl(url)).hostname;
    return host === "127.0.0.1" || host === "localhost" || host === "[::1]";
  } catch {
    return false;
  }
}

export function loadCameraConfig(shopId) {
  try {
    const raw = localStorage.getItem(key(shopId));
    if (!raw) return { ...DEFAULT_CAMERA_CONFIG, watch: normalizeWatch(null) };
    const saved = JSON.parse(raw);
    return {
      ...DEFAULT_CAMERA_CONFIG,
      ...saved,
      relayUrl: normalizeRelayUrl(saved.relayUrl),
      zone: clampZone(saved.zone),
      mode: ["auto", "mse", "webrtc", "snapshot"].includes(saved.mode) ? saved.mode : "auto",
      billingView: saved.billingView === "full" ? "full" : "counter",
      showOnBilling: Boolean(saved.showOnBilling),
      wallHidden: Array.isArray(saved.wallHidden) ? saved.wallHidden.filter((n) => typeof n === "string").slice(0, 64) : [],
      watch: normalizeWatch(saved.watch),
      photoBill: Boolean(saved.photoBill),
    };
  } catch {
    return { ...DEFAULT_CAMERA_CONFIG, watch: normalizeWatch(null) };
  }
}

export function saveCameraConfig(shopId, config) {
  const next = {
    ...DEFAULT_CAMERA_CONFIG,
    ...config,
    relayUrl: normalizeRelayUrl(config?.relayUrl),
    zone: clampZone(config?.zone),
    watch: normalizeWatch(config?.watch),
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(key(shopId), JSON.stringify(next));
    window.dispatchEvent(new CustomEvent("wineshop:vision-camera-config", { detail: { shopId } }));
  } catch {
    /* device storage unavailable: the current screen keeps working */
  }
  return next;
}
