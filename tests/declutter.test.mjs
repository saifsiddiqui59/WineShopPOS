import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");

test("Owner Center shows one note instead of empty charts, and keeps every section", () => {
  const src = read("../src/pages/OwnerCenter.jsx");
  assert.match(src, /const hasChartData = useMemo/);
  assert.match(src, /hasChartData \? <div className="dashboard-chart-grid primary"/);
  assert.match(src, /className="owner-empty-note"/);
  for (const keep of ["LineChartCard", "DonutChartCard", "HorizontalBarChartCard", "Needs attention", "What Should I Do Next?", "Requires Review · 30D", "quick-action-grid"]) assert.ok(src.includes(keep), keep);
});

test("an all-zero line chart is shown as empty, not as a slope", () => {
  const src = read("../src/components/charts/BusinessCharts.jsx");
  assert.match(src, /rows\.every\(\(row\) => Number\(row\?\.\[valueKey\]\) === 0\)/);
  assert.ok(!src.includes('stopColor="#118DFF"'));
});

test("duplicate titles: module heading kept for screen readers, breadcrumb only when useful", () => {
  assert.match(read("../src/index.css"), /\.module-shell > \.module-heading\{position:absolute!important/);
  assert.match(read("../src/components/ModuleLayout.jsx"), /<div className="module-heading">/);
  assert.match(read("../src/components/Layout.jsx"), /meta\.crumbs\.length > 1 \|\| meta\.crumbs\[0\] !== meta\.title \?/);
});

test("the app no longer recreates the legacy built-in snack rows", () => {
  const src = read("../src/context/ShopContext.jsx");
  assert.ok(!src.includes("ensure_quick_snacks_v1"));
});

test("top-bar titles: new pages are named and unknown pages are title-cased", () => {
  const src = read("../src/components/Layout.jsx");
  assert.match(src, /payroll: "Payroll", staff: "Staff Performance"/);
  assert.match(src, /labels\[part\] \|\| titleCase\(part\)/);
});

test("Owner Center hides empty attention tiles, empty lists and baseless change lines (Lovable spec)", () => {
  const src = read("../src/pages/OwnerCenter.jsx");
  assert.match(src, /const hasAttention = Boolean\(/);
  assert.match(src, /\{hasAttention \? <section className="chart-card attention-card">/);
  assert.match(src, /\{Number\(summary\.expenses\) \? <div>/);
  assert.match(src, /\{recommendations\.length \|\| exceptions\.length \? <div/);
  assert.ok(!src.includes("Nothing needs action right now."));
  assert.match(src, /if \(pct === null\) return null;/);
});
