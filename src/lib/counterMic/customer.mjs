// What one customer (and the cashier) said so far, and the order it adds up to.
import { counterBill } from "./bill.mjs";
import { FRAME, RATE } from "./hearing.mjs";
import { readUtterance } from "./reading.mjs";

const HESITATION = (1.5 * RATE) / FRAME, BETTER = 0.6, MOST = 40;

export class Customer {
  constructor(words, everyday) { this.words = words; this.everyday = everyday; this.said = []; }

  /** Adds a sentence ({ pieces, start, frames }) and returns the order as it stands now. */
  add({ pieces, start, frames }) {
    const now = { pieces, readings: readUtterance(pieces, this.words, this.everyday), end: start + frames.length }, before = this.said.at(-1);
    // "दो ... टुबोर्ग": someone who thinks between the number and the name makes two
    // sentences, so neighbours are read as one when that makes much more sense. It may only
    // fill in a quantity, not change what was already clear.
    if (before && start - before.end < HESITATION) {
      const both = [...before.pieces, ...pieces], together = readUtterance(both, this.words, this.everyday);
      const apart = [...before.readings[0].lines, ...now.readings[0].lines], lines = together[0].lines;
      if (lines.length === apart.length && apart.every((l, i) => l.family === lines[i].family && (l.qty === null || l.qty === lines[i].qty)) && together[0].value > before.readings[0].value + now.readings[0].value + BETTER) { this.said.pop(); now.pieces = both; now.readings = together; }
    }
    // Nobody pressed a button for a long time: only the latest sentences count.
    this.said = [...this.said, now].slice(-MOST);
    return counterBill(this.said.map((s) => s.readings));
  }
}
