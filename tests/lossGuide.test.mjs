import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { lossGuide, severityRank } from "../src/lib/lossGuide.js";
test("every exception gets a plain title and next step; unknown types are safe", () => {
  assert.match(lossGuide("CASH_VARIANCE").next, /Recount/);
  assert.equal(lossGuide("SALE_VOID").title, lossGuide("VOID").title);
  const u = lossGuide("NEW_RULE_X");
  assert.equal(u.title, "New rule x");
  assert.ok(u.what && u.next);
  assert.ok(lossGuide(null).title);
});
test("high before medium before low", () => {
  assert.deepEqual(["LOW", "HIGH", "MEDIUM", "?"].sort((a, b) => severityRank(a) - severityRank(b)), ["HIGH", "MEDIUM", "LOW", "?"]);
});
test("lookback change reloads; resolved history is collapsed; every card has an open button", () => {
  const src = fs.readFileSync(new URL("../src/pages/OwnerExceptions.jsx", import.meta.url), "utf8");
  assert.match(src, /useEffect\(\(\)=>\{load\(\)\},\[days\]\);/);
  assert.match(src, /<details className="panel loss-resolved">/);
  assert.match(src, /className="primary-button loss-open" to=\{r\.action_path\|\|"\/owner"\}/);
  assert.match(src, /rpc\("loss_control_exceptions_v3",\{p_days:Number\(days\)\}\)/);
});

test("the page never shows All clear before data has loaded", () => {
  const src = fs.readFileSync(new URL("../src/pages/OwnerExceptions.jsx", import.meta.url), "utf8");
  assert.match(src, /\{!loaded\?<div className="loss-status" role="status">/);
  assert.match(src, /setLoaded\(true\);/);
});
