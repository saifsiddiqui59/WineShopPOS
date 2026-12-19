// Matches what a label reader saw (brand, words, ml, can/bottle) to the shop's own product
// list, and blends that with the photo look-alike ranking. Pure functions, unit tested.
// The result is only a suggestion list: the cashier picks, and the price always comes
// from the product in WineShopPOS.

const STOP = new Set(["the", "and", "of", "ml", "beer", "premium", "india", "made", "in", "with", "new", "pack"]);

export function words(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w.length >= 2 && !STOP.has(w));
}

/** Common Indian shorthand so "KF" and "Kingfisher" meet. */
const ALIASES = { kf: "kingfisher", rc: "royal challenge", mc: "mcdowell", mcdowells: "mcdowell", bp: "blenders pride", rs: "royal stag", ob: "officers choice", oc: "officers choice", imfl: "" };
function expand(list) {
  const out = [];
  for (const w of list) {
    out.push(w);
    if (ALIASES[w]) out.push(...ALIASES[w].split(" ").filter(Boolean));
  }
  return out;
}

const isCanName = (name) => /\bcan\b/i.test(name || "");

/**
 * Score 0..1 for one product against a label.
 * product: { name, brand, sizeMl }; label: { brand, name, size_ml, pack, text }.
 */
export function labelScore(product, label) {
  if (!label) return 0;
  const productWords = new Set(expand(words(`${product.brand || ""} ${product.name || ""}`)));
  const brandWords = expand(words(label.brand));
  const otherWords = expand(words(`${label.name || ""} ${(label.text || []).join(" ")}`));
  if (!productWords.size || (!brandWords.length && !otherWords.length)) return 0;
  const brandHit = brandWords.length ? brandWords.filter((w) => productWords.has(w)).length / brandWords.length : 0;
  const otherHit = otherWords.length ? otherWords.filter((w) => productWords.has(w)).length / Math.min(otherWords.length, 6) : 0;
  let score = 0.6 * brandHit + 0.4 * Math.min(1, otherHit);
  const size = Number(label.size_ml) || 0;
  const productSize = Number(product.sizeMl) || 0;
  if (size && productSize) score *= size === productSize ? 1.25 : 0.35; // a printed ml that differs is strong evidence
  if (label.pack === "CAN") score *= isCanName(product.name) || productSize === 500 ? 1.1 : 0.8;
  if (label.pack === "BOTTLE" && isCanName(product.name)) score *= 0.7;
  return Math.min(1, score);
}

/**
 * Final suggestions from both signals.
 * looks: [{ productId, score }] from rankProducts (cosine, -1..1); label: reader output or null.
 * Returns [{ productId, score, looks, label, why }] best first.
 */
export function blendSuggestions(products, looks, label, k = 3) {
  const byId = new Map(products.map((p) => [p.id, p]));
  const candidates = new Map();
  const add = (id) => { if (byId.has(id) && !candidates.has(id)) candidates.set(id, { productId: id, looks: 0, label: 0 }); return candidates.get(id); };
  for (const l of looks || []) { const c = add(l.productId); if (c) c.looks = Math.max(0, Math.min(1, (l.score - 0.3) / 0.7)); }
  if (label && (label.brand || label.name)) {
    for (const p of products) {
      const s = labelScore(p, label);
      if (s >= 0.25) { const c = add(p.id); if (c) c.label = s; }
    }
    for (const c of candidates.values()) if (!c.label) c.label = labelScore(byId.get(c.productId), label);
  }
  const hasLabel = Boolean(label && label.readable);
  return [...candidates.values()]
    .map((c) => ({ ...c, score: hasLabel ? 0.65 * c.label + 0.35 * c.looks : c.looks, why: hasLabel && c.label >= c.looks ? "label" : "looks" }))
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}
