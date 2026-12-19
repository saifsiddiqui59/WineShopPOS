// Counter presence detector. No AI model: compares a small grayscale picture of the
// counter area with a slowly learned picture of the empty counter.
// Pure logic, so it can be tested in Node with synthetic frames.

export const ANALYZER_DEFAULTS = Object.freeze({
  pixelThreshold: 28, // grey levels a pixel must change by to count as "different"
  occupiedFraction: 0.06, // share of changed pixels that means something is on the counter
  clearFraction: 0.03,
  occupiedSamples: 3, // consecutive samples needed to switch to occupied
  clearSamples: 6, // consecutive samples needed to switch back to empty
  learnRate: 0.05, // background adaptation while the counter is empty
  slowLearnRate: 0.002, // very slow adaptation while occupied (lighting drift)
});

/** Converts RGBA pixels to grayscale (0..255) in a Float32Array. */
export function toGray(rgba, length) {
  const out = new Float32Array(length);
  for (let i = 0, j = 0; i < length; i += 1, j += 4) {
    out[i] = 0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2];
  }
  return out;
}

export function createCounterAnalyzer(options = {}) {
  const o = { ...ANALYZER_DEFAULTS, ...options };
  let background = null;
  let occupied = false;
  let above = 0;
  let below = 0;
  let since = 0;

  return {
    get occupied() { return occupied; },
    reset() { background = null; occupied = false; above = 0; below = 0; since = 0; },
    /**
     * @param {Float32Array} gray current frame (same size every call)
     * @param {number} now ms timestamp
     * @returns {{ occupied: boolean, changed: number, event: null | { type: "start" | "end", at: number, since?: number } }}
     */
    sample(gray, now = Date.now()) {
      if (!background || background.length !== gray.length) {
        background = Float32Array.from(gray);
        return { occupied, changed: 0, event: null };
      }
      // Remove a global brightness shift (lights switched on, sunlight) before comparing.
      let meanNow = 0, meanBg = 0;
      for (let i = 0; i < gray.length; i += 1) { meanNow += gray[i]; meanBg += background[i]; }
      const shift = (meanNow - meanBg) / gray.length;
      let changedPixels = 0;
      for (let i = 0; i < gray.length; i += 1) {
        if (Math.abs(gray[i] - shift - background[i]) > o.pixelThreshold) changedPixels += 1;
      }
      const changed = changedPixels / gray.length;

      let event = null;
      if (!occupied) {
        above = changed >= o.occupiedFraction ? above + 1 : 0;
        if (above >= o.occupiedSamples) { occupied = true; since = now; below = 0; event = { type: "start", at: now }; }
      } else {
        below = changed <= o.clearFraction ? below + 1 : 0;
        if (below >= o.clearSamples) { occupied = false; above = 0; event = { type: "end", at: now, since }; }
      }
      const rate = occupied ? o.slowLearnRate : o.learnRate;
      for (let i = 0; i < gray.length; i += 1) background[i] += (gray[i] - shift - background[i]) * rate + shift * rate;
      return { occupied, changed, event };
    },
  };
}

/**
 * Decides whether a finished counter visit needs a "no bill" alert.
 * A visit needs one when items stayed at least minSeconds and no sale was confirmed
 * from 30 s before it started until graceSeconds after it ended.
 */
export function needsNoBillAlert({ since, at }, saleTimes, { minSeconds = 20, graceSeconds = 120, now = Date.now() } = {}) {
  if (!since || !at || (at - since) / 1000 < minSeconds) return "short";
  if (now < at + graceSeconds * 1000) return "wait";
  const from = since - 30000;
  const to = at + graceSeconds * 1000;
  return saleTimes.some((t) => t >= from && t <= to) ? "billed" : "alert";
}
