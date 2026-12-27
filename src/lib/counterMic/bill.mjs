// The bill that best explains everything heard for one customer. Every utterance has a few
// possible readings; a bill explains a reading when all its lines are on the bill. Side talk
// needs no line, and each line must earn its place. A line heard twice (the cashier repeats
// the order) is hardly ever wrong. A line heard once can be side talk that sounds like a
// name, so the less it sounds like the name, the more it needs; until then it is a "?".
const SPREAD = 0.137, LINE = 0.664, LOST = 3.624, SURE_AGAIN = 0.944, SURE_ONCE = 1.2, UNLIKE = 4;
// What it costs when the quantity was not heard, when another kind of the same brand was
// heard, or when a kind was heard and the line has none.
// (A brand named only to ask or tell its price, or to say no to it, needs no line.)
const UNCOUNTED = 0.3, OTHER_KIND = 1, NO_KIND = 0.5;
// A reading this likely (1 = the best one) counts as having been said.
const HEARD = 0.4, ABOUT = 0.6;
// Quantities people rarely buy need better evidence.
const RARE = { 5: 0.08, 7: 0.25, 8: 0.08, 9: 0.25, 10: 0.08, 11: 0.25, 24: 0.1 };

const likely = (u, r) => Math.exp((r.value - u.top) / SPREAD);
const rare = (qty) => RARE[qty] ?? (qty > 12 || typeof qty === "string" ? 0.25 : 0);

/** "strong" and "ultra" are two kinds, "strong" and "strong can" can be the same bottle. */
const otherKind = (a, b) => !a.details.every((d) => b.details.includes(d)) && !b.details.every((d) => a.details.includes(d));
const sameLine = (a, b) => a.family === b.family && a.qty === b.qty && !otherKind(a, b);

/** What it costs to find all lines of a reading on the bill. Two kinds in one sentence need two lines. */
function linesCost(r, bill) {
  const used = new Map(), talk = r.cues.some((c) => c !== "give");
  let sum = 0;
  for (const line of r.lines) {
    if (line.qty === null && talk) continue;
    let cost = Infinity, found = null;
    for (const b of bill) if (b.family === line.family && (line.qty === null || line.qty === b.qty)) {
      const other = otherKind(line, b) || (used.has(b) && `${used.get(b)}` !== `${line.details}`);
      const c = (line.qty === null ? UNCOUNTED : 0) + (other ? OTHER_KIND : line.details.length && !b.details.length ? NO_KIND : 0);
      if (c < cost) { cost = c; found = b; }
    }
    if (!found) return Infinity;
    used.set(found, line.details);
    sum += cost;
  }
  return sum;
}
const named = (line) => `${line.family}*${line.qty}*${line.details}`;
function explained(u, whole) {
  // Only the brands heard in this sentence matter, so most bills were already worked out.
  const bill = whole.filter((l) => u.brands.has(l.family)), key = bill.map(named).join("|"), known = u.known.get(key);
  if (known !== undefined) return known;
  let sum = 0;
  for (const r of u.readings) sum += likely(u, r) * Math.exp(-linesCost(r, bill));
  const fit = Math.max(-LOST, Math.log(sum + 1e-9) - u.total);
  u.known.set(key, fit);
  return fit;
}
const worth = (heard, bill) => heard.reduce((sum, u) => sum + explained(u, bill), 0) - bill.reduce((sum, l) => sum + LINE + rare(l.qty) / SPREAD, 0);

function bestBill(heard, banned) {
  const moves = new Map();
  for (const u of heard) for (const r of u.readings) {
    if ((r.value - u.top) / SPREAD < -5) continue;
    const lines = r.lines.filter((l) => l.qty !== null && !(banned && sameLine(l, banned)));
    for (const l of lines) moves.set(named(l), [l]);
    if (lines.length > 1) moves.set(lines.map(named).join("|"), lines);
  }
  let bill = [], value = worth(heard, bill);
  // Start empty; each step adds, swaps or removes a line, or takes over a whole reading.
  // One brand can be on the bill twice only as two kinds, or when one sentence has both ("दो किंगफिशर एक अल्ट्रा").
  for (let round = 0; round < 12; round += 1) {
    let next = null;
    const attempt = (b) => { const v = worth(heard, b); if (v > value + 1e-6) { value = v; next = b; } };
    for (const lines of moves.values()) {
      const more = bill.filter((b) => lines.every((l) => l.family !== b.family || otherKind(l, b)));
      for (const l of lines) if (more.every((b) => l.family !== b.family || otherKind(l, b) || (lines.includes(b) && `${l.details}` !== `${b.details}`))) more.push(l);
      attempt(more);
      for (const old of bill) if (more.includes(old)) attempt(more.filter((b) => b !== old));
    }
    for (const old of bill) attempt(bill.filter((b) => b !== old));
    if (!next) break;
    bill = next;
  }
  return { bill, value };
}

/** Works out what refers to earlier sentences: "टुबोर्ग नहीं", "तीन कर दो", "एक और टुबोर्ग". */
function settle(utterances) {
  const out = [], quantity = new Map();
  let last = null;
  for (const readings of utterances) {
    const now = readings.map((r) => ({ ...r, lines: r.lines.map((l) => (l.family ? l : { ...l, family: last?.family, details: l.details.length ? l.details : last?.details })).filter((l) => l.family)
      .map((l) => (String(l.qty)[0] === "+" ? { ...l, qty: Number(l.qty) + (Number(quantity.get(l.family)) || 0), instead: true } : l)) }));
    for (const l of now[0].lines) {
      // From here on, what was said about this product before no longer counts.
      if (l.qty === 0 || l.instead) for (const before of out) for (const r of before) r.lines = r.lines.filter((x) => x.family !== l.family || otherKind(x, l));
      if (l.qty !== null) quantity.set(l.family, l.qty);
    }
    // "किंगफिशर कितने का है" ... "दो दे दो": in a question the name may be only the second best reading.
    const about = now.find((r) => r.lines.length && r.value > now[0].value - ABOUT);
    if (about) last = { family: about.lines.at(-1).family, details: about.lines.at(-1).details };
    out.push(now.map((r) => ({ ...r, lines: r.lines.filter((l) => l.qty !== 0) })));
  }
  return out;
}

/** utterances: results of readUtterance, oldest first. Returns [{ family, qty, details, times, sure }]. */
export function counterBill(utterances) {
  const heard = settle(utterances.filter((r) => r.length)).map((readings) => {
    const cues = readings[0].cues, asks = (cues.includes("ask") || cues.includes("no")) && !cues.includes("give");
    const list = readings.some((r) => !r.lines.length) ? readings : [...readings, { value: Math.min(0, readings.at(-1).value), lines: [], cues: [] }];
    // "किंगफिशर कितने का है" is a question, not an order.
    const u = { asks: asks || cues.includes("price"), readings: asks ? list.map((r) => (r.lines.length ? { ...r, value: r.value - SPREAD * 1.2 } : r)) : list };
    u.top = Math.max(...u.readings.map((r) => r.value));
    u.brands = new Set(u.readings.flatMap((r) => r.lines.map((l) => l.family)));
    u.known = new Map();
    u.total = Math.log(u.readings.reduce((sum, r) => sum + likely(u, r), 0));
    return u;
  });
  const best = bestBill(heard), out = [];
  for (const line of best.bill) {
    // How much worse is the best bill without exactly this line?
    const margin = best.value - bestBill(heard, line).value, votes = new Map();
    let times = 0, off = 1;
    for (const u of heard) {
      let said = false;
      for (const r of u.readings) for (const l of r.lines) if (l.family === line.family && (l.qty === line.qty || l.qty === null) && !otherKind(l, line)) {
        const w = likely(u, r), key = [...l.details].sort().join(" ");
        // "दो ओल्ड मंक" ... "दो ओल्ड मंक क्वार्टर": saying no size speaks only a little against the size.
        votes.set(key, (votes.get(key) || 0) + (key ? w : w / 2));
        if (w > HEARD) { said = true; off = Math.min(off, l.off); }
      }
      if (said) times += 1;
    }
    const details = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0];
    out.push({ family: line.family, qty: line.qty, details: details ? details.split(" ") : [], times, sure: times > 0 && margin >= (times > 1 ? SURE_AGAIN : SURE_ONCE + UNLIKE * Math.max(0, off - 0.05)) });
  }
  // A product that was clearly named without a clear quantity still deserves a "?" line.
  for (const u of heard) if (!u.asks) for (const l of u.readings.find((r) => r.value === u.top).lines) {
    if (l.qty === null && !out.some((o) => o.family === l.family)) out.push({ family: l.family, qty: null, details: l.details, times: 1, sure: false });
  }
  return out;
}
