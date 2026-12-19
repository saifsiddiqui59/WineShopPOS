import test from "node:test";
import assert from "node:assert/strict";
import { hasExplicitQuantities, isPurchaseOrderIntent, parseDeliverDate, formatPurchaseOrderDraft } from "../src/purchaseOrderIntent.js";

test("purchase order intent, including typos", () => {
  assert.equal(isPurchaseOrderIntent("create purcase order to give on 30thh dec"), true);
  assert.equal(isPurchaseOrderIntent("create purchase order to give on 30th dec"), true);
  assert.equal(isPurchaseOrderIntent("make a PO for Friday"), true);
  assert.equal(isPurchaseOrderIntent("what should I order for new year"), true);
  assert.equal(isPurchaseOrderIntent("What were today's sales?"), false);
  assert.equal(isPurchaseOrderIntent("how do I create a purchase order"), false);
  assert.equal(isPurchaseOrderIntent("is WineShopPOS working"), false);
});

test("delivery date parsing", () => {
  const t = "2026-12-20";
  assert.equal(parseDeliverDate("create purcase order to give on 30thh dec", t), "2026-12-30");
  assert.equal(parseDeliverDate("po for dec 30", t), "2026-12-30");
  assert.equal(parseDeliverDate("po for 5 jan", t), "2027-01-05");
  assert.equal(parseDeliverDate("po for 30/12", t), "2026-12-30");
  assert.equal(parseDeliverDate("po for tomorrow", t), "2026-12-21");
  assert.equal(parseDeliverDate("po in 3 days", t), "2026-12-23");
  assert.equal(parseDeliverDate("po on 28th", t), "2026-12-28");
  assert.equal(parseDeliverDate("po for friday", t), "2026-12-25");
  assert.equal(parseDeliverDate("make a purchase order", t), null);
});

test("draft formatting", () => {
  const empty = formatPurchaseOrderDraft({ deliver_by: "2026-12-30", suppliers: [] });
  assert.match(empty, /nothing needs ordering yet/);
  const full = formatPurchaseOrderDraft({ deliver_by: "2026-12-30", estimated_total: 12400, missing_cost_items: 0,
    runs_out_before_delivery: [{ product: "KF Strong", days_left: 3 }],
    suppliers: [{ supplier_name: "ABC Distributors", item_count: 1, cases: 2, est_cost: 12400,
      items: [{ product: "KF Strong", units: 24, cases: 2, runs_out_before_delivery: true }] }] });
  assert.match(full, /ABC Distributors/);
  assert.match(full, /KF Strong: 2 cases \(24 bottles\) ⚠/);
  assert.match(full, /₹12,400/);
  assert.match(full, /nothing has been ordered or sent/);
});

test("explicit quantities go to the language model", () => {
  assert.equal(hasExplicitQuantities("make PO to Sai for 24 bottles old monk"), true);
  assert.equal(hasExplicitQuantities("purchase order 5 cases kingfisher"), true);
  assert.equal(hasExplicitQuantities("create purchase order to give on 30th dec"), false);
});
