import test from "node:test";
import assert from "node:assert/strict";
import { errorWhere, isOwnScriptError } from "../src/lib/appErrorSource.js";

const origin = "https://wineshoppos.z29.web.core.windows.net";

test("only WineShopPOS's own script errors open the error dialog", () => {
  assert.ok(isOwnScriptError(`${origin}/assets/index-abc.js`, "x", origin));
  assert.ok(!isOwnScriptError("chrome-extension://abcdef/content.js", "Cannot read properties of undefined (reading 'length')", origin));
  assert.ok(!isOwnScriptError("https://other.example/script.js", "boom", origin));
  assert.ok(!isOwnScriptError("", "Script error.", origin));
  assert.ok(isOwnScriptError("", "Cannot read properties of undefined", origin), "unknown file keeps today's behaviour");
});

test("dialog details name the page and source line", () => {
  assert.equal(errorWhere(`${origin}/assets/Users-x1.js`, 12, 34, "#/admin/users"), "Page: #/admin/users · Source: Users-x1.js:12:34");
  assert.equal(errorWhere("", 0, 0, "#/pos"), "Page: #/pos · Source: unknown");
});
