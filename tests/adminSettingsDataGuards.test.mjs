import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadedCount, requireUserList } from "../src/lib/adminData.js";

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
