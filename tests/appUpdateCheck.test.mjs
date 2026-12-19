import test from "node:test";
import assert from "node:assert/strict";
import { entryScriptFrom } from "../src/lib/appUpdateCheck.js";

test("reads the hashed entry script from index.html", () => {
  const html = '<script type="module" crossorigin src="/assets/index-bkjr2CL9.js"></script><link rel="modulepreload" href="/assets/supabase-x.js">';
  assert.equal(entryScriptFrom(html), "index-bkjr2CL9.js");
  assert.equal(entryScriptFrom('<script type="module" src="/src/main.jsx"></script>'), "");
});
