import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");

test("Account theme select saves immediately through update_my_theme and rolls back on error", () => {
  const src = read("../src/pages/Account.jsx");
  assert.match(src, /onChange=\{\(e\)=>changeTheme\(e\.target\.value\)\}/);
  const fn = src.slice(src.indexOf("async function changeTheme"), src.indexOf("async function changePassword"));
  assert.match(fn, /supabase\.rpc\("update_my_theme", \{ p_theme: theme \}\)/);
  assert.match(fn, /notifyThemePreference\(previous\)/);
  assert.match(fn, /await refreshAccess\(\)/);
});

test("Owner Center Requires Review tile links to Loss & Exceptions", () => {
  const src = read("../src/pages/OwnerCenter.jsx");
  assert.match(src, /<Link className="attention-metric-link" to="\/owner\/exceptions"[^>]*><span>Requires Review · 30D<\/span>/);
  assert.match(read("../src/App.jsx"), /owner\/exceptions|"exceptions"/);
});
