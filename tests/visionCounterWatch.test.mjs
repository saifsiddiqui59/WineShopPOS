import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createCounterAnalyzer, needsNoBillAlert, toGray } from "../src/lib/vision/counterAnalyzer.js";
import { createBarcodeGate, createOfflineTracker, fitSize, zoneRect } from "../src/lib/vision/counterWatch.js";
import { clipStem, dayFolderName, isExpiredDay, parseEvents } from "../src/lib/vision/clipStore.js";
import { counterFeatures, normalizeWatch } from "../src/lib/vision/cameraConfig.js";
import { validateGtin } from "../src/lib/barcode.js";

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const frame = (value, n = 64 * 48) => new Float32Array(n).fill(value);
function withBox(base, value, fraction, n = 64 * 48) {
  const f = frame(base, n);
  for (let i = 0; i < Math.round(n * fraction); i += 1) f[i] = value;
  return f;
}

test("counter analyser: bottle placed then removed gives one visit with its duration", () => {
  const a = createCounterAnalyzer();
  let t = 0;
  const events = [];
  const run = (f, times) => { for (let i = 0; i < times; i += 1) { t += 500; const r = a.sample(f, t); if (r.event) events.push(r.event); } };
  run(frame(100), 10); // learn empty counter
  run(withBox(100, 200, 0.2), 60); // 30 s with items
  run(frame(100), 10);
  assert.deepEqual(events.map((e) => e.type), ["start", "end"]);
  const secs = (events[1].at - events[1].since) / 1000;
  assert.ok(secs >= 29 && secs <= 33, `visit ~30s, got ${secs}`);
});

test("counter analyser ignores lights switching on and small flicker", () => {
  const a = createCounterAnalyzer();
  let t = 0;
  let starts = 0;
  for (let i = 0; i < 10; i += 1) a.sample(frame(80), (t += 500));
  for (let i = 0; i < 40; i += 1) if (a.sample(frame(140), (t += 500)).event) starts += 1; // whole counter brighter
  for (let i = 0; i < 40; i += 1) if (a.sample(withBox(140, 220, 0.02), (t += 500)).event) starts += 1; // 2% flicker
  assert.equal(starts, 0);
});

test("toGray converts RGBA to luminance", () => {
  const g = toGray(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255]), 2);
  assert.ok(Math.abs(g[0] - 255) < 0.01 && g[1] === 0);
});

test("no-bill decision: short visits, waiting, billed and alert", () => {
  const visit = { since: 1_000_000, at: 1_030_000 };
  assert.equal(needsNoBillAlert({ since: 1_000_000, at: 1_010_000 }, [], { now: 2e6 }), "short");
  assert.equal(needsNoBillAlert(visit, [], { now: 1_060_000 }), "wait");
  assert.equal(needsNoBillAlert(visit, [1_100_000], { now: 1_200_000 }), "billed", "bill within 2 min after");
  assert.equal(needsNoBillAlert(visit, [980_000], { now: 1_200_000 }), "billed", "bill just before items left");
  assert.equal(needsNoBillAlert(visit, [500_000, 1_300_000], { now: 1_400_000 }), "alert");
});

test("offline tracker reports once after 3 minutes and once when back", () => {
  const tr = createOfflineTracker({ offlineAfterMs: 180000 });
  assert.equal(tr.update("playing", 0), null);
  assert.equal(tr.update("error", 60000), null);
  assert.equal(tr.update("reconnecting", 170000), null);
  const off = tr.update("error", 181000);
  assert.deepEqual(off, { type: "CAMERA_OFFLINE", since: 0, at: 181000 });
  assert.equal(tr.update("error", 300000), null, "not repeated");
  assert.deepEqual(tr.update("playing", 400000), { type: "CAMERA_BACK", since: 0, at: 400000 });
  assert.equal(tr.update("playing", 401000), null);
});

test("zone rectangle and fitting stay inside the frame", () => {
  assert.deepEqual(zoneRect({ x: 0.5, y: 0.5, w: 0.5, h: 0.5 }, 640, 360), { sx: 320, sy: 180, sw: 320, sh: 180 });
  assert.deepEqual(zoneRect(null, 640, 360), { sx: 0, sy: 0, sw: 640, sh: 360 });
  assert.equal(zoneRect(null, 0, 0), null);
  assert.deepEqual(fitSize(1920, 1080, 64, 48), { width: 64, height: 36 });
  assert.deepEqual(fitSize(320, 180, 640, 360), { width: 320, height: 180 }, "never upscales");
});

test("CCTV barcode gate: valid codes only, seen twice, not repeated", () => {
  const g = createBarcodeGate({ validate: validateGtin, repeatMs: 15000 });
  assert.equal(g.push("8901234567891", 0), null, "bad check digit");
  assert.equal(g.push("4006381333931", 0), null, "first sighting");
  assert.equal(g.push("4006381333931", 1000), "4006381333931");
  assert.equal(g.push("4006381333931", 2000), null, "not offered again soon");
  g.push("", 3000);
  g.push("4006381333931", 20000);
  assert.equal(g.push("4006381333931", 21000), "4006381333931");
});

test("clip folders: names and retention", () => {
  const d = new Date(2026, 11, 19, 9, 5, 7);
  assert.equal(dayFolderName(d), "2026-12-19");
  assert.equal(clipStem(d), "09-05-07");
  assert.equal(isExpiredDay("2026-12-13", 7, d), false);
  assert.equal(isExpiredDay("2026-12-12", 7, d), true);
  assert.equal(isExpiredDay("Important", 1, d), false, "never touches other folders");
  assert.deepEqual(parseEvents('{"type":"sale"}\nnot json\n\n{"type":"visit"}\n').map((e) => e.type), ["sale", "visit"]);
});

test("watch settings: defaults, limits and which features run", () => {
  assert.deepEqual(normalizeWatch(null), { noBill: true, noBillSeconds: 20, offline: true, record: false, keepDays: 7, barcode: false });
  assert.equal(normalizeWatch({ noBillSeconds: 2, keepDays: 999 }).noBillSeconds, 8);
  assert.equal(normalizeWatch({ keepDays: 999 }).keepDays, 60);
  assert.equal(counterFeatures({ streamName: "" }).any, false, "nothing runs without a camera");
  const f = counterFeatures({ streamName: "counter", zone: null });
  assert.equal(f.offline, true);
  assert.equal(f.noBill, false, "no-bill needs a counter area");
  assert.equal(counterFeatures({ streamName: "counter", zone: { x: 0, y: 0, w: 1, h: 1 } }).noBill, true);
});

test("billing integration is one guarded call and CCTV codes need a click", () => {
  const pos = read("src/pages/POS.jsx");
  assert.equal((pos.match(/notifySaleConfirmed\(saleId,receipt\);/g) || []).length, 1);
  const events = read("src/lib/vision/saleEvents.js");
  assert.match(events, /catch \{/);
  const watch = read("src/components/vision/CounterWatch.jsx");
  assert.match(watch, /injectScan\(offer\.code, \{ source: "CCTV" \}\)/);
  assert.equal((watch.match(/injectScan\(/g) || []).length, 1, "only from the Add to bill button");
  assert.match(watch, /recorder = new MediaRecorder\(canvas\.captureStream/);
  assert.ok(!/audio: true/.test(watch), "clips are video only");
  assert.match(read("src/App.jsx"), /<Route path="hardware\/counter-recordings" element=\{<VisionCounterRecordings\/>\}\/>/);
});

test("vision events migration: server builds the text, throttles, and keeps the table private", () => {
  const sql = read("supabase/migrations/20261219230000_vision_counter_events_v1.sql");
  assert.match(sql, /revoke all on public\.vision_events from anon, authenticated/);
  assert.match(sql, /interval '10 minutes'/);
  assert.match(sql, /to_regprocedure\('public\.notification_enqueue_owner_v1/);
  assert.match(sql, /not in \('ADMIN','MANAGER'\)/);
});
