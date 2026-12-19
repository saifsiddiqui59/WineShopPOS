import test from "node:test";
import assert from "node:assert/strict";
import { errorWhere, isOwnScriptError } from "../src/lib/appErrorSource.js";

const origin = "https://wineshoppos.z29.web.core.windows.net";
const lengthError = "Cannot read properties of undefined (reading 'length')";

test("only WineShopPOS's own script errors open the error dialog", () => {
  assert.ok(isOwnScriptError(`${origin}/assets/index-abc.js`, "x", origin));
  assert.ok(isOwnScriptError(`${origin}/src/pages/Login.jsx?t=1`, "x", origin), "dev server files count");
  assert.ok(!isOwnScriptError("chrome-extension://abcdef/content.js", lengthError, origin));
  assert.ok(!isOwnScriptError("https://other.example/script.js", "boom", origin));
  assert.ok(!isOwnScriptError("", "Script error.", origin));
  assert.ok(!isOwnScriptError(`${origin}/assets/index-abc.js`, "Script error.", origin));
});

test("scripts injected into the page (extensions, Edge autofill) are ignored", () => {
  assert.ok(!isOwnScriptError(`${origin}/`, lengthError, origin), "inline script reports the page address");
  assert.ok(!isOwnScriptError(`${origin}/#/login`, lengthError, origin));
  assert.ok(!isOwnScriptError(`${origin}/index.html`, lengthError, origin));
  assert.ok(!isOwnScriptError("", lengthError, origin), "no file and no stack");
  assert.ok(!isOwnScriptError("", lengthError, origin, `TypeError: ${lengthError}\n    at <anonymous>:3:9`));
});

test("an unnamed file still counts when the stack runs through our code", () => {
  const stack = `TypeError: ${lengthError}\n    at x (${origin}/assets/Login-abc.js:1:200)\n    at y (${origin}/assets/index-abc.js:9:10)`;
  assert.ok(isOwnScriptError("", lengthError, origin, stack));
});

test("dialog details name the page and source line", () => {
  assert.equal(errorWhere(`${origin}/assets/Users-x1.js`, 12, 34, "#/admin/users"), "Page: #/admin/users · Source: Users-x1.js:12:34");
  assert.equal(errorWhere("", 0, 0, "#/pos"), "Page: #/pos · Source: unknown");
});
