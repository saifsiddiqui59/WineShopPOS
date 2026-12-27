// The bill that best explains everything heard for one customer. Every utterance has a few
// possible readings; a bill explains a reading when all its lines are on the bill. Side talk
// needs no line, and each line must earn its place. A line heard twice (the cashier repeats
// the order) is hardly ever wrong. A line heard once can be side talk that sounds like a
// name, so the less it sounds like the name, the more it needs; until then it is a "?".
const SPREAD = 0.137, LINE = 0.664, LOST = 3.624, SURE_AGAIN = 0.944, SURE_ONCE = 1.2, UNLIKE = 4;
// Quantities people rarely buy need better evidence.
const RARE = { 5: 0.08, 7: 0.25, 8: 0.08, 9: 0.25, 10: 0.08, 11: 0.25, 24: 0.1 };

const lineKey = (l) => `${l.family}*${l.qty}`;
const likely = (u, r) => Math.exp((r.value - u.top) / SPREAD);

function explained(u, bill) {
  let sum = 0;
  for (const r of u.readings) {
    let cost = 0;
    if (r.lines.every((l) => { const qty = bill.get(l.family); if (qty === undefined || (l.qty !== null && l.qty !== qty)) return false; if (l.qty === null) cost += 0.3; return true; })) sum += likely(u, r) * Math.exp(-cost);
  }
  return Math.max(-LOST, Math.log(sum + 1e-9) - u.total);
}
const worth = (heard, bill) => heard.reduce((sum, u) => sum + explained(u, bill), 0) - [...bill.values()].reduce((sum, qty) => sum + LINE + (RARE[qty] || 0) / SPREAD, 0);

function bestBill(heard, banned) {
  const moves = [], single = new Map();
  for (const u of heard) for (const r of u.readings) {
    if ((r.value - u.top) / SPREAD < -5) continue;
    const lines = r.lines.filter((l) => l.qty !== null && lineKey(l) !== banned);
    for (const l of lines) single.set(lineKey(l), l);
    if (lines.length > 1) moves.push(lines);
  }
  for (const l of single.values()) moves.push([l]);
  let bill = new Map(), value = worth(heard, bill);
  // Start empty; each step adds, swaps or removes a line, or takes over a whole reading.
  for (let round = 0; round < 12; round += 1) {
    let next = null;
    const attempt = (b) => { const v = worth(heard, b); if (v > value + 1e-6) { value = v; next = b; } };
    for (const lines of moves) {
      const more = new Map(bill);
      for (const l of lines) more.set(l.family, l.qty);
      attempt(more);
      for (const old of bill.keys()) if (!lines.some((l) => l.family === old)) { const swapped = new Map(more); swapped.delete(old); attempt(swapped); }
    }
    for (const old of bill.keys()) { const less = new Map(bill); less.delete(old); attempt(less); }
    if (!next) break;
    bill = next;
  }
  return { bill, value };
}

/** utterances: results of readUtterance, oldest first. Returns [{ family, qty, details, times, sure }]. */
export function counterBill(utterances) {
  const heard = utterances.filter((r) => r.length).map((readings) => {
    const cues = readings[0].cues, asks = (cues.includes("ask") || cues.includes("no")) && !cues.includes("give");
    const list = readings.some((r) => !r.lines.length) ? readings : [...readings, { value: Math.min(0, readings.at(-1).value), lines: [], cues: [] }];
    // "किंगफिशर कितने का है" is a question, not an order.
    const u = { asks, readings: asks ? list.map((r) => (r.lines.length ? { ...r, value: r.value - SPREAD * 1.2 } : r)) : list };
    u.top = Math.max(...u.readings.map((r) => r.value));
    u.total = Math.log(u.readings.reduce((sum, r) => sum + likely(u, r), 0));
    return u;
  });
  const best = bestBill(heard), out = [];
  for (const [family, qty] of best.bill) {
    // How much worse is the best bill without exactly this line?
    const margin = best.value - bestBill(heard, `${family}*${qty}`).value, votes = new Map();
    let times = 0, off = 1;
    for (const u of heard) {
      let named = false;
      for (const r of u.readings) for (const l of r.lines) if (l.family === family && (l.qty === qty || l.qty === null)) {
        const w = likely(u, r), key = [...l.details].sort().join(" ");
        votes.set(key, (votes.get(key) || 0) + w);
        if (w > 0.4) { named = true; off = Math.min(off, l.off); }
      }
      if (named) times += 1;
    }
    const details = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0];
    out.push({ family, qty, details: details ? details.split(" ") : [], times, sure: margin >= (times > 1 ? SURE_AGAIN : SURE_ONCE + UNLIKE * Math.max(0, off - 0.05)) });
  }
  // A product that was clearly named without a clear quantity still deserves a "?" line.
  for (const u of heard) if (!u.asks) for (const l of u.readings.find((r) => r.value === u.top).lines) {
    if (l.qty === null && !out.some((o) => o.family === l.family)) out.push({ family: l.family, qty: null, details: l.details, times: 1, sure: false });
  }
  return out;
}
