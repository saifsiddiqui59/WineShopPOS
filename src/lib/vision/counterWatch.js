// Counter watch helpers shared by the billing-screen watcher. Pure functions so the
// decisions (when is a camera "offline", which barcode to offer) are unit tested.

/**
 * Tracks the counter camera's health from the player's status updates.
 * A camera counts as offline after it has not been playing for offlineAfterMs.
 * Returns an event only on a change: CAMERA_OFFLINE once, then CAMERA_BACK once.
 */
export function createOfflineTracker({ offlineAfterMs = 3 * 60 * 1000 } = {}) {
  let lastPlaying = null; // ms of the last "playing" status, null until first seen
  let downSince = null;
  let reported = false;
  const startedAt = Date.now();
  return {
    get reported() { return reported; },
    /** @param {string} state player state; @param {number} now ms */
    update(state, now = Date.now()) {
      if (state === "playing") {
        lastPlaying = now;
        const back = reported ? { type: "CAMERA_BACK", since: downSince, at: now } : null;
        reported = false;
        downSince = null;
        return back;
      }
      if (downSince === null) downSince = lastPlaying ?? startedAt;
      if (!reported && now - downSince >= offlineAfterMs) {
        reported = true;
        return { type: "CAMERA_OFFLINE", since: downSince, at: now };
      }
      return null;
    },
  };
}

/** Source rectangle (in video pixels) for the counter area, or the whole frame. */
export function zoneRect(zone, width, height) {
  if (!width || !height) return null;
  if (!zone) return { sx: 0, sy: 0, sw: width, sh: height };
  const sx = Math.round(zone.x * width);
  const sy = Math.round(zone.y * height);
  const sw = Math.max(1, Math.round(zone.w * width));
  const sh = Math.max(1, Math.round(zone.h * height));
  return { sx, sy, sw: Math.min(sw, width - sx), sh: Math.min(sh, height - sy) };
}

/** Scales a rectangle to fit inside maxW x maxH, keeping its shape. */
export function fitSize(w, h, maxW, maxH) {
  if (!w || !h) return { width: maxW, height: maxH };
  const k = Math.min(1, maxW / w, maxH / h);
  return { width: Math.max(2, Math.round(w * k)), height: Math.max(2, Math.round(h * k)) };
}

/**
 * Decides whether a barcode read from the CCTV should be offered to the cashier.
 * Offers only real product codes (valid EAN/UPC check digit) seen twice in a row,
 * and never the same code again within repeatMs.
 */
export function createBarcodeGate({ repeatMs = 15000, validate } = {}) {
  let candidate = "";
  let offered = new Map();
  return {
    push(code, now = Date.now()) {
      const text = String(code || "").replace(/\D/g, "");
      const check = validate ? validate(text) : { valid: text.length >= 8 };
      if (!text || !check.valid) { candidate = ""; return null; }
      if (candidate !== text) { candidate = text; return null; }
      if (offered.has(text) && now - offered.get(text) < repeatMs) return null;
      offered.set(text, now);
      if (offered.size > 50) offered = new Map([...offered].slice(-25));
      return text;
    },
  };
}
