import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const css = read("../src/wineshopTheme.css");
const main = read("../src/main.jsx");

function block(selectorStart) {
  const start = css.indexOf(selectorStart);
  assert.notEqual(start, -1, `${selectorStart} block missing`);
  const open = css.indexOf("{", start);
  return css.slice(open + 1, css.indexOf("}", open));
}
function vars(text) {
  const out = {};
  for (const m of text.matchAll(/(--ws-[a-z-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}
const light = vars(block('html[data-theme="light"]'));
const dark = vars(block('html[data-theme="dark"] {'));

const lum = (hex) => {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test("theme file is the LAST css import so it wins over the earlier stylesheets", () => {
  const imports = [...main.matchAll(/^import\s+"\.\/([^"]+\.css)"/gm)].map((m) => m[1]);
  assert.equal(imports.at(-1), "wineshopTheme.css");
  assert.ok(imports.includes("masterConsolidation.css"));
});

test("light and dark define the full set of variables the app consumes", () => {
  for (const key of ["--ws-bg", "--ws-surface", "--ws-surface-muted", "--ws-text", "--ws-muted", "--ws-border", "--ws-accent", "--ws-accent-strong", "--ws-accent-soft", "--ws-success", "--ws-warning", "--ws-danger", "--ws-sidebar", "--ws-sidebar-muted", "--ws-sidebar-active", "--ws-focus-ring"]) {
    assert.ok(light[key], `light ${key}`);
    assert.ok(dark[key], `dark ${key}`);
  }
});

test("light theme text and status colours meet WCAG AA (4.5:1)", () => {
  const L = light;
  const pairs = [
    ["text on page", L["--ws-text"], L["--ws-bg"]],
    ["text on surface", L["--ws-text"], L["--ws-surface"]],
    ["muted on surface", L["--ws-muted"], L["--ws-surface"]],
    ["muted on page", L["--ws-muted"], L["--ws-bg"]],
    ["muted on table header", L["--ws-muted"], L["--ws-surface-muted"]],
    ["white on primary button", "#ffffff", L["--ws-accent"]],
    ["accent text on surface", L["--ws-accent"], L["--ws-surface"]],
    ["danger on surface", L["--ws-danger"], L["--ws-surface"]],
    ["success on surface", L["--ws-success"], L["--ws-surface"]],
    ["warning on surface", L["--ws-warning"], L["--ws-surface"]],
    ["sidebar text on sidebar", L["--ws-sidebar-muted"], L["--ws-sidebar"]],
    ["white on active nav", "#ffffff", L["--ws-sidebar-active"]],
  ];
  for (const [name, fg, bg] of pairs) assert.ok(contrast(fg, bg) >= 4.5, `${name}: ${contrast(fg, bg).toFixed(2)}`);
});

test("dark theme text, status colours and the primary button meet WCAG AA (4.5:1)", () => {
  const D = dark;
  const pairs = [
    ["text on page", D["--ws-text"], D["--ws-bg"]],
    ["text on surface", D["--ws-text"], D["--ws-surface"]],
    ["muted on surface", D["--ws-muted"], D["--ws-surface"]],
    ["muted on raised", D["--ws-muted"], D["--ws-surface-muted"]],
    ["white on primary button", "#ffffff", D["--ws-accent"]],
    ["danger on surface", D["--ws-danger"], D["--ws-surface"]],
    ["success on surface", D["--ws-success"], D["--ws-surface"]],
    ["warning on surface", D["--ws-warning"], D["--ws-surface"]],
    ["active tab text on surface", "#f1b8c6", D["--ws-surface"]],
  ];
  for (const [name, fg, bg] of pairs) assert.ok(contrast(fg, bg) >= 4.5, `${name}: ${contrast(fg, bg).toFixed(2)}`);
});

test("focus ring is clearly visible against its surface in both themes (3:1)", () => {
  assert.ok(contrast(light["--ws-focus-ring"], light["--ws-surface"]) >= 3);
  assert.ok(contrast(dark["--ws-focus-ring"], dark["--ws-surface"]) >= 3);
});

test("the theme file changes colours only: no layout, size, spacing or font properties", () => {
  const body = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const props = new Set([...body.matchAll(/(?:^|[;{\s])([a-z-]+)\s*:\s*[^;{}]+;/g)].map((m) => m[1]).filter((p) => !p.startsWith("--")));
  const allowed = new Set(["background", "box-shadow", "color", "stroke", "outline", "font-weight", "border-color", "outline-offset"]);
  for (const prop of props) assert.ok(allowed.has(prop), `unexpected property: ${prop}`);
  assert.ok(!/font-family|@import|url\(/.test(body), "no new fonts or network assets");
});

test("loss rows override the table's !important text colour", () => {
  assert.match(css, /\.data-table tr\.row-loss td\s*\{[^}]*color:\s*var\(--ws-danger\)\s*!important/);
});

test("dark mode's black surfaces are left alone (no sidebar/topbar/page background overrides)", () => {
  assert.equal(/html\[data-theme="dark"\]\s+\.(sidebar|consolidated-topbar|page-area|panel)/.test(css), false);
});

test("the new test file is part of the CI node test list", () => {
  assert.ok(read("../.github/workflows/wineshoppos-source-safety.yml").includes("tests/wineshopTheme.test.mjs"));
});

test("large-screen fit only applies at 1700px and wider, and loads before the theme", () => {
  const fit = read("../src/screenFit.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const queries = [...fit.matchAll(/@media\s*\(([^)]*)\)/g)].map((m) => m[1].replace(/\s/g, ""));
  assert.ok(queries.length >= 2);
  for (const q of queries) {
    const m = q.match(/^min-width:(\d+)px$/);
    assert.ok(m && Number(m[1]) >= 1700, `unexpected query ${q}`);
  }
  assert.equal(fit.replace(/@media[^{]*\{[^{}]*\{[^}]*\}\s*\}/g, "").trim(), "", "every rule sits inside a large-screen query");
  const imports = [...main.matchAll(/^import\s+"\.\/([^"]+\.css)"/gm)].map((m) => m[1]);
  assert.equal(imports.indexOf("screenFit.css"), imports.length - 2);
});


test("light purchase table actions and footer no longer inherit legacy dark surfaces", () => {
  assert.match(css, /\.purchase-receiving-table tfoot td\s*\{[^}]*background:\s*var\(--ws-surface-muted\)/);
  assert.match(css, /\.purchase-receiving-table \.table-action\s*\{[^}]*background:\s*var\(--ws-surface\)[^}]*color:\s*var\(--ws-accent\)/);
});

test("standalone product save returns to catalogue with visible success feedback and a refresh retry", () => {
  const add = read("../src/pages/AddProduct.jsx");
  const products = read("../src/pages/Products.jsx");
  const receive = read("../src/pages/Purchases.jsx");
  assert.match(add, /navigate\("\/products",\s*\{[\s\S]*?state:\s*\{\s*createdProduct:/);
  assert.doesNotMatch(add, /navigate\(`\/purchasing\/receive\?newProduct=/);
  assert.match(add, /navigate\("\/purchasing\/ocr"\)/);
  assert.match(products, /saved successfully/);
  assert.match(products, /retriedProduct\.current = createdProduct\.id/);
  assert.match(products, /Add another product/);
  assert.match(receive, /Pack confirmed\. Review any remaining checks/);
  assert.match(receive, /Stock not received: enter at least one case or loose bottle/);
});
