import test from "node:test";
import assert from "node:assert/strict";
import { checkManual } from "../scripts/ci/check-manual-updated.mjs";

const M = "docs/manual/WineShopPOS_User_Manual_Master_Reconsolidation.md";

test("non user-facing changes pass", () => {
  assert.equal(checkManual(["scripts/ops/x.sh", "tests/a.test.mjs"]).ok, true);
});
test("page change without manual fails", () => {
  const r = checkManual(["src/pages/POS.jsx"]);
  assert.equal(r.ok, false);
  assert.deepEqual(r.userFacing, ["src/pages/POS.jsx"]);
});
test("page change with manual passes", () => {
  assert.equal(checkManual(["src/pages/POS.jsx", M]).ok, true);
});
test("migration without manual fails", () => {
  assert.equal(checkManual(["supabase/migrations/20270101000000_x.sql"]).ok, false);
});
test("opt-out needs a reason", () => {
  assert.equal(checkManual(["src/components/A.jsx"], "Manual: not needed").ok, false);
  assert.equal(checkManual(["src/components/A.jsx"], "Some text\nManual: not needed - internal refactor only").ok, true);
});
