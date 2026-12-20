import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  DEFAULT_IDLE_MINUTES,
  IDLE_CHOICES,
  RESTORE_TTL_MS,
  createKeyScanBuffer,
  describeFloatScan,
  floatMode,
  formatCountdown,
  formatRupees,
  makeStash,
  msUntilAutoClear,
  normalizeIdleMinutes,
  shouldAutoClear,
  stashIsRestorable,
  summarizeFloatBill,
} from "../src/lib/counterFloat.js";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const pos = read("../src/pages/POS.jsx");
const float = read("../src/components/CounterFloat.jsx") + read("../src/components/useCounterFloat.jsx");

// Feed a string to the reader like a scanner would: one key every `gap` ms, then Enter.
function type(buffer, text, { gap = 15, start = 1000, finish = "Enter" } = {}) {
  let t = start;
  let result = null;
  for (const ch of text) {
    result = buffer.key(ch, t) ?? result;
    t += gap;
  }
  if (finish) result = buffer.key(finish, t);
  return result;
}

test("scanner-speed digits ending in Enter are read as one barcode", () => {
  const buffer = createKeyScanBuffer();
  assert.equal(type(buffer, "8901234567890"), "8901234567890");
});

test("Tab also finishes a scan (some scanners are set up that way)", () => {
  const buffer = createKeyScanBuffer();
  assert.equal(type(buffer, "8901234567890", { finish: "Tab" }), "8901234567890");
});

test("slow human typing is ignored", () => {
  const buffer = createKeyScanBuffer();
  assert.equal(type(buffer, "8901234567890", { gap: 250 }), null);
});

test("codes shorter than the minimum length are ignored", () => {
  const buffer = createKeyScanBuffer();
  assert.equal(type(buffer, "12345"), null);
});

test("a long pause starts a new scan instead of gluing two together", () => {
  const buffer = createKeyScanBuffer();
  buffer.key("1", 1000);
  buffer.key("2", 1010);
  assert.equal(type(buffer, "8901234567890", { start: 5000 }), "8901234567890");
});

test("two identical bottles scanned one after another are two scans (no de-duplication)", () => {
  const buffer = createKeyScanBuffer();
  assert.equal(type(buffer, "8901234567890", { start: 1000 }), "8901234567890");
  assert.equal(type(buffer, "8901234567890", { start: 1600 }), "8901234567890");
});

test("a scanner that sends no Enter is read after a short idle pause", () => {
  const buffer = createKeyScanBuffer();
  assert.equal(type(buffer, "8901234567890", { finish: null }), null);
  assert.equal(buffer.pending(), 13);
  assert.equal(buffer.flushIfIdle(1000 + 13 * 15 + 50), null, "not idle long enough yet");
  assert.equal(buffer.flushIfIdle(1000 + 13 * 15 + 400), "8901234567890");
  assert.equal(buffer.pending(), 0);
});

test("modifier and named keys are not added to the barcode", () => {
  const buffer = createKeyScanBuffer();
  buffer.key("Shift", 900);
  assert.equal(type(buffer, "8901234567890"), "8901234567890");
});

test("leading zeros survive", () => {
  const buffer = createKeyScanBuffer();
  assert.equal(type(buffer, "0012345678"), "0012345678");
});

test("bill summary matches the POS arithmetic: sum of unit price x quantity, minus discount, never below zero", () => {
  const cart = [
    { product: { id: "a", name: "Whisky", price: 1000 }, quantity: 2 },
    { product: { id: "b", name: "Beer", price: 150 }, quantity: 3, unitPrice: 140 },
    { product: { id: "c", name: "Bad row", price: 10 }, quantity: 0 },
  ];
  const s = summarizeFloatBill(cart, 50);
  assert.equal(s.count, 5);
  assert.equal(s.total, 2000 + 420 - 50);
  assert.equal(s.lines.length, 2);
  assert.equal(summarizeFloatBill(cart, 99999).total, 0);
  assert.equal(summarizeFloatBill([], 0).total, 0);
  assert.equal(summarizeFloatBill(null, 0).count, 0);
});

test("rupee formatting", () => {
  assert.equal(formatRupees(1250), "₹1,250");
  assert.equal(formatRupees(99.5), "₹99.50");
  assert.equal(formatRupees("x"), "₹0");
});

test("float mode: ready, building, locked", () => {
  assert.equal(floatMode({ cartLength: 0, locked: false }), "READY");
  assert.equal(floatMode({ cartLength: 3, locked: false }), "BUILDING");
  assert.equal(floatMode({ cartLength: 3, locked: true }), "LOCKED");
  assert.equal(floatMode({ cartLength: 0, locked: true }), "LOCKED");
});

test("idle auto-clear only fires for an idle, editable, non-empty bill", () => {
  const base = { cartLength: 2, lastActivityAt: 0, now: 3 * 60 * 1000, idleMinutes: 3, locked: false };
  assert.equal(shouldAutoClear(base), true);
  assert.equal(shouldAutoClear({ ...base, now: 3 * 60 * 1000 - 1 }), false, "one ms early");
  assert.equal(shouldAutoClear({ ...base, locked: true }), false, "never while checkout is in progress");
  assert.equal(shouldAutoClear({ ...base, cartLength: 0 }), false, "nothing to clear");
  assert.equal(shouldAutoClear({ ...base, idleMinutes: 0 }), false, "Never = disabled");
  assert.equal(shouldAutoClear({ ...base, idleMinutes: "abc" }), false);
});

test("countdown helpers", () => {
  const base = { cartLength: 1, lastActivityAt: 1000, now: 1000 + 170_000, idleMinutes: 3, locked: false };
  assert.equal(msUntilAutoClear(base), 10_000);
  assert.equal(msUntilAutoClear({ ...base, locked: true }), null);
  assert.equal(msUntilAutoClear({ ...base, idleMinutes: 0 }), null);
  assert.equal(msUntilAutoClear({ ...base, now: 1000 + 999_999 }), 0);
  assert.equal(formatCountdown(10_000), "10s");
  assert.equal(formatCountdown(65_000), "1m 05s");
});

test("restore stash keeps ids, quantities and line prices, and expires after 10 minutes", () => {
  const cart = [
    { product: { id: "a", name: "Whisky", price: 1000 }, quantity: 2 },
    { product: { id: "b", name: "Beer", price: 150 }, quantity: 1, unitPrice: 140 },
    { product: { name: "no id" }, quantity: 1 },
  ];
  const stash = makeStash(cart, 5000);
  assert.deepEqual(stash.rows, [
    { productId: "a", quantity: 2, unitPrice: 1000 },
    { productId: "b", quantity: 1, unitPrice: 140 },
  ]);
  assert.equal(makeStash([], 1), null);
  assert.equal(stashIsRestorable(stash, 5000 + RESTORE_TTL_MS - 1), true);
  assert.equal(stashIsRestorable(stash, 5000 + RESTORE_TTL_MS), false);
  assert.equal(stashIsRestorable(null, 1), false);
});

test("idle choices and default", () => {
  assert.deepEqual([...IDLE_CHOICES], [0, 2, 3, 5]);
  assert.equal(DEFAULT_IDLE_MINUTES, 3);
  assert.equal(normalizeIdleMinutes("5"), 5);
  assert.equal(normalizeIdleMinutes("0"), 0);
  assert.equal(normalizeIdleMinutes("7"), 3);
  assert.equal(normalizeIdleMinutes(undefined), 3);
});

test("scan feedback text covers every POS result", () => {
  assert.deepEqual(describeFloatScan({ ok: true, productName: "Beer" }), { ok: true, text: "Beer added" });
  assert.match(describeFloatScan({ ok: false, status: "PRODUCT_NOT_FOUND", barcode: "123" }).text, /Not found: 123/);
  assert.match(describeFloatScan({ ok: false, status: "CHECKOUT_LOCKED" }).text, /Open the app/);
  assert.match(describeFloatScan({ ok: false, status: "NOT_ADDED", productName: "Beer" }).text, /Beer not added/);
  assert.equal(describeFloatScan(undefined).ok, false);
});

// ---- source guards: the floater must stay a display + scan forwarder ----

test("the floater never prices, saves or pays a bill and never uses the shared scan injector", () => {
  for (const forbidden of ["supabase", "completeSale", "checkout(", ".rpc(", "injectScan", "fetch("]) {
    assert.equal(float.includes(forbidden), false, `CounterFloat.jsx must not contain ${forbidden}`);
  }
  assert.ok(float.includes("documentPictureInPicture"));
  assert.ok(float.includes("scannerSettings"));
});

test("POS wires scans to the one processBarcode path and locks the float during checkout", () => {
  assert.match(pos, /onScan:processBarcode/);
  assert.match(pos, /locked:checkoutPhase!=="EDITING"\|\|Boolean\(postSale\)\|\|busy/);
  assert.match(pos, /onNewSale:startNewSale/);
});

test("the small window is mounted on both POS screens so it survives the sale-completed screen", () => {
  assert.equal(pos.split("{counterFloat.portal}").length - 1, 2);
  const hookAt = pos.indexOf("const counterFloat=useCounterFloat(");
  const earlyReturnAt = pos.indexOf("if(postSale){");
  assert.ok(hookAt > 0 && hookAt < earlyReturnAt, "hook must run before the early return");
});

test("idle clear resets exactly what the Clear Bill button resets", () => {
  const marker = 'className="secondary-button pos-v5h-clear"';
  const button = pos.slice(pos.indexOf(marker), pos.indexOf("Clear Bill\n", pos.indexOf(marker)));
  const fnStart = pos.indexOf("function clearIdleBill(){");
  assert.notEqual(fnStart, -1);
  const fn = pos.slice(fnStart, pos.indexOf("\n  }\n", fnStart));
  const calls = new Set(
    (button.match(/sessionStorage\.removeItem\(cartStorageKey\)|clearApproval\(\)|set(?!Message)[A-Z]\w*\([^)]*\)/g) || []),
  );
  assert.ok(calls.size >= 15, "expected the full reset list from the Clear Bill button");
  for (const call of calls) assert.ok(fn.includes(call), `clearIdleBill is missing ${call}`);
});

test("restore only works onto an empty, editable bill and only for active products", () => {
  const fnStart = pos.indexOf("function restoreFloatRows(rows){");
  const fn = pos.slice(fnStart, pos.indexOf("\n  }\n", fnStart));
  assert.match(fn, /checkoutPhase!=="EDITING"\|\|postSale\|\|cart\.length/);
  assert.match(fn, /p\.id===row\.productId&&p\.active/);
});

test("the new test file is part of the CI node test list", () => {
  const workflow = read("../.github/workflows/wineshoppos-source-safety.yml");
  assert.ok(workflow.includes("tests/counterFloat.test.mjs"));
});

test("floating window grows one line per extra product and stops at the cap", async () => {
  const m = await import("../src/lib/counterFloat.js");
  assert.equal(m.floatWindowHeight(0), m.FLOAT_BASE_HEIGHT);
  assert.equal(m.floatWindowHeight(3), m.FLOAT_BASE_HEIGHT);
  assert.equal(m.floatWindowHeight(5), m.FLOAT_BASE_HEIGHT + 1 * m.FLOAT_LINE_HEIGHT);
  assert.equal(m.floatWindowHeight(4), m.FLOAT_BASE_HEIGHT, "4 lines fit the start size");
  assert.equal(m.floatWindowHeight(500), m.FLOAT_MAX_HEIGHT);
  assert.equal(m.floatWindowHeight(500, 400), 400);
  assert.equal(m.floatWindowHeight(500, 100), m.FLOAT_BASE_HEIGHT, "never smaller than the start size");
  assert.equal(m.floatWindowHeight("x"), m.FLOAT_BASE_HEIGHT);
});

test("the hook resizes the window from the bill line count and the list uses the window height", () => {
  const hook = fs.readFileSync(new URL("../src/components/useCounterFloat.jsx", import.meta.url), "utf8");
  const view = fs.readFileSync(new URL("../src/components/CounterFloat.jsx", import.meta.url), "utf8");
  assert.match(hook, /floatWindowHeight\(floatLineCount\)/);
  assert.ok(!/reverse\(\)\.slice\(/.test(view), "float lists every line");
  assert.match(hook, /pip\.resizeBy\(0, target - inner\)/);
  assert.match(hook, /\}, \[pip, floatLineCount\]\);/);
  assert.match(view, /max-height:max\(84px,calc\(100vh - 176px\)\)/);
  assert.match(view, /grid-template-rows:28px minmax\(0,1fr\) 56px 36px;row-gap:10px;padding:12px;border:1px solid/, "176px chrome = 2+24+28+56+36+30");
});

test("floating bill: quick add and Complete sale appear after the first scan and reuse POS functions", () => {
  const view = fs.readFileSync(new URL("../src/components/CounterFloat.jsx", import.meta.url), "utf8");
  const hook = fs.readFileSync(new URL("../src/components/useCounterFloat.jsx", import.meta.url), "utf8");
  // Only while items are on the bill (BUILDING), never on the empty or locked screen.
  assert.match(view, /\{building \? \(\s*<div className="cf-quick"/);
  assert.match(view, /\{building \? \(\s*<div className="cf-pay"/);
  assert.match(view, /className=\{sale\.blocked \? "cf-complete is-blocked" : "cf-complete"\}/);
  // POS owns pricing, stock and the server checkout; the window only calls the same functions.
  assert.match(pos, /onQuickAdd:addQuickButton/);
  assert.match(pos, /onPaymentMethod:setPaymentMethod/);
  assert.match(pos, /onCompleteSale:checkout,/);
  assert.match(pos, /quickItems,\n/);
  // A locked window (payment running, receipt showing) refuses both actions.
  const complete = hook.slice(hook.indexOf("function completeFromFloat()"), hook.indexOf("function openApp()"));
  assert.match(complete, /if \(lockedRef\.current\)/);
  assert.match(complete, /if \(sale\.blocked\)/);
  const quick = hook.slice(hook.indexOf("function quickAdd(item)"), hook.indexOf("function completeFromFloat()"));
  assert.match(quick, /if \(lockedRef\.current\)/);
});
