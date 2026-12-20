// Product recognition by "looks like": every taught photo becomes a vector
// (embedding); a new photo is matched to the products whose photos are closest.
// Pure math, no model here, so it is unit tested and works with any model.

export function l2normalize(vec) {
  let sum = 0;
  for (let i = 0; i < vec.length; i += 1) sum += vec[i] * vec[i];
  const k = sum > 0 ? 1 / Math.sqrt(sum) : 0;
  const out = new Float32Array(vec.length);
  for (let i = 0; i < vec.length; i += 1) out[i] = vec[i] * k;
  return out;
}

/** Cosine similarity of two L2-normalised vectors (plain dot product). */
export function similarity(a, b) {
  const n = Math.min(a.length, b.length);
  let s = 0;
  for (let i = 0; i < n; i += 1) s += a[i] * b[i];
  return s;
}

/**
 * Ranks products for one query vector.
 * samples: [{ productId, vector }]. A product scores by its best photo, with a small
 * bonus from its second-best photo so products taught from several angles win ties.
 * Returns [{ productId, score, photos }] best first, at most k.
 */
export function rankProducts(query, samples, k = 3) {
  const best = new Map();
  for (const s of samples) {
    if (!s?.vector || !s.productId) continue;
    // Photos shared by other shops count slightly less than the shop's own (other phones, light).
    const sim = similarity(query, s.vector) * (Number.isFinite(s.weight) ? s.weight : 1);
    const cur = best.get(s.productId) || { productId: s.productId, top: -2, second: -2, photos: 0 };
    cur.photos += 1;
    if (sim > cur.top) { cur.second = cur.top; cur.top = sim; } else if (sim > cur.second) cur.second = sim;
    best.set(s.productId, cur);
  }
  return [...best.values()]
    .map((p) => ({ productId: p.productId, photos: p.photos, score: p.second > -2 ? 0.85 * p.top + 0.15 * p.second : p.top }))
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

/**
 * How sure the match is: "high" when the best product clearly beats the next one,
 * "low" when the photo looks like nothing taught. Thresholds suit DINOv2 vectors and
 * are reported with the accuracy test so they can be tuned on real shop photos.
 */
export function matchConfidence(ranked, { minScore = 0.45, margin = 0.06 } = {}) {
  if (!ranked.length || ranked[0].score < minScore) return "none";
  if (ranked.length === 1 || ranked[0].score - ranked[1].score >= margin) return "high";
  return "low";
}

/**
 * Leave-one-out accuracy on the taught photos: each photo is hidden and matched against
 * all the others. Shows how well the current model tells this shop's products apart.
 */
export function leaveOneOutAccuracy(samples, k = 3) {
  const usable = samples.filter((s) => s?.vector && s.productId);
  const perProduct = new Map();
  for (const s of usable) perProduct.set(s.productId, (perProduct.get(s.productId) || 0) + 1);
  let tested = 0, top1 = 0, topK = 0;
  const confusions = new Map();
  usable.forEach((s, i) => {
    if (perProduct.get(s.productId) < 2) return; // needs another photo of the same product
    const others = usable.filter((_, j) => j !== i);
    const ranked = rankProducts(s.vector, others, k);
    tested += 1;
    if (ranked[0]?.productId === s.productId) top1 += 1;
    else if (ranked[0]) {
      const key = `${s.productId}>${ranked[0].productId}`;
      confusions.set(key, (confusions.get(key) || 0) + 1);
    }
    if (ranked.some((r) => r.productId === s.productId)) topK += 1;
  });
  return {
    tested,
    top1: tested ? top1 / tested : 0,
    topK: tested ? topK / tested : 0,
    k,
    confusions: [...confusions.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)
      .map(([key, count]) => { const [actual, guessed] = key.split(">"); return { actual, guessed, count }; }),
  };
}

/** Packs a vector for storage (base64 of float32) and back. */
export function packVector(vec) {
  const bytes = new Uint8Array(Float32Array.from(vec).buffer);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return typeof btoa === "function" ? btoa(bin) : Buffer.from(bin, "binary").toString("base64");
}
export function unpackVector(text) {
  const bin = typeof atob === "function" ? atob(text) : Buffer.from(text, "base64").toString("binary");
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}
