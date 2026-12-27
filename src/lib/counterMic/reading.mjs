// Reads one utterance. The speech model gives several guesses for every short piece of
// sound; those guesses (not the plain text) are matched against the shop's words, and the
// few best ways to read the whole sentence are kept.
//
// The weights were tuned on computer voices in Hindi, Marathi and English with counter
// noise, and checked on a set that was never used for tuning. Change them only with a new check.
import { dropCosts, soundCosts, soundWeight, spokenSound, startsWithVowel } from "./sounds.mjs";

// How far a heard word may be from the real one before it is not considered at all.
const LIMIT = { brand: 0.55, shortBrand: 0.36, detail: 0.42, other: 0.34, cue: 0.3, say: 0.3, soft: 0.34, price: 0.2, number: 0.75 };
// How much a word may differ and still speak for a reading.
const TRUST = { brand: 0.362, shortBrand: 0.231, detail: 0.315, other: 0.215, cue: 0.231, say: 0.34, soft: 0.275, price: 0.3 };
const EDGE = 0.5, BRAND_EDGE = 0.35, GLUED_EDGE = 0.35, LINKED = 0.3;
const GUESS = 0.22, GUESS_MAX = 1.6;
const BASE = 0.12, EVERYDAY = -0.007, NO_QUANTITY = -0.365, NEAR = 0.548, NEAR_FIT = 0.04, GAP = 0.257, AFTER = 0.183, MAX_GAP = 3;
const NUMBER = { base: -0.292, slope: 0.257, english: 0.182, glued: -0.652 };
const PRICE = 0.8, SAME_BRAND = 0.3, SAME_PRODUCT = 0.3;
const KEEP = 10;

/** Turns the model's output into pieces of sound, each with its best few guesses. */
export function soundPieces(logProbs, frames, size, tokens, keep = 8, floor = -7) {
  const blank = size - 1, pieces = [];
  let last = -1;
  for (let t = 0; t < frames; t += 1) {
    const row = logProbs.subarray(t * size, (t + 1) * size), best = [];
    for (let v = 0; v < blank; v += 1) {
      const p = row[v];
      if (p < floor || (best.length === keep && p <= best.at(-1)[1])) continue;
      best.push([v, p]); best.sort((a, b) => b[1] - a[1]); if (best.length > keep) best.pop();
    }
    if (!best.length || (best[0][1] < -3 && row[blank] > -0.1)) { last = -1; continue; }
    // The same guess held over several frames is one piece.
    if (best[0][0] === last) {
      const piece = pieces.at(-1);
      for (const [v, p] of best) { const a = piece.guesses.find((g) => g[2] === v); if (a) a[1] = Math.max(a[1], p); else piece.guesses.push([tokens[v], p, v]); }
      piece.skip = Math.min(piece.skip, row[blank]);
      continue;
    }
    pieces.push({ skip: row[blank], guesses: best.map(([v, p]) => [tokens[v], p, v]) });
    last = best[0][0];
  }
  return pieces.map(({ skip, guesses }) => ({ skip, guesses: guesses.map(([text, p]) => [text, p]) }));
}

/** The plain text the model would have written, for showing what was heard. */
export const piecesText = (pieces) => pieces.filter((p) => p.guesses[0][1] >= p.skip).map((p) => p.guesses[0][0]).join("").replaceAll("▁", " ").trim();

function prepare(pieces) {
  // A lone "▁" only says that the next piece starts a word.
  const joined = [];
  let begins = false;
  for (const p of pieces) { if (p.guesses[0][0] === "▁") { begins = true; continue; } joined.push({ ...p, begins }); begins = false; }
  return joined.map(({ skip, guesses, begins: starts }) => {
    const top = Math.max(skip, guesses[0][1]), written = guesses[0][1] >= skip, seen = new Set(), said = [];
    for (const [text, p] of guesses) {
      const sound = spokenSound(text), open = starts || text.startsWith("▁"), key = sound + open;
      if (seen.has(key)) continue;
      seen.add(key);
      said.push({ sound, open, cost: Math.min(GUESS_MAX, GUESS * (top - p)), linked: /^[^aeiou]+[aeiou]/u.test(sound) ? sound.replace(/^[^aeiou]+/u, "") : "" });
    }
    return { said, text: written ? guesses[0][0].replace("▁", "") : "", begins: written && (starts || guesses[0][0].startsWith("▁")),
      open: starts || guesses.some(([text, p]) => text.startsWith("▁") && p > top - 1.5), skipCost: Math.min(GUESS_MAX, GUESS * (top - skip)) };
  });
}

// costs(piece, word)[from * width + n] = cost of hearing the piece as the n sounds of the word after `from`.
let table = new Map(), kept = 0;
function costs(piece, word) {
  let row = table.get(word.key);
  if (!row) table.set(word.key, row = new Map());
  const known = row.get(piece);
  if (known) return known;
  const n = word.sound.length, width = piece.length + 3, out = new Float64Array((n + 1) * width).fill(9);
  for (let j = 0; j <= n; j += 1) out.set(soundCosts(piece, word.sound.slice(j, j + width - 1), word.exact), j * width);
  if (kept += 1, kept > 150000) { table = new Map([[word.key, row = new Map()]]); kept = 1; }
  row.set(piece, out);
  return out;
}

/** Every place in pieces[from..to) where the word fits, with what it costs. */
function findWord(pieces, word, edge, from = 0, to = pieces.length) {
  const n = word.sound.length, found = [], cap = word.limit * word.weight + edge.start + 0.001, drop = word.drop;
  let now = new Float64Array(n + 1).fill(9), begun = new Int32Array(n + 1), next = new Float64Array(n + 1), nextBegun = new Int32Array(n + 1);
  for (let i = from; i < to; i += 1) {
    const piece = pieces[i];
    next.fill(9); now[0] = 0; begun[0] = i;
    for (let j = 0; j < n; j += 1) if (now[j] + drop[j] < now[j + 1]) { now[j + 1] = now[j] + drop[j]; begun[j + 1] = begun[j]; }
    for (let j = 1; j <= n; j += 1) if (now[j] <= cap && now[j] + piece.skipCost < next[j]) { next[j] = now[j] + piece.skipCost; nextBegun[j] = begun[j]; }
    for (const guess of piece.said) {
      const width = guess.sound.length + 3, cost = costs(guess.sound, word), linked = word.vowel && guess.linked ? costs(guess.linked, word) : null;
      for (let j = 0; j <= n; j += 1) {
        const base = now[j] + guess.cost;
        if (base > cap) continue;
        for (let k = j ? 0 : 1; k < width && j + k <= n; k += 1) {
          let c = base + (j || guess.open ? 0 : edge.start) + cost[j * width + k];
          if (!j && linked && k < guess.linked.length + 3) c = Math.min(c, base + LINKED + linked[k]);
          if (c < next[j + k]) { next[j + k] = c; nextBegun[j + k] = begun[j]; }
        }
      }
    }
    for (let j = 0; j < n; j += 1) if (next[j] + drop[j] < next[j + 1]) { next[j + 1] = next[j] + drop[j]; nextBegun[j + 1] = nextBegun[j]; }
    if (next[n] <= cap) { const after = pieces[i + 1]; found.push({ start: nextBegun[n], end: i + 1, cost: next[n] + (!after || after.open ? 0 : edge.end) }); }
    [now, next] = [next, now]; [begun, nextBegun] = [nextBegun, begun];
  }
  return found;
}

// In numbers and prices the vowels matter more: "दस" is not "दो सौ".
const isCount = (w) => w.kind === "number" || w.kind === "price";
const prepared = new WeakMap();
function listenFor(words) {
  let ready = prepared.get(words);
  if (!ready) {
    const list = words.map((w) => ({ ...w, limit: LIMIT[w.kind === "brand" && w.weight < 2.5 ? "shortBrand" : w.kind], vowel: w.kind === "brand" && startsWithVowel(w.sound),
      drop: dropCosts(w.sound, w.kind === "price"), exact: isCount(w), key: (isCount(w) ? "#" : "") + w.sound }));
    prepared.set(words, ready = { list, numbers: list.filter((w) => w.kind === "number" && w.value <= 12 && !w.counted), sounds: new Set(words.filter((w) => w.kind !== "other").map((w) => w.sound)), glued: new Map() });
  }
  return ready;
}

function findWords(pieces, { list }) {
  const hits = new Map();
  for (const w of list) {
    const edge = w.kind === "brand" ? BRAND_EDGE : EDGE;
    for (const f of findWord(pieces, w, { start: edge, end: edge })) {
      const off = f.cost / w.weight;
      if (off > w.limit) continue;
      const hit = { ...f, word: w, kind: w.kind, value: w.value, details: w.details, weight: w.weight, linked: w.vowel, english: w.english, off };
      hit.gain = w.kind === "number" ? numberGain(hit) : wordGain(hit);
      const key = `${w.kind}${w.value}@${f.start}-${f.end}`, old = hits.get(key);
      if (!old || hit.gain > old.gain) hits.set(key, hit);
    }
  }
  return [...hits.values()];
}

// "दोब्लेंडर्स": a quantity said without a gap before the name shares pieces with it,
// so every number is also tried together with the name, as one long word.
function gluedNumbers(pieces, brands, { numbers, glued }) {
  const out = new Map();
  for (const hit of brands) for (const n of numbers) {
    const sound = n.sound + hit.word.sound;
    let word = glued.get(sound);
    if (!word) glued.set(sound, word = { sound, key: sound, kind: "glued", vowel: false, weight: 1, drop: [...dropCosts(n.sound, true), ...hit.word.drop] });
    word.limit = hit.cost + LIMIT.number * n.weight;
    let best = null;
    for (const f of findWord(pieces, word, { start: GLUED_EDGE, end: BRAND_EDGE }, Math.max(0, hit.start - 4), hit.end)) if (f.end === hit.end && f.start <= hit.start && (!best || f.cost < best.cost)) best = f;
    const off = best ? Math.max(0, best.cost - hit.cost) / n.weight : 9;
    if (off <= LIMIT.number) out.set(hit, [...out.get(hit) || [], { start: best.start, value: n.value, weight: n.weight, english: n.english, off }]);
  }
  return out;
}

// Everyday words the model wrote out exactly (किताब, रुपये) are not products.
function everydayWords(pieces, { sounds }, everyday) {
  const out = [];
  let text = "", start = 0;
  const flush = (end) => {
    const sound = everyday.has(text) ? spokenSound(text) : "", weight = sound ? soundWeight(sound) : 0;
    if (weight > 1 && !sounds.has(sound)) out.push({ kind: "other", start, end, gain: (TRUST.other + EVERYDAY + BASE) * weight });
    text = "";
  };
  pieces.forEach((p, i) => { if (!p.text) return; if (p.begins) { flush(i); start = i; } text += p.text; });
  flush(pieces.length);
  return out;
}

const isSize = (detail) => /^\d+$/u.test(detail);
const signature = (lines) => lines.map((l) => `${l.family}*${l.qty}`).join("|");
const bestFew = (list) => {
  const bySignature = new Map();
  for (const r of list) { const old = bySignature.get(r.key); if (!old || r.value > old.value) bySignature.set(r.key, r); }
  return [...bySignature.values()].sort((a, b) => b.value - a.value).slice(0, KEEP);
};
const numberGain = (n) => NUMBER.base + (NUMBER.slope - n.off) * n.weight + (n.english ? NUMBER.english : 0);
const wordGain = (h) => (TRUST[h.kind === "brand" && h.weight < 2.5 ? "shortBrand" : h.kind] - h.off + BASE) * h.weight + (h.kind === "price" ? PRICE * (1 - h.off / LIMIT.price) : 0);

/**
 * The best few readings of one utterance, best first: { value, lines: [{ family, qty, details, off }], cues }.
 * off = how far the heard name is from the real one (0 = the same, about 0.5 = hardly).
 * Words may not overlap, and a number only counts next to a product.
 */
export function readUtterance(rawPieces, words, everyday = new Set()) {
  const pieces = prepare(rawPieces), ready = listenFor(words), found = findWords(pieces, ready), size = pieces.length;
  const glued = gluedNumbers(pieces, found.filter((h) => h.kind === "brand"), ready), endingAt = Array.from({ length: size + 1 }, () => []);
  for (const h of [...found, ...everydayWords(pieces, ready, everyday)]) if (h.gain > 0 || h.kind === "number") endingAt[h.end].push(h);
  // done: best readings up to here. numbers: a number that waits for its product. open: a product that may still get a detail or a number.
  const done = [[{ value: 0, key: "", lines: [], cues: [] }]], numbers = Array.from({ length: size + 1 }, () => []), open = Array.from({ length: size + 1 }, () => []);
  for (let end = 1; end <= size; end += 1) {
    const closed = [], opened = [];
    const addLine = (r, value, line) => { const lines = [...r.lines, line]; opened.push({ value, key: signature(lines), lines, cues: r.cues }); };
    for (const h of endingAt[end]) {
      const before = done[h.start];
      // "एक सौ बीस": the number after a price is the rest of the price.
      if (h.kind === "number") for (const r of before) if (r.price === h.start) closed.push({ ...r, value: r.value + PRICE / 2 }); else numbers[end].push({ r, qty: h.value, gain: h.gain });
      // "एक क्वार्टर ओल्ड मंक": the size can come before the name. Without a name it says nothing.
      if (h.kind === "detail") {
        for (const n of numbers[h.start]) numbers[end].push({ ...n, gain: n.gain + h.gain, details: [...n.details || [], h.value] });
        for (const r of before) closed.push({ ...r, value: r.value + h.gain / 2 });
      }
      if (h.kind === "soft") for (let gap = 0; gap <= 1; gap += 1) for (const n of numbers[h.start - gap] || []) numbers[end].push({ ...n, gain: n.gain + h.gain });
      // "टुबोर्ग नहीं": none of it (quantity 0).
      if (h.value === "no") for (let gap = 0; gap <= 1; gap += 1) for (const r of open[h.start - gap] || []) {
        const line = r.lines.at(-1), lines = [...r.lines.filter((l) => l.family !== line.family), { ...line, qty: 0 }];
        closed.push({ value: r.value - (line.qty === null ? NO_QUANTITY : 0) + h.gain - GAP * gap, key: signature(lines), lines, cues: [...r.cues, "no"] });
      }
      // "दो दे दो", "तीन कर दो": the product was named in an earlier sentence, so the line has no brand yet.
      if (h.value === "give" || h.value === "make") for (const n of numbers[h.start]) if (!n.r.lines.length) {
        const lines = [{ family: "", qty: n.qty, details: n.details || [], off: 0, instead: h.value === "make" }];
        closed.push({ value: n.r.value + n.gain + h.gain + SAME_PRODUCT, key: signature(lines), lines, cues: [...n.r.cues, "give"] });
      }
      if (["other", "cue", "say", "soft", "price"].includes(h.kind)) for (const r of before) closed.push({ ...r, value: r.value + h.gain, cues: ["cue", "say", "price"].includes(h.kind) ? [...r.cues, h.value === "make" ? "give" : h.value] : r.cues, price: h.kind === "price" ? end : -1 });
      // "दो किंगफिशर स्ट्रॉन्ग एक अल्ट्रा": the second one is the same brand.
      if (h.kind === "detail") for (const n of numbers[h.start]) {
        const last = n.r.lines.at(-1);
        if (last?.qty && !last.details.includes(h.value)) addLine(n.r, n.r.value + n.gain + h.gain + (last.details.length ? SAME_BRAND : 0), { family: last.family, qty: n.qty, details: [h.value], off: last.off });
      }
      if (h.kind === "brand") {
        const line = (qty, size = []) => ({ family: h.value, qty, details: [...h.details || [], ...size], off: h.off }), near = NEAR + NEAR_FIT * (1 - h.off / TRUST.brand) + h.gain;
        for (const r of before) addLine(r, r.value + h.gain + NO_QUANTITY, line(null));
        for (let gap = h.linked ? -1 : 0; gap <= MAX_GAP; gap += 1) for (const n of numbers[h.start - gap] || []) addLine(n.r, n.r.value + n.gain + near - GAP * Math.max(0, gap), line(n.qty, n.details));
        for (const g of glued.get(h) || []) for (const r of done[g.start]) addLine(r, r.value + numberGain(g) + NUMBER.glued + near, line(g.value));
      }
      if (h.kind === "detail" || h.kind === "number") for (let gap = 0; gap <= 1; gap += 1) for (const r of open[h.start - gap] || []) {
        const line = r.lines.at(-1), rest = r.lines.slice(0, -1), cost = GAP * gap;
        if (h.kind === "detail" && !line.details.some((d) => d === h.value || isSize(d) && isSize(h.value))) opened.push({ ...r, value: r.value + h.gain - cost, lines: [...rest, { ...line, details: [...line.details, h.value] }] });
        if (h.kind === "number" && line.qty === null) { const lines = [...rest, { ...line, qty: h.value }]; closed.push({ value: r.value - NO_QUANTITY + h.gain + AFTER - cost, key: signature(lines), lines, cues: r.cues }); }
      }
    }
    open[end] = bestFew(opened);
    done[end] = bestFew([...done[end - 1], ...closed, ...open[end]]);
  }
  return done[size].map(({ value, lines, cues }) => ({ value, lines, cues }));
}
