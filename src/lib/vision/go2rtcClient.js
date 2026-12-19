// Thin client for the go2rtc relay (MIT licence, https://github.com/AlexxIT/go2rtc)
// that runs on the shop PC and turns RTSP/ONVIF CCTV into browser video.
// Only these relay paths are used, and the relay config allows only these:
//   /api/streams  list or add cameras        /api/onvif  find ONVIF cameras
//   /api/ws       live video (MSE/WebRTC)     /api/frame.jpeg  still frame
import { normalizeRelayUrl } from "./cameraConfig.js";

const TIMEOUT_MS = 6000;

export class RelayError extends Error {
  constructor(message, code) {
    super(message);
    this.name = "RelayError";
    this.code = code;
  }
}

async function relayFetch(relayUrl, path, { method = "GET", timeoutMs = TIMEOUT_MS } = {}) {
  const base = normalizeRelayUrl(relayUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    response = await fetch(`${base}${path}`, { method, signal: controller.signal, cache: "no-store" });
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new RelayError("The camera relay did not answer in time. Check that WineShopPOS Camera Relay is running on this PC.", "TIMEOUT");
    }
    throw new RelayError(
      "Cannot reach the camera relay. Start WineShopPOS Camera Relay on this PC, and if the browser asks to allow access to devices on your local network, choose Allow.",
      "UNREACHABLE",
    );
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) {
    const text = (await response.text().catch(() => "")).trim();
    throw new RelayError(text || `Camera relay answered ${response.status}.`, `HTTP_${response.status}`);
  }
  return response;
}

/** Returns [{ name, online, producers, consumers }] with passwords masked by go2rtc. */
export async function listStreams(relayUrl) {
  const response = await relayFetch(relayUrl, "/api/streams");
  const data = await response.json().catch(() => ({}));
  return Object.entries(data || {}).map(([name, info]) => ({
    name,
    producers: Array.isArray(info?.producers) ? info.producers : [],
    consumers: Array.isArray(info?.consumers) ? info.consumers : [],
  })).sort((a, b) => a.name.localeCompare(b.name));
}

export function isValidStreamName(name) {
  return /^[a-z0-9][a-z0-9_-]{0,39}$/.test(String(name || ""));
}

/** Adds (or replaces) a camera on the relay. go2rtc saves it to go2rtc.yaml on the shop PC. */
export async function saveStream(relayUrl, name, source) {
  if (!isValidStreamName(name)) throw new RelayError("Camera name: use 1-40 lowercase letters, numbers, - or _.", "BAD_NAME");
  if (!/^(rtsp|rtsps|onvif|rtmp|http|https):\/\//i.test(String(source || ""))) {
    throw new RelayError("The camera address must start with rtsp://, onvif:// or http://", "BAD_SOURCE");
  }
  const query = new URLSearchParams({ name, src: source });
  await relayFetch(relayUrl, `/api/streams?${query}`, { method: "PUT" });
}

export async function deleteStream(relayUrl, name) {
  await relayFetch(relayUrl, `/api/streams?${new URLSearchParams({ src: name })}`, { method: "DELETE" });
}

/** ONVIF discovery on the shop Wi-Fi/LAN. Returns [{ name, url, info }]. */
export async function discoverOnvif(relayUrl) {
  const response = await relayFetch(relayUrl, "/api/onvif", { timeoutMs: 15000 });
  const data = await response.json().catch(() => ({}));
  return (data?.sources || []).map((s) => ({ name: s.name, url: s.url, info: s.info || "" }));
}

/** Lists the video profiles of one ONVIF camera, given onvif://user:pass@ip:port. */
export async function onvifProfiles(relayUrl, onvifUrl) {
  const response = await relayFetch(relayUrl, `/api/onvif?${new URLSearchParams({ src: onvifUrl })}`, { timeoutMs: 15000 });
  const data = await response.json().catch(() => ({}));
  return (data?.sources || []).filter((s) => !String(s.url).includes("snapshot")).map((s) => ({ name: s.name, url: s.url }));
}

export function liveSocketUrl(relayUrl, streamName) {
  const base = new URL(normalizeRelayUrl(relayUrl));
  base.protocol = base.protocol === "https:" ? "wss:" : "ws:";
  base.pathname = `${base.pathname.replace(/\/$/, "")}/api/ws`;
  base.search = new URLSearchParams({ src: streamName }).toString();
  return base.toString();
}

export function snapshotUrl(relayUrl, streamName) {
  return `${normalizeRelayUrl(relayUrl)}/api/frame.jpeg?${new URLSearchParams({ src: streamName })}`;
}

// Common CCTV brands sold in India. URLs are standard vendor RTSP paths; the
// shop can always paste the exact URL from the camera/NVR manual instead.
export const CAMERA_TEMPLATES = [
  { id: "cpplus", label: "CP Plus / Dahua / Imou (camera or DVR/NVR)", main: "/cam/realmonitor?channel={ch}&subtype=0", sub: "/cam/realmonitor?channel={ch}&subtype=1", user: "admin" },
  { id: "hikvision", label: "Hikvision / Prama / EZVIZ (camera or DVR/NVR)", main: "/Streaming/Channels/{ch}01", sub: "/Streaming/Channels/{ch}02", user: "admin" },
  { id: "uniview", label: "Uniview / Godrej", main: "/unicast/c{ch}/s0/live", sub: "/unicast/c{ch}/s1/live", user: "admin" },
  { id: "tapo", label: "TP-Link Tapo (camera account from the Tapo app)", main: "/stream1", sub: "/stream2", user: "" },
  { id: "onvif", label: "Any ONVIF camera (relay finds the stream)", onvif: true, user: "admin" },
];

export function buildCameraSource({ templateId, host, port, username, password, channel = 1, quality = "main" }) {
  const template = CAMERA_TEMPLATES.find((t) => t.id === templateId);
  const cleanHost = String(host || "").trim().replace(/^[a-z]+:\/\//i, "").replace(/\/.*$/, "");
  if (!template || !cleanHost) return "";
  const auth = username ? `${encodeURIComponent(username)}${password ? `:${encodeURIComponent(password)}` : ""}@` : "";
  if (template.onvif) return `onvif://${auth}${cleanHost}${port ? `:${port}` : ""}`;
  const ch = Math.max(1, Math.min(64, Number(channel) || 1));
  const path = (quality === "sub" ? template.sub : template.main).replace("{ch}", String(ch));
  return `rtsp://${auth}${cleanHost}:${port || 554}${path}`;
}

/** Hides the password in an RTSP/ONVIF URL before it is shown on screen. */
export function maskSource(source) {
  return String(source || "").replace(/(\/\/[^:/@]+:)[^@]*@/, "$1••••@");
}
