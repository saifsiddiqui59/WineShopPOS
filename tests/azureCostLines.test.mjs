import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const rows = [
  [10.004, "Azure App Service", "wineshoppos", "/subs/x/rg/wineshoppos/sites/wineshoppos-ai-1a61d5885c", "INR"],
  [2, "Storage", "wineshoppos", "/subs/x/rg/wineshoppos/storage/wspaifn1a61d5885c", "INR"],
  [5, "Azure App Service", "wineshoppos", "/subs/x/rg/wineshoppos/sites/wsp-v3-invoice-53b6e9a1", "INR"],
  [1, "Storage", "wineshoppos", "/subs/x/rg/wineshoppos/storage/wspinv5c9453b6e9a1", "INR"],
  [3, "Azure App Service", "wineshoppos", "/subs/x/rg/wineshoppos/sites/wsp-v3-dev-invoice-53b6e9a1", "INR"],
  [4, "Storage", "wineshoppos", "/subs/x/rg/wineshoppos/storage/wineshoppos", "INR"],
  [6, "Bandwidth", "wineshoppos", "/subs/x/rg/wineshoppos/storage/wineshoppos", "INR"],
  [0.001, "Storage", "wineshoppos", "/subs/x/rg/wineshoppos/storage/wspv4d66ca1d443", "INR"],
  [99, "Azure App Service", "rg-retailgrowth-dev", "/subs/x/rg/rg-retailgrowth-dev/sites/other", "INR"],
  [77, "Azure App Service", "flex-8a68", "/subs/x/rg/flex/sites/rgai-dev-functions-d4e5ddbd", "INR"],
];
const result = { properties: { columns: ["Cost", "ServiceName", "ResourceGroupName", "ResourceId", "Currency"].map((name) => ({ name })), rows } };

test("only WineShopPOS resources are kept and split by the right usage", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cost-")), "cost.json");
  fs.writeFileSync(file, JSON.stringify(result));
  const out = JSON.parse(execFileSync("python3", [new URL("../scripts/ops/azure_cost_lines.py", import.meta.url).pathname, file], { encoding: "utf8" }));
  const by = Object.fromEntries(out.lines.map((l) => [l.key, l]));
  const total = out.lines.reduce((s, l) => s + l.amount, 0);
  assert.equal(Math.round(total * 100) / 100, 31, "other projects excluded; zero-rounded line dropped");
  assert.equal(by["AI:Azure-App-Service:wineshoppos-ai-1a61d5885c"].basis, "AI_REQUESTS");
  assert.equal(by["AI:Storage:wspaifn1a61d5885c"].category, "AI");
  assert.equal(by["OCR:Azure-App-Service:wsp-v3-invoice-53b6e9a1"].basis, "INVOICE_SCANS");
  assert.equal(by["OTHER:Azure-App-Service:wsp-v3-dev-invoice-53b6e9a1"].basis, "EQUAL", "dev resources are not shop usage");
  assert.match(by["OTHER:Azure-App-Service:wsp-v3-dev-invoice-53b6e9a1"].description, /Dev\/QA/);
  assert.equal(by["HOSTING:Bandwidth:wineshoppos"].basis, "SALES");
  assert.equal(by["AI:Azure-App-Service:wineshoppos-ai-1a61d5885c"].amount, 10);
  assert.ok(!out.lines.some((l) => /retailgrowth|rgai/.test(l.key)));
});

test("ingest function only trusts GitHub tokens for this repo, branch, environment and workflow", () => {
  const src = fs.readFileSync(new URL("../supabase/functions/azure-cost-ingest/index.ts", import.meta.url), "utf8");
  for (const s of ['repository_id: "1350566616"', 'ref: "refs/heads/main"', 'environment: "wineshoppos-deploy"', "wineshoppos-azure-cost-sync.yml@refs/heads/main", 'audience: AUDIENCE', "platform_infra_cost_azure_sync_v1"]) assert.ok(src.includes(s), s);
});
