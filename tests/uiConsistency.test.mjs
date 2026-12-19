import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");
const css = read("../src/uiConsistency.css");

test("main buttons share one height (40 px, 44 px on touch) and one corner shape", () => {
  assert.match(css, /button\.primary-button, button\.secondary-button, button\.danger-button,\s*a\.primary-button, a\.secondary-button, a\.danger-button \{\s*min-height: 40px;\s*border-radius: 8px !important;/);
  assert.match(css, /@media \(pointer: coarse\)[\s\S]*min-height: 44px/);
  assert.doesNotMatch(css, /pos-checkout-card/, "Complete Sale keeps its own 50 px size");
});

test("small buttons are not tiny, and the sheet holds sizes only (no colours)", () => {
  assert.match(css, /\.table-action \{ min-height: 32px;/);
  assert.match(css, /\.icon-button \{ min-height: 36px; min-width: 36px;/);
  assert.doesNotMatch(css, /(?<![-\w])(color|background)\s*:/);
});

test("loaded after the older sheets and before screen-fit and the colour theme", () => {
  const main = read("../src/main.jsx");
  assert.ok(main.indexOf('import "./uiConsistency.css"') < main.indexOf('import "./wineshopTheme.css"'));
  assert.ok(main.indexOf('import "./uiConsistency.css"') > main.indexOf('import "./masterConsolidation.css"') || !main.includes("masterConsolidation.css"));
});

test("POS help text hides behind a remembered Tips button; key cashier text stays", () => {
  const pos = read("../src/pages/POS.jsx");
  assert.match(pos, /localStorage\.getItem\("wsp-pos-tips"\)==="1"/);
  assert.match(pos, /showTips\?"pos-page pos-v5h":"pos-page pos-v5h pos-tips-hidden"/);
  assert.equal((pos.match(/className="pos-help"/g) || []).length, 5);
  assert.match(pos, /<strong>Ready to bill<\/strong>/);
  assert.match(read("../src/components/CounterFloat.jsx"), /<span className="pos-help">A small always-on-top/);
  assert.match(css, /\.pos-tips-hidden \.pos-help \{ display: none !important; \}/);
});

test("Payroll totals get their own row on narrow screens", () => {
  assert.match(css, /@media \(max-width: 900px\)[\s\S]*\.payroll-toolbar > \.payroll-totals \{[\s\S]*grid-column: 1 \/ -1; order: -1;/);
});

test("period chips are 48 px pills and owner KPI cards are rounder with larger equal-width figures", () => {
  const sel = read("../src/components/ui/PeriodSelector.jsx");
  assert.match(sel, /"primary-button period-chip" : "secondary-button period-chip"/);
  assert.match(sel, /aria-pressed=\{preset === option\.id\}/);
  assert.match(css, /button\.period-chip \{ min-height: 48px; padding: 0 18px; border-radius: 999px !important; \}/);
  assert.match(css, /\.executive-metrics \.metric-card > strong \{ font-size: 30px;/);
});
