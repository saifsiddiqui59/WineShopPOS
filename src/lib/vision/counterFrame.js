// Lets photo-to-bill take a still from the counter camera that the billing screen is
// already playing (no second stream). CounterWatch registers a getter while it runs.
let getter = null;
export function setCounterFrameGetter(fn) { getter = typeof fn === "function" ? fn : null; }
/** Returns a canvas with the current counter picture (counter area if marked), or null. */
export function grabCounterFrame() {
  try { return getter ? getter() : null; } catch { return null; }
}
export function counterFrameAvailable() { return Boolean(getter); }
