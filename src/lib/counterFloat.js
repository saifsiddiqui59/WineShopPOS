// Pure logic for the always-on-top "counter floater" (a small Document Picture-in-Picture
// window on the counter PC). Nothing here touches the database, prices or checkout: it only
// reads the cart that POS.jsx already holds and decides what the small window should show.
import { normalizeBarcode, scannerSequenceLooksValid } from "./barcode.js";

export const IDLE_CHOICES = Object.freeze([0, 2, 3, 5]); // minutes; 0 = never auto-clear
export const DEFAULT_IDLE_MINUTES = 3;
export const RESTORE_TTL_MS = 10 * 60 * 1000; // a cleared bill can be brought back for 10 minutes

// Same shape as the scanner defaults used by ScannerContext (fast keystrokes ending in Enter).
export const FLOAT_SCAN_DEFAULTS = Object.freeze({
  minLength: 6,
  maxAverageGapMs: 100,
  resetGapMs: 400,
  suffixlessIdleMs: 160,
});

const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

export function formatRupees(value) {
  const n = Number(value);
  const safe = Number.isFinite(n) ? round2(n) : 0;
  const whole = Math.round(safe * 100) % 100 === 0;
  return `₹${safe.toLocaleString("en-IN", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

// A keyboard-type barcode scanner "types" the digits very fast and finishes with Enter.
// This reads such a burst from one window. Human typing is slower and is ignored.
export function createKeyScanBuffer(settings = {}) {
  const cfg = { ...FLOAT_SCAN_DEFAULTS, ...settings };
  let chars = [];
  let times = [];

  const reset = () => {
    chars = [];
    times = [];
  };

  function finish() {
    const raw = chars.join("");
    const stamps = times;
    reset();
    if (!raw) return null;
    if (!scannerSequenceLooksValid(raw, stamps, cfg)) return null;
    return normalizeBarcode(raw) || null;
  }

  return {
    // Returns the barcode when Enter/Tab completes a scanner-like burst, otherwise null.
    key(key, now) {
      if (times.length && now - times[times.length - 1] > cfg.resetGapMs) reset();
      if (key === "Enter" || key === "Tab") return finish();
      if (typeof key !== "string" || key.length !== 1) return null;
      chars.push(key);
      times.push(now);
      return null;
    },
    // For scanners that send no Enter: call from a short timer after the last key.
    flushIfIdle(now) {
      if (!chars.length) return null;
      if (now - times[times.length - 1] < cfg.suffixlessIdleMs) return null;
      return finish();
    },
    pending: () => chars.length,
    reset,
  };
}

// cart rows look like { product: { id, name, price }, quantity, unitPrice? } (see POS.jsx).
// Total uses the same arithmetic as POS: sum(unitPrice x quantity) - discount, never below 0.
// The floating window starts at FLOAT_BASE_HEIGHT, which fits 4 bill lines plus the quick-add
// (₹5/10/15/20), payment-method and Complete sale rows shown once the first item is scanned
// (256px fixed chrome + 4 x 21px). Each extra distinct product adds one line of height, up to a
// cap (then the list scrolls).
export const FLOAT_BASE_HEIGHT = 340;
export const FLOAT_LINE_HEIGHT = 21;
export const FLOAT_BASE_LINES = 4;
export const FLOAT_MAX_HEIGHT = 620;

export function floatWindowHeight(lineCount, maxHeight = FLOAT_MAX_HEIGHT) {
  const lines = Math.max(0, Math.floor(Number(lineCount) || 0));
  const cap = Math.max(FLOAT_BASE_HEIGHT, Math.min(FLOAT_MAX_HEIGHT, Number(maxHeight) || FLOAT_MAX_HEIGHT));
  return Math.min(cap, FLOAT_BASE_HEIGHT + Math.max(0, lines - FLOAT_BASE_LINES) * FLOAT_LINE_HEIGHT);
}

export function summarizeFloatBill(cart, discount = 0) {
  const rows = Array.isArray(cart) ? cart : [];
  const lines = [];
  let subtotal = 0;
  for (const item of rows) {
    const qty = Number(item?.quantity);
    if (!Number.isFinite(qty) || qty <= 0) continue;
    const unit = Number(item?.unitPrice ?? item?.product?.price);
    const safeUnit = Number.isFinite(unit) ? unit : 0;
    subtotal += safeUnit * qty;
    lines.push({
      id: item?.product?.id ?? `line-${lines.length}`,
      name: String(item?.product?.name || "Item"),
      qty,
      unit: safeUnit,
      amount: round2(safeUnit * qty),
    });
  }
  const disc = Math.max(0, Number(discount) || 0);
  return {
    count: lines.reduce((sum, line) => sum + line.qty, 0),
    total: round2(Math.max(0, subtotal - disc)),
    discount: round2(Math.min(disc, subtotal)),
    lines,
  };
}

// READY    = nothing on the bill yet
// BUILDING = items on the bill, still editable
// LOCKED   = payment / receipt in progress: the small window must not change the bill
export function floatMode({ cartLength, locked }) {
  if (locked) return "LOCKED";
  return cartLength > 0 ? "BUILDING" : "READY";
}

// Auto-clear an abandoned bill. Never while locked, never when empty, never when disabled.
export function shouldAutoClear({ cartLength, lastActivityAt, now, idleMinutes, locked }) {
  const minutes = Number(idleMinutes);
  if (!Number.isFinite(minutes) || minutes <= 0) return false;
  if (locked || !(cartLength > 0)) return false;
  return now - Number(lastActivityAt) >= minutes * 60 * 1000;
}

export function msUntilAutoClear({ cartLength, lastActivityAt, now, idleMinutes, locked }) {
  const minutes = Number(idleMinutes);
  if (!Number.isFinite(minutes) || minutes <= 0 || locked || !(cartLength > 0)) return null;
  return Math.max(0, Number(lastActivityAt) + minutes * 60 * 1000 - now);
}

export function formatCountdown(ms) {
  if (!Number.isFinite(ms) || ms < 0) return "";
  const totalSeconds = Math.ceil(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes > 0 ? `${minutes}m ${String(seconds).padStart(2, "0")}s` : `${seconds}s`;
}

// Keep just enough to rebuild the bill: product ids, quantities and the price used on the line.
export function makeStash(cart, now) {
  const rows = (Array.isArray(cart) ? cart : [])
    .map((item) => ({
      productId: item?.product?.id,
      quantity: Number(item?.quantity),
      unitPrice: Number(item?.unitPrice ?? item?.product?.price),
    }))
    .filter((row) => row.productId && Number.isFinite(row.quantity) && row.quantity > 0 && Number.isFinite(row.unitPrice));
  return rows.length ? { at: now, rows } : null;
}

export function stashIsRestorable(stash, now, ttl = RESTORE_TTL_MS) {
  return Boolean(stash && Array.isArray(stash.rows) && stash.rows.length && now - Number(stash.at) < ttl);
}

export function normalizeIdleMinutes(value) {
  const n = Number(value);
  return IDLE_CHOICES.includes(n) ? n : DEFAULT_IDLE_MINUTES;
}

// One short line for the small window, from the object POS processBarcode() returns.
export function describeFloatScan(result) {
  if (!result) return { ok: false, text: "Scan was not processed." };
  if (result.ok) return { ok: true, text: `${result.productName || "Item"} added` };
  if (result.status === "PRODUCT_NOT_FOUND") {
    return { ok: false, text: `Not found: ${result.barcode || "unknown barcode"}` };
  }
  if (result.status === "CHECKOUT_LOCKED") {
    return { ok: false, text: "Checkout in progress. Open the app." };
  }
  return { ok: false, text: `${result.productName || "Item"} not added. Open the app (stock, price or shift).` };
}
