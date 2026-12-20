import test from "node:test";
import assert from "node:assert/strict";
import { AnswerCache, conversationIsAboutChange, helpFastAnswer, isChangeRequest } from "../src/costRouting.js";

test("change requests go to the stronger model", () => {
  for (const m of ["Add 12 bottles of Old Monk", "3 Kingfisher broken", "change old monk price to 430",
    "send today's summary to my telegram", "Electricity bill 2400 expense", "hide kingfisher strong", "msg sai send 2 cases"]) {
    assert.equal(isChangeRequest(m), true, m);
  }
  for (const m of ["What were today's sales?", "How is my business this week?", "what is the price of old monk",
    "which products may run out", "how do I add a product?"]) {
    assert.equal(isChangeRequest(m), false, m);
  }
});

test("a short reply after a change question stays on the stronger model", () => {
  const history = [{ role: "user", content: "add 12 kingfisher" }, { role: "assistant", content: "Which one: 500 ml or 650 ml?" }];
  assert.equal(conversationIsAboutChange("the 650 ml one", history), true);
  assert.equal(conversationIsAboutChange("what were sales yesterday and why were they low compared to last week", history), false);
  const pending = [{ role: "user", content: "x" }, { role: "assistant", content: 'ok\n[Card "Old Monk stock: 5 → 17": waiting for owner\'s Confirm]' }];
  assert.equal(conversationIsAboutChange("make it 10", pending), true);
});

test("clear how-to questions are answered from help knowledge without the model", () => {
  const r = helpFastAnswer("how do I add bulk inventory?");
  assert.ok(r);
  assert.equal(r.sources[0], "/purchasing/receive");
  assert.match(r.answer, /1\. /);
  assert.equal(helpFastAnswer("how much did I sell today?"), null);
  assert.equal(helpFastAnswer("configure interplanetary teleportation"), null);
});

test("answer cache expires and is per user, shop and question", () => {
  let t = 0;
  const c = new AnswerCache({ ttlMs: 1000, max: 2, now: () => t });
  const k = { userId: "u", shopId: "s", scope: "SHOP", message: "Today's sales?" };
  c.set(k, { answer: "₹100" });
  assert.equal(c.get({ ...k, message: "today's   SALES" }).answer, "₹100");
  assert.equal(c.get({ ...k, userId: "v" }), null);
  t = 1001;
  assert.equal(c.get(k), null);
  c.set({ ...k, message: "a" }, 1); c.set({ ...k, message: "b" }, 2); c.set({ ...k, message: "c" }, 3);
  assert.equal(c.get({ ...k, message: "a" }), null);
});
