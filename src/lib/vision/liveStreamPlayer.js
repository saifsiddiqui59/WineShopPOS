// Plays one go2rtc stream into a <video> element. Video only: audio is never
// requested, so no counter audio reaches the browser.
// Modes: "mse" (fMP4 over WebSocket, best on the shop PC), "webrtc" (lowest
// latency), "snapshot" (one still frame a second, works with any codec), and
// "auto", which tries them in that order and falls back when one fails.
// The protocol follows go2rtc's own player (www/video-rtc.js, MIT licence).

const VIDEO_CODECS = [
  "avc1.640029", // H.264 High 4.1
  "avc1.64002A", // H.264 High 4.2
  "avc1.640033", // H.264 High 5.1
  "hvc1.1.6.L153.B0", // H.265 Main 5.1 (only where the browser can decode it)
];
const FIRST_FRAME_TIMEOUT_MS = 10000;
const STALL_TIMEOUT_MS = 8000;
const MAX_PENDING_BYTES = 8 * 1024 * 1024;

function mediaSourceClass() {
  if (typeof window === "undefined") return null;
  return window.ManagedMediaSource || window.MediaSource || null;
}

export function supportedModes() {
  const modes = [];
  if (mediaSourceClass()) modes.push("mse");
  if (typeof window !== "undefined" && "RTCPeerConnection" in window) modes.push("webrtc");
  if (typeof Image !== "undefined") modes.push("snapshot");
  return modes;
}

export class LiveStreamPlayer {
  /**
   * @param {HTMLVideoElement} video
   * @param {{ wsUrl: string, snapshotUrl?: string, mode?: string, onStatus?: (s: object) => void, onSnapshot?: (url: string) => void }} options
   */
  constructor(video, { wsUrl, snapshotUrl = "", mode = "auto", onStatus = () => {}, onSnapshot = () => {} }) {
    this.video = video;
    this.wsUrl = wsUrl;
    this.snapshotUrl = snapshotUrl;
    this.onSnapshot = onSnapshot;
    this.requestedMode = mode;
    this.onStatus = onStatus;
    this.ws = null;
    this.pc = null;
    this.ms = null;
    this.sb = null;
    this.pending = [];
    this.pendingBytes = 0;
    this.timers = new Set();
    this.stopped = true;
    this.attempt = 0;
    this.modeQueue = [];
    this.mode = null;
    this.playingSince = 0;
    this.lastProgress = { t: 0, at: 0 };
    this.onVideoEvent = this.onVideoEvent.bind(this);
  }

  start() {
    this.stopped = false;
    const available = supportedModes();
    this.modeQueue = this.requestedMode === "auto"
      ? available
      : available.includes(this.requestedMode) ? [this.requestedMode] : available;
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.autoplay = true;
    ["playing", "loadeddata", "resize"].forEach((e) => this.video.addEventListener(e, this.onVideoEvent));
    this.next(this.modeQueue[0]);
  }

  stop() {
    this.stopped = true;
    this.teardown();
    ["playing", "loadeddata", "resize"].forEach((e) => this.video.removeEventListener(e, this.onVideoEvent));
  }

  status(state, extra = {}) {
    if (this.stopped && state !== "stopped") return;
    this.onStatus({ state, mode: this.mode, ...extra });
  }

  later(fn, ms) {
    const id = setTimeout(() => { this.timers.delete(id); fn(); }, ms);
    this.timers.add(id);
    return id;
  }

  teardown() {
    this.snapshotRun = (this.snapshotRun || 0) + 1; // stops any still-frame loop
    if (this.mode === "snapshot") this.onSnapshot("");
    this.timers.forEach(clearTimeout);
    this.timers.clear();
    if (this.stallTimer) { clearInterval(this.stallTimer); this.stallTimer = null; }
    const ws = this.ws;
    this.ws = null;
    if (ws) { try { ws.close(); } catch { /* already closed */ } }
    const pc = this.pc;
    this.pc = null;
    if (pc) { try { pc.close(); } catch { /* already closed */ } }
    this.sb = null;
    this.ms = null;
    this.pending = [];
    this.pendingBytes = 0;
    this.playingSince = 0;
    try {
      this.video.removeAttribute("src");
      this.video.srcObject = null;
      this.video.load();
    } catch { /* element gone */ }
  }

  /** Move on to `mode`, or to the next mode in the queue when called without one. */
  next(mode) {
    if (this.stopped) return;
    this.teardown();
    this.mode = mode || this.modeQueue[this.modeQueue.indexOf(this.mode) + 1] || null;
    if (!this.mode) {
      // Every mode failed: wait and start again from the first one.
      this.attempt += 1;
      const delay = Math.min(15000, 3000 * this.attempt);
      this.status("error", { message: "No video from the camera relay yet. Retrying…", retryInMs: delay });
      this.later(() => this.next(this.modeQueue[0]), delay);
      return;
    }
    this.status("connecting");
    if (this.mode === "snapshot") {
      this.startSnapshots();
      return;
    }
    this.openSocket();
    this.later(() => {
      if (!this.playingSince) this.fail(`No video within ${FIRST_FRAME_TIMEOUT_MS / 1000}s using ${this.mode.toUpperCase()}.`);
    }, FIRST_FRAME_TIMEOUT_MS);
  }

  fail(reason) {
    if (this.stopped) return;
    if (this.playingSince) {
      // It was working: reconnect the same mode instead of degrading.
      const mode = this.mode;
      this.status("reconnecting", { message: reason });
      this.teardown();
      this.later(() => this.next(mode), 2000);
      return;
    }
    console.warn("[vision] live stream:", reason);
    this.next();
  }

  openSocket() {
    let ws;
    try {
      ws = new WebSocket(this.wsUrl);
    } catch (error) {
      this.fail(error?.message || "Cannot open the camera relay connection.");
      return;
    }
    ws.binaryType = "arraybuffer";
    this.ws = ws;
    ws.addEventListener("open", () => { if (this.ws === ws) this.onSocketOpen(); });
    ws.addEventListener("close", () => { if (this.ws === ws) this.fail("Camera relay connection closed."); });
    ws.addEventListener("message", (ev) => {
      if (this.ws !== ws) return;
      if (typeof ev.data === "string") {
        let msg;
        try { msg = JSON.parse(ev.data); } catch { return; }
        this.onSocketMessage(msg);
      } else {
        this.appendData(ev.data);
      }
    });
  }

  send(value) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(value));
  }

  onSocketOpen() {
    if (this.mode === "mse") this.startMse();
    else if (this.mode === "webrtc") this.startWebRtc();
  }

  onSocketMessage(msg) {
    if (msg.type === "error") {
      this.fail(String(msg.value || "Camera relay error"));
      return;
    }
    if (this.mode === "mse" && msg.type === "mse") {
      try {
        const sb = this.ms.addSourceBuffer(msg.value);
        sb.mode = "segments";
        sb.addEventListener("updateend", () => this.flush());
        sb.addEventListener("error", () => this.fail("The browser could not decode this camera's video."));
        this.sb = sb;
        this.codec = String(msg.value).replace(/^.*codecs="?([^"]+)"?.*$/, "$1");
      } catch (error) {
        this.fail(`Unsupported camera codec (${msg.value}). Set the camera to H.264 or use Snapshot mode. ${error?.message || ""}`);
      }
      return;
    }
    if (this.mode === "webrtc" && this.pc) {
      if (msg.type === "webrtc/answer") {
        this.pc.setRemoteDescription({ type: "answer", sdp: msg.value }).catch((e) => this.fail(e?.message || "WebRTC answer rejected"));
      } else if (msg.type === "webrtc/candidate" && msg.value) {
        this.pc.addIceCandidate({ candidate: msg.value, sdpMid: "0" }).catch(() => {});
      }
    }
  }

  /** One still frame a second; the next one is requested only after the last one loaded. */
  startSnapshots() {
    const run = this.snapshotRun;
    let failures = 0;
    const load = () => {
      if (this.stopped || run !== this.snapshotRun || !this.snapshotUrl) return;
      const img = new Image();
      img.crossOrigin = "anonymous"; // same CORS mode as the <img>, so the cached frame is reused and canvas reads work
      const url = `${this.snapshotUrl}${this.snapshotUrl.includes("?") ? "&" : "?"}t=${Date.now()}`;
      img.onload = () => {
        if (this.stopped || run !== this.snapshotRun) return;
        failures = 0;
        this.onSnapshot(url);
        if (!this.playingSince) this.playingSince = Date.now();
        this.status("playing", { codec: "JPEG stills", width: img.naturalWidth, height: img.naturalHeight });
        this.later(load, 1000);
      };
      img.onerror = () => {
        if (this.stopped || run !== this.snapshotRun) return;
        failures += 1;
        if (failures >= 3) this.fail("The relay could not give a still frame.");
        else this.later(load, 1500);
      };
      img.src = url;
    };
    load();
  }

  startMse() {
    const MS = mediaSourceClass();
    const ms = new MS();
    this.ms = ms;
    ms.addEventListener("sourceopen", () => {
      if (this.ms !== ms) return;
      const codecs = VIDEO_CODECS.filter((c) => MS.isTypeSupported(`video/mp4; codecs="${c}"`)).join();
      this.send({ type: "mse", value: codecs });
    }, { once: true });
    if (window.ManagedMediaSource && MS === window.ManagedMediaSource) {
      this.video.disableRemotePlayback = true;
      this.video.srcObject = ms;
    } else {
      const url = URL.createObjectURL(ms);
      ms.addEventListener("sourceopen", () => URL.revokeObjectURL(url), { once: true });
      this.video.src = url;
    }
    this.video.play().catch(() => {});
  }

  appendData(data) {
    const sb = this.sb;
    if (!sb || !this.ms || this.ms.readyState !== "open" || !data?.byteLength) return;
    if (!sb.updating && !this.pending.length) {
      this.safeAppend(data);
      return;
    }
    if (this.pendingBytes + data.byteLength > MAX_PENDING_BYTES) {
      this.fail("Video is arriving faster than this PC can show it.");
      return;
    }
    this.pending.push(data);
    this.pendingBytes += data.byteLength;
  }

  safeAppend(data) {
    try {
      this.sb.appendBuffer(data);
    } catch (error) {
      if (error?.name === "QuotaExceededError") {
        const cut = this.video.currentTime - 10;
        if (cut > 0) { try { this.sb.remove(0, cut); } catch { /* next updateend retries */ } }
        this.pending.unshift(data);
        this.pendingBytes += data.byteLength;
        return;
      }
      this.fail(error?.message || "Video append failed");
    }
  }

  flush() {
    const sb = this.sb;
    if (!sb || sb.updating || !this.ms || this.ms.readyState !== "open") return;
    // Keep the picture live: trim old video and catch up when behind.
    const ranges = sb.buffered;
    if (ranges.length) {
      const start = ranges.start(0);
      const end = ranges.end(ranges.length - 1);
      if (this.video.currentTime - start > 20) {
        try { sb.remove(start, this.video.currentTime - 10); return; } catch { /* continue */ }
      }
      if (this.video.currentTime < start) this.video.currentTime = start;
      const behind = end - this.video.currentTime;
      if (behind > 4) this.video.currentTime = end - 0.5;
      else this.video.playbackRate = behind > 1.5 ? 1.1 : 1;
    }
    if (!this.pending.length) return;
    let data = this.pending[0];
    if (this.pending.length > 1) {
      const merged = new Uint8Array(this.pendingBytes);
      let offset = 0;
      for (const part of this.pending) { merged.set(new Uint8Array(part), offset); offset += part.byteLength; }
      data = merged;
    }
    this.pending = [];
    this.pendingBytes = 0;
    this.safeAppend(data);
  }

  startWebRtc() {
    const pc = new RTCPeerConnection({ iceServers: [] });
    this.pc = pc;
    pc.addTransceiver("video", { direction: "recvonly" });
    pc.addEventListener("icecandidate", (ev) => {
      if (this.pc !== pc) return;
      this.send({ type: "webrtc/candidate", value: ev.candidate ? ev.candidate.candidate : "" });
    });
    pc.addEventListener("track", (ev) => {
      if (this.pc !== pc) return;
      const stream = ev.streams?.[0] || new MediaStream([ev.track]);
      this.video.srcObject = stream;
      this.video.play().catch(() => {});
    });
    pc.addEventListener("connectionstatechange", () => {
      if (this.pc !== pc) return;
      if (pc.connectionState === "failed" || pc.connectionState === "disconnected") this.fail(`WebRTC ${pc.connectionState}.`);
    });
    pc.createOffer()
      .then((offer) => pc.setLocalDescription(offer).then(() => offer))
      .then((offer) => { if (this.pc === pc) this.send({ type: "webrtc/offer", value: offer.sdp }); })
      .catch((e) => this.fail(e?.message || "WebRTC offer failed"));
    this.codec = "WebRTC";
  }

  onVideoEvent() {
    if (this.stopped || this.mode === "snapshot") return;
    const { videoWidth: width, videoHeight: height } = this.video;
    if (!width || !height) return;
    if (!this.playingSince) {
      this.playingSince = Date.now();
      this.attempt = 0;
      this.lastProgress = { t: this.video.currentTime, at: Date.now() };
      this.stallTimer = setInterval(() => this.checkStall(), 2000);
    }
    this.status("playing", { width, height, codec: this.codec || "" });
  }

  checkStall() {
    const t = this.video.currentTime;
    const now = Date.now();
    if (t !== this.lastProgress.t) {
      this.lastProgress = { t, at: now };
      return;
    }
    if (now - this.lastProgress.at > STALL_TIMEOUT_MS) this.fail("The picture froze.");
  }
}
