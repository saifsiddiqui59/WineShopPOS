import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { previousPeriod, percentChange } from "../src/lib/businessDate.js";

test("previous period: today, yesterday, last N days and month-to-date", () => {
  assert.deepEqual(previousPeriod("TODAY", "2026-12-19", "2026-12-19"), { from: "2026-12-18", to: "2026-12-18", label: "yesterday" });
  assert.deepEqual(previousPeriod("D7", "2026-12-13", "2026-12-19"), { from: "2026-12-06", to: "2026-12-12", label: "previous 7 days" });
  assert.deepEqual(previousPeriod("MTD", "2026-12-01", "2026-12-19"), { from: "2026-11-01", to: "2026-11-19", label: "same days last month" });
  assert.deepEqual(previousPeriod("MTD", "2027-03-01", "2027-03-31"), { from: "2027-02-01", to: "2027-02-28", label: "same days last month" }, "clamped to a shorter month");
  assert.deepEqual(previousPeriod("MTD", "2027-01-01", "2027-01-05"), { from: "2026-12-01", to: "2026-12-05", label: "same days last month" }, "January compares with December");
  assert.equal(previousPeriod("TODAY", "", ""), null);
});

test("percent change is null when the previous value was zero", () => {
  assert.equal(percentChange(150, 100), 50);
  assert.equal(percentChange(50, 100), -50);
  assert.equal(percentChange(10, 0), null);
  assert.equal(percentChange(-20, -10), -100);
});

test("Owner Center loads the comparison next to the main summary and shows it on the money cards", () => {
  const src = fs.readFileSync(new URL("../src/pages/OwnerCenter.jsx", import.meta.url), "utf8");
  assert.match(src, /previousPeriod\(period\.preset, period\.from, period\.to\)/);
  assert.equal((src.match(/<ChangeLine /g) || []).length, 3);
  assert.match(src, /\}, \[period\.from, period\.to, period\.preset\]\);/);
});
