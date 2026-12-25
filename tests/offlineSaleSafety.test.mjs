import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { queueOfflineSale, listOfflineSales } from "../src/lib/offlineQueue.js";
import { saveCheckoutAttempt, updateCheckoutAttempt } from "../src/lib/checkoutJournal.js";

// Minimal IndexedDB: writes only become visible when the transaction commits,
// and `failWritesTo` makes a commit abort the way a full disk does.
function installFakeIndexedDb({ failWritesTo = null } = {}) {
  const stores = new Map();
  const later = (fn) => setTimeout(fn, 0);
  const request = (result) => {
    const req = { result };
    later(() => req.onsuccess?.());
    return req;
  };
  const db = {
    objectStoreNames: { contains: () => true },
    close() {},
    transaction(name) {
      const rows = stores.get(name) || stores.set(name, new Map()).get(name);
      const tx = { error: null };
      return Object.assign(tx, {
        objectStore: () => ({
          get: (id) => request(rows.get(id)),
          getAll: () => request([...rows.values()]),
          put(row) {
            later(() => {
              if (name === failWritesTo) {
                tx.error = new Error("QuotaExceededError");
                tx.onabort?.();
                return;
              }
              rows.set(row.id, row);
              tx.oncomplete?.();
            });
            return {};
          },
        }),
      });
    },
  };
  globalThis.indexedDB = { open: () => request(db) };
  return { failWritesTo: (name) => { failWritesTo = name; } };
}

const sale = { clientSaleId: "sale-1", offlineCreatedAt: "2026-12-25T10:00:00.000Z", items: [] };
const attempt = { id: "checkout-1", shopId: "shop", userId: "user", payload: { cart: [] } };

test("an offline sale is stored by the time saving reports success", async () => {
  installFakeIndexedDb();
  assert.equal(await queueOfflineSale(sale), "sale-1");
  assert.deepEqual((await listOfflineSales()).map((row) => row.id), ["sale-1"]);
});

test("a failed offline save is reported, never shown as saved", async () => {
  installFakeIndexedDb({ failWritesTo: "sale_queue" });
  await assert.rejects(queueOfflineSale(sale), /QuotaExceededError/);
});

test("an offline sale is not reported saved when its encryption key could not be stored", async () => {
  installFakeIndexedDb({ failWritesTo: "crypto_keys" });
  await assert.rejects(queueOfflineSale(sale), /QuotaExceededError/);
});

test("billing is blocked when the checkout recovery record cannot be saved", async () => {
  installFakeIndexedDb({ failWritesTo: "attempts" });
  await assert.rejects(saveCheckoutAttempt(attempt), /QuotaExceededError/);
});

test("billing is blocked when the checkout recovery key cannot be saved", async () => {
  installFakeIndexedDb({ failWritesTo: "crypto_keys" });
  await assert.rejects(saveCheckoutAttempt(attempt), /QuotaExceededError/);
});

test("a failed checkout status update is reported, so auto print is skipped rather than repeated", async () => {
  const storage = installFakeIndexedDb();
  await saveCheckoutAttempt(attempt);
  storage.failWritesTo("attempts");
  await assert.rejects(updateCheckoutAttempt("checkout-1", { autoPrintRequested: true }), /QuotaExceededError/);
});

// ShopContext is a React module, so run its real completeSale source with the browser parts stubbed.
function loadCompleteSale({ reachable, queue }) {
  const source = fs.readFileSync("src/context/ShopContext.jsx", "utf8");
  const start = source.indexOf("async function completeSale(");
  const end = source.indexOf("async function syncOfflineSales(");
  assert.ok(start > 0 && end > start);
  const deps = {
    getTerminalId: () => "terminal",
    nextTerminalSequence: () => 1,
    probeBackendConnectivity: async () => ({ reachable }),
    queueOfflineSale: queue,
    setInventory() {},
    setSales() {},
    isQuickSnack: () => false,
    num: Number,
    refreshAll() {},
    supabase: { rpc: async () => ({ data: null, error: null }) },
  };
  return new Function(...Object.keys(deps), `${source.slice(start, end)}; return completeSale;`)(...Object.values(deps));
}

const cart = [{ product: { id: "p1", name: "Beer", price: 100 }, quantity: 1, unitPrice: 100 }];

test("a new sale is still saved offline when the backend is unreachable", async () => {
  const queued = [];
  const completeSale = loadCompleteSale({ reachable: false, queue: async (p) => queued.push(p.clientSaleId) });
  const result = await completeSale(cart, "CASH", { checkoutId: "c1" });
  assert.equal(result.ok && result.offline, true);
  assert.deepEqual(queued, ["c1"]);
});

for (const [name, options] of [["plain", {}], ["discounted", { discount: 10 }]]) {
  test(`retrying an unresolved ${name} checkout stays unresolved if the connection drops`, async () => {
    const queued = [];
    const completeSale = loadCompleteSale({ reachable: false, queue: async (p) => queued.push(p.clientSaleId) });
    const result = await completeSale(cart, "CASH", { ...options, checkoutId: "c1", retryingUnknown: true });
    assert.equal(result.ok, false);
    assert.equal(result.unknown, true);
    assert.deepEqual(queued, [], "the first attempt may already be a sale, so it must not be queued again");
  });
}

test("the Sell page marks its retry of an unresolved checkout", () => {
  const pos = fs.readFileSync("src/pages/POS.jsx", "utf8");
  const start = pos.indexOf("async function retryUnknownCheckout(");
  assert.match(pos.slice(start, pos.indexOf("async function startNewSale(")), /retryingUnknown:true/);
});
