import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadedCount, requireUserList, shopUserErrorMessage } from "../src/lib/adminData.js";

test("settings counts distinguish unavailable data from an empty array", () => {
  for (const value of [undefined, null, {}, "invalid"]) assert.equal(loadedCount(value), "Not loaded");
  assert.equal(loadedCount([]), 0);
  assert.equal(loadedCount([{}, {}]), 2);
});

test("user list rejects malformed or missing payloads", () => {
  for (const value of [undefined, null, {}, {users: null}, {users: {}}, {users: [null]}, {users: [{}]}]) {
    assert.throws(() => requireUserList(value), /unexpected server response/);
  }
  assert.deepEqual(requireUserList({users: []}), []);
  const rows = [{id: "test-user"}];
  assert.equal(requireUserList({users: rows}), rows);
});

test("admin routes use guarded values", () => {
  const settings = readFileSync(new URL("../src/pages/Settings.jsx", import.meta.url), "utf8");
  const users = readFileSync(new URL("../src/pages/Users.jsx", import.meta.url), "utf8");
  for (const key of ["products", "sales", "purchases"]) {
    assert.ok(settings.includes("loadedCount(" + key + ")"));
    assert.ok(!settings.includes(key + ".length"));
  }
  assert.ok(users.includes("setUsers(requireUserList(data))"));
});

test("user management displays the actionable HTTP error, without internal details", async () => {
  const http = (message, status = 400) => ({ context: new Response(JSON.stringify({ok:false,message}), {status}) });
  assert.match(await shopUserErrorMessage(http("Shop user limit reached (10)")), /Shop user limit reached \(10\)/);
  assert.equal(await shopUserErrorMessage(http("A user with this email address has already been registered")), "An account with this email already exists.");
  assert.equal(await shopUserErrorMessage(http("Invalid session", 401)), "Your session has expired. Sign in again.");
  assert.match(await shopUserErrorMessage(http("SHOP_ACCESS_DISABLED")), /subscription/);
  assert.doesNotMatch(await shopUserErrorMessage(http("SQL secret or internal exception")), /SQL secret/);
  assert.match(await shopUserErrorMessage({context:new Response("not JSON",{status:500})}), /Unable to complete/);
  assert.match(await shopUserErrorMessage(null,{ok:false,message:"Shop user limit reached (20)"}), /20/);
  const users = readFileSync(new URL("../src/pages/Users.jsx", import.meta.url), "utf8");
  assert.ok(users.includes("await shopUserErrorMessage(error, data)"));
  assert.ok(users.includes("disabled={creating}"));
});
