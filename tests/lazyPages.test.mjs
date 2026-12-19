import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { isChunkLoadError, shouldReloadAfterChunkError } from "../src/lib/chunkReload.js";

function memoryStorage() { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; }

test("recognises chunk download failures from Chrome, Edge, Safari and Firefox", () => {
  assert.ok(isChunkLoadError(new TypeError("Failed to fetch dynamically imported module: https://x/assets/POS-abc.js")));
  assert.ok(isChunkLoadError(new TypeError("Importing a module script failed.")));
  assert.ok(isChunkLoadError(new Error("error loading dynamically imported module")));
  assert.ok(!isChunkLoadError(new Error("Cannot read properties of undefined")));
});

test("reloads at most once per 30 seconds per tab, so it can never loop", () => {
  const s = memoryStorage();
  assert.equal(shouldReloadAfterChunkError(1_000_000, s), true);
  assert.equal(shouldReloadAfterChunkError(1_010_000, s), false);
  assert.equal(shouldReloadAfterChunkError(1_031_000, s), true);
  assert.equal(shouldReloadAfterChunkError(1, { getItem() { throw new Error("blocked"); } }), false, "no storage: never reload");
});

test("all pages except Login load on open, inside one Suspense boundary", () => {
  const app = fs.readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.equal((app.match(/^import [A-Za-z0-9_]+ from "\.\/pages\//gm) || []).length, 1, "only Login stays eager");
  assert.match(app, /^import Login from "\.\/pages\/Login";$/m);
  assert.ok((app.match(/lazyPage\(\(\) => import\("\.\/pages\//g) || []).length >= 50);
  assert.match(app, /<Suspense fallback=\{<div className="page-loading" role="status">Loading…<\/div>\}><Routes>/);
  assert.match(app, /<\/Routes><\/Suspense><\/>;/);
});
