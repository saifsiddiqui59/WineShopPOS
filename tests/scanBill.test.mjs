import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  chipLabel,
  decideScan,
  describeScanResult,
  formatInr,
  summarizeScanBill,
  SAME_CODE_COOLDOWN_MS,
} from "../src/lib/scanBill.js";

const line = (id, name, price, quantity, unitPrice) => ({
  product: { id, name, price },
  quantity,
  ...(unitPrice === undefined ? {} : { unitPrice }),
});

test("formatInr uses Indian grouping and hides .00 on whole rupees", () => {
  assert.equal(formatInr(1840), "₹1,840");
  assert.equal(formatInr(1234567.5), "₹12,34,567.50");
  assert.equal(formatInr(0), "₹0");
  assert.equal(formatInr(0.1 + 0.2), "₹0.30");
  assert.equal(formatInr(NaN), "₹0");
  assert.equal(formatInr(undefined), "₹0");
});

test("summary: count is units, total matches POS arithmetic", () => {
  const s = summarizeScanBill([line("a", "Wine A", 450, 2), line("b", "Whisky B", 940, 1)]);
  assert.equal(s.count, 3);
  assert.equal(s.total, 1840);
  assert.equal(s.lines.length, 2);
  assert.equal(s.lines[0].amount, 900);
});

test("summary: a price override on the line wins over the product price", () => {
  const s = summarizeScanBill([line("a", "Wine A", 450, 2, 400)]);
  assert.equal(s.total, 800);
  assert.equal(s.lines[0].unit, 400);
});

test("summary: discount is subtracted, capped, and the total never goes below zero", () => {
  const cart = [line("a", "Wine A", 100, 1)];
  assert.equal(summarizeScanBill(cart, 30).total, 70);
  assert.equal(summarizeScanBill(cart, 30).discount, 30);
  assert.equal(summarizeScanBill(cart, 500).total, 0);
  assert.equal(summarizeScanBill(cart, 500).discount, 100);
  assert.equal(summarizeScanBill(cart, -5).total, 100);
});

test("summary: bad input is ignored instead of crashing the camera screen", () => {
  assert.deepEqual(summarizeScanBill(null).lines, []);
  assert.equal(summarizeScanBill(undefined).total, 0);
  const s = summarizeScanBill([line("a", "Wine A", 100, 0), line("b", "Neg", 100, -2), { product: null, quantity: 1 }]);
  assert.equal(s.lines.length, 1);
  assert.equal(s.lines[0].name, "Item");
  assert.equal(s.total, 0);
});

test("summary: float noise is rounded to paise", () => {
  const s = summarizeScanBill([line("a", "A", 0.1, 1), line("b", "B", 0.2, 1)]);
  assert.equal(s.total, 0.3);
});

test("chip label is singular, plural and empty aware", () => {
  assert.equal(chipLabel({ count: 0 }), "No items yet");
  assert.equal(chipLabel(null), "No items yet");
  assert.equal(chipLabel({ count: 1 }), "1 item");
  assert.equal(chipLabel({ count: 4 }), "4 items");
});

test("decideScan: same barcode is ignored while it stays in view, then allowed again", () => {
  let last = null;
  let d = decideScan(last, "8901", 1000);
  assert.equal(d.accept, true);
  last = d.next;
  d = decideScan(last, "8901", 1000 + 600);
  assert.equal(d.accept, false);
  last = d.next; // window slides while the bottle is still held up
  d = decideScan(last, "8901", 1000 + 600 + SAME_CODE_COOLDOWN_MS - 1);
  assert.equal(d.accept, false);
  last = d.next;
  d = decideScan(last, "8901", last.at + SAME_CODE_COOLDOWN_MS);
  assert.equal(d.accept, true);
});

test("decideScan: a different barcode is accepted immediately", () => {
  const first = decideScan(null, "8901", 1000);
  const second = decideScan(first.next, "8902", 1050);
  assert.equal(second.accept, true);
  assert.equal(second.next.code, "8902");
});

test("describeScanResult gives a short line for every POS outcome", () => {
  assert.deepEqual(describeScanResult({ ok: true, productName: "Wine A" }), { ok: true, text: "Wine A added" });
  assert.deepEqual(describeScanResult({ ok: false, status: "PRODUCT_NOT_FOUND", barcode: "123" }), { ok: false, text: "Not found: 123" });
  assert.equal(describeScanResult({ ok: false, status: "CHECKOUT_LOCKED" }).ok, false);
  assert.match(describeScanResult({ ok: false, status: "NOT_ADDED", productName: "Rum" }).text, /Rum not added/);
  assert.equal(describeScanResult(undefined).ok, false);
});

// Guards for the shared camera component: other pages (Inventory, Returns, Stock Count,
// Purchases, Bulk import) must keep the original "one barcode then close" behaviour.
const scannerSrc = readFileSync(new URL("../src/components/MobileBarcodeScanner.jsx", import.meta.url), "utf8");
const posSrc = readFileSync(new URL("../src/pages/POS.jsx", import.meta.url), "utf8");

test("scanner stays one-shot by default and still stops the camera on accept", () => {
  assert.match(scannerSrc, /continuous = false,/);
  assert.match(scannerSrc, /accepted = true;\s*stopScanner\(\);/);
  assert.match(scannerSrc, /if \(continuousRef\.current\) \{[\s\S]*?return;\s*\}\s*accepted = true;/);
});

test("continuous mode always schedules the next frame (the loop can never die)", () => {
  const block = scannerSrc.slice(scannerSrc.indexOf("if (continuousRef.current) {\n        // Keep"));
  assert.match(block.slice(0, 1200), /window\.setTimeout\(\s*scanFrame/);
  assert.match(scannerSrc, /Never let an unreadable decode end a continuous scanning session/);
});

test("POS closes the camera on detect only when continuous mode is off", () => {
  assert.match(posSrc, /continuous=\{keepCameraOpen\}/);
  assert.match(posSrc, /if\(meta\?\.continuous\)\{setScanFeedback\(describeScanResult\(result\)\);return;\}\s*setMobileScannerOpen\(false\);/);
  assert.match(posSrc, /onBackToBill=\{\(\)=>setMobileScannerOpen\(false\)\}/);
});

test("floating bill is read-only: the chip component never touches the cart or the database", () => {
  const chipSrc = readFileSync(new URL("../src/components/ScanBillChip.jsx", import.meta.url), "utf8");
  assert.doesNotMatch(chipSrc, /supabase|setCart|rpc\(|fetch\(/);
});
