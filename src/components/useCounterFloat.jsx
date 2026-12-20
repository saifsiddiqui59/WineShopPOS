import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  createKeyScanBuffer,
  describeFloatScan,
  floatMode,
  formatCountdown,
  makeStash,
  msUntilAutoClear,
  normalizeIdleMinutes,
  shouldAutoClear,
  stashIsRestorable,
  summarizeFloatBill,
  FLOAT_BASE_HEIGHT,
  floatWindowHeight,
} from "../lib/counterFloat";
import { FLOAT_CSS, FloatView } from "./CounterFloat";

const IDLE_KEY = "wsp.counterFloat.idleMinutes";
const STASH_KEY = "wsp.counterFloat.lastBill.v1";

function readStash() {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(STASH_KEY) || "null");
    return parsed && Array.isArray(parsed.rows) ? parsed : null;
  } catch {
    return null;
  }
}

function writeStash(stash) {
  try {
    if (stash) sessionStorage.setItem(STASH_KEY, JSON.stringify(stash));
    else sessionStorage.removeItem(STASH_KEY);
  } catch {
    /* storage unavailable: the restore button simply will not survive a reload */
  }
}

function readIdleMinutes() {
  try {
    const stored = localStorage.getItem(IDLE_KEY);
    return normalizeIdleMinutes(stored === null ? undefined : stored);
  } catch {
    return normalizeIdleMinutes(undefined);
  }
}

// Lives in POS.jsx (a hook, not a child component) so the small window survives POS switching
// to its "sale completed" screen. It only DISPLAYS the bill and forwards scans to the same
// processBarcode() path every other scan uses; it never prices, saves or pays a bill.
export function useCounterFloat({
  cart, discount, locked, donePhase, scannerSettings, onScan, onClearBill, onRestoreRows, onNewSale,
  // Optional: paying and quick-add from the small window. They call the SAME functions the
  // main screen's buttons call (POS owns pricing, stock, shift and the server checkout).
  quickItems = [], onQuickAdd, paymentMethod = "CASH", onPaymentMethod, sale = {}, onCompleteSale,
}) {
  const supported = typeof window !== "undefined" && "documentPictureInPicture" in window;
  const [pip, setPip] = useState(null);
  const [listening, setListening] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [error, setError] = useState("");
  const [idleMinutes, setIdleMinutes] = useState(readIdleMinutes);
  const [stash, setStash] = useState(readStash);
  const [now, setNow] = useState(() => Date.now());

  const cartRef = useRef(cart);
  const autoHeightRef = useRef(FLOAT_BASE_HEIGHT);
  const lockedRef = useRef(locked);
  const doneRef = useRef(donePhase);
  const idleRef = useRef(idleMinutes);
  const settingsRef = useRef(scannerSettings);
  const onScanRef = useRef(onScan);
  const onClearRef = useRef(onClearBill);
  const lastActivityRef = useRef(Date.now());

  useEffect(() => {
    cartRef.current = cart;
    lockedRef.current = locked;
    doneRef.current = donePhase;
    idleRef.current = idleMinutes;
    settingsRef.current = scannerSettings;
    onScanRef.current = onScan;
    onClearRef.current = onClearBill;
  });

  // Any change to the bill counts as activity (adding, removing, discount edits).
  useEffect(() => {
    lastActivityRef.current = Date.now();
  }, [cart, discount]);

  const handleScan = useCallback((code) => {
    lastActivityRef.current = Date.now();
    if (lockedRef.current) {
      setFeedback({ ok: false, text: "Checkout in progress. Open the app." });
      return;
    }
    setFeedback(describeFloatScan(onScanRef.current?.(code)));
  }, []);

  const scanCfgKey = [
    scannerSettings?.enabled,
    scannerSettings?.minLength,
    scannerSettings?.maxAverageGapMs,
    scannerSettings?.resetGapMs,
    scannerSettings?.suffixlessIdleMs,
  ].join("|");

  // Hardware scanner keys that arrive while the floating window has focus.
  useEffect(() => {
    if (!pip) return undefined;
    const cfg = settingsRef.current || {};
    const buffer = createKeyScanBuffer(cfg);
    const idleMs = Number(cfg.suffixlessIdleMs || 160) + 20;
    let flushTimer = null;

    const onKeyDown = (event) => {
      if (settingsRef.current?.enabled === false) return;
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      const pending = buffer.pending() > 0;
      const code = buffer.key(event.key, performance.now());
      // Nothing can be typed in this window, so block printable keys and a scanner's Enter/Tab.
      if (event.key === "Enter" || event.key === "Tab") {
        if (pending) event.preventDefault();
      } else if (typeof event.key === "string" && event.key.length === 1) {
        event.preventDefault();
      }
      if (flushTimer) {
        pip.clearTimeout(flushTimer);
        flushTimer = null;
      }
      if (code) {
        handleScan(code);
        return;
      }
      if (buffer.pending() > 0) {
        flushTimer = pip.setTimeout(() => {
          flushTimer = null;
          const late = buffer.flushIfIdle(performance.now());
          if (late) handleScan(late);
        }, idleMs);
      }
    };
    const onFocus = () => setListening(true);
    const onBlur = () => setListening(false);

    pip.addEventListener("keydown", onKeyDown, true);
    pip.addEventListener("focus", onFocus);
    pip.addEventListener("blur", onBlur);
    return () => {
      if (flushTimer) pip.clearTimeout(flushTimer);
      pip.removeEventListener("keydown", onKeyDown, true);
      pip.removeEventListener("focus", onFocus);
      pip.removeEventListener("blur", onBlur);
    };
  }, [pip, handleScan, scanCfgKey]);

  // Working in the main window also counts as activity, so a bill being edited is never cleared.
  useEffect(() => {
    if (!pip) return undefined;
    const bump = () => {
      lastActivityRef.current = Date.now();
    };
    window.addEventListener("pointerdown", bump, true);
    window.addEventListener("keydown", bump, true);
    return () => {
      window.removeEventListener("pointerdown", bump, true);
      window.removeEventListener("keydown", bump, true);
    };
  }, [pip]);

  // Heartbeat: countdown text and the idle auto-clear. Uses the small window's own timer so a
  // minimized or covered main tab does not slow it down.
  useEffect(() => {
    if (!pip) return undefined;
    const id = pip.setInterval(() => {
      const t = Date.now();
      setNow(t);
      const state = {
        cartLength: cartRef.current.length,
        lastActivityAt: lastActivityRef.current,
        now: t,
        idleMinutes: idleRef.current,
        locked: lockedRef.current,
      };
      if (!shouldAutoClear(state)) return;
      const saved = makeStash(cartRef.current, t);
      if (saved) {
        writeStash(saved);
        setStash(saved);
      }
      onClearRef.current?.();
      lastActivityRef.current = t;
      setFeedback({ ok: true, text: "Idle bill cleared. You can restore it." });
    }, 1000);
    return () => {
      try {
        pip.clearInterval(id);
      } catch {
        /* window already gone */
      }
    };
  }, [pip]);

  useEffect(() => {
    if (!feedback) return undefined;
    const id = window.setTimeout(() => setFeedback(null), 6000);
    return () => window.clearTimeout(id);
  }, [feedback]);

  // Close the small window when the POS page goes away or the window is replaced.
  useEffect(() => {
    if (!pip) return undefined;
    return () => {
      try {
        pip.close();
      } catch {
        /* already closed */
      }
    };
  }, [pip]);

  async function openFloat() {
    if (!supported) return;
    try {
      window.documentPictureInPicture.window?.close();
      const w = await window.documentPictureInPicture.requestWindow({ width: 360, height: FLOAT_BASE_HEIGHT });
      autoHeightRef.current = FLOAT_BASE_HEIGHT;
      // The floating window follows the app's light/dark theme.
      const theme = document.documentElement.dataset.theme;
      if (theme) w.document.documentElement.dataset.theme = theme;
      const style = w.document.createElement("style");
      style.textContent = FLOAT_CSS;
      w.document.head.appendChild(style);
      w.document.title = "WineShop bill";
      w.addEventListener("pagehide", () => {
        setPip(null);
        setListening(false);
      });
      lastActivityRef.current = Date.now();
      setListening(w.document.hasFocus());
      setError("");
      setPip(w);
    } catch (err) {
      setError(err?.message || "Could not open the floating window.");
    }
  }

  function closeFloat() {
    try {
      pip?.close();
    } catch {
      /* ignore */
    }
    setPip(null);
    setListening(false);
  }

  function changeIdle(next) {
    const minutes = normalizeIdleMinutes(next);
    setIdleMinutes(minutes);
    try {
      localStorage.setItem(IDLE_KEY, String(minutes));
    } catch {
      /* per-device preference only */
    }
  }

  function restoreLast() {
    if (!stash) return;
    const ok = onRestoreRows?.(stash.rows);
    if (ok === false) {
      setFeedback({ ok: false, text: "Could not restore. Open the app." });
      return;
    }
    writeStash(null);
    setStash(null);
  }

  function quickAdd(item) {
    lastActivityRef.current = Date.now();
    if (lockedRef.current) {
      setFeedback({ ok: false, text: "Checkout in progress. Open the app." });
      return;
    }
    const result = onQuickAdd?.(item);
    if (result) setFeedback({ ok: Boolean(result.ok), text: result.short || result.text || (result.ok ? "Added" : "Not added") });
  }

  function completeFromFloat() {
    lastActivityRef.current = Date.now();
    if (lockedRef.current) {
      setFeedback({ ok: false, text: "Checkout in progress. Open the app." });
      return;
    }
    if (sale.blocked) {
      setFeedback({ ok: false, text: sale.blocked });
      return;
    }
    setFeedback({ ok: true, text: "Completing sale…" });
    Promise.resolve(onCompleteSale?.())
      .catch(() => null)
      .then(() => {
        // POS shows the exact reason on the main screen; here just say it did not go through.
        pip?.setTimeout(() => {
          if (doneRef.current || (!lockedRef.current && !cartRef.current.length)) {
            setFeedback({ ok: true, text: "Sale saved" });
          } else if (lockedRef.current) {
            setFeedback({ ok: false, text: "Sale status unclear. Check the app." });
          } else {
            setFeedback({ ok: false, text: "Sale not completed. Open the app to see why." });
          }
        }, 400);
      });
  }

  function openApp() {
    try {
      window.focus();
    } catch {
      /* the window's own "Back to tab" button always works */
    }
  }

  const summary = summarizeFloatBill(cart, discount);
  const mode = floatMode({ cartLength: summary.lines.length, locked });
  const floatLineCount = summary.lines.length;

  // Grow (or shrink back) the floating window to fit the bill. The browser allows this only
  // shortly after a key press or click in that window, which a scan into the window provides;
  // otherwise the list simply scrolls. A window the cashier made bigger by hand is left alone.
  useEffect(() => {
    if (!pip) return;
    const target = floatWindowHeight(floatLineCount);
    const inner = pip.innerHeight;
    const resizedByHand = Math.abs(inner - autoHeightRef.current) > 12;
    if (resizedByHand && inner >= target) return;
    if (Math.abs(inner - target) < 4) return;
    try {
      pip.resizeBy(0, target - inner);
      autoHeightRef.current = target;
    } catch {
      /* no recent key press or click in the window; the list scrolls instead */
    }
  }, [pip, floatLineCount]);
  const ms = msUntilAutoClear({
    cartLength: summary.lines.length,
    lastActivityAt: lastActivityRef.current,
    now,
    idleMinutes,
    locked,
  });
  const countdown = ms !== null && ms <= 60 * 1000 ? formatCountdown(ms) : "";
  const canRestore = mode === "READY" && stashIsRestorable(stash, now);

  const portal = pip
    ? createPortal(
        <FloatView
          mode={mode}
          phase={donePhase ? "DONE" : "PAYING"}
          summary={summary}
          feedback={feedback}
          listening={listening}
          countdown={countdown}
          canRestore={canRestore}
          onRestore={restoreLast}
          onOpenApp={openApp}
          onNewSale={onNewSale}
          quickItems={quickItems}
          onQuickAdd={quickAdd}
          paymentMethod={paymentMethod}
          onPaymentMethod={onPaymentMethod}
          sale={sale}
          onCompleteSale={completeFromFloat}
        />,
        pip.document.body,
        "counter-float-view",
      )
    : null;

  return {
    supported,
    isOpen: Boolean(pip),
    error,
    idleMinutes,
    changeIdle,
    openFloat,
    closeFloat,
    portal,
  };
}

