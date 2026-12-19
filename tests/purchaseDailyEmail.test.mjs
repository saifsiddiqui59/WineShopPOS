import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { sendPurchaseDailyEmails } from "../azure-functions/v3-invoice-api/src/purchaseDailyEmailCore.js";

test("daily owner email: sends from the app's mail, records each shop once", async () => {
  const calls = [], mails = [];
  const api = async (action, body) => { calls.push([action, body]); return action === "due" ? { digests: [
    { shop_id: "s1", digest_date: "2026-12-20", to: ["owner@shop.in", "bad"], subject: "Plan", text: "Order today: 2" },
    { shop_id: "s2", digest_date: "2026-12-20", to: [], subject: "Plan", text: "x" },
    { shop_id: "s3", digest_date: "2026-12-20", to: ["o3@shop.in"], subject: "Plan", text: "y" },
  ] } : { ok: true }; };
  const transport = { sendMail: async (m) => { if (m.to === "o3@shop.in") throw new Error("smtp down"); mails.push(m); } };
  const r = await sendPurchaseDailyEmails(null, { digestApi: api, transport, from: "shop@gmail.com" });
  assert.deepEqual(r, { due: 3, sent: 1, failed: 1 });
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, "owner@shop.in");
  assert.equal(mails[0].from, "WineShopPOS <shop@gmail.com>");
  const marks = calls.filter(([a]) => a === "mark").map(([, b]) => [b.shop_id, b.status]);
  assert.deepEqual(marks, [["s1", "SENT"], ["s2", "SKIPPED"], ["s3", "FAILED"]]);
});

test("daily email runs at 9 AM IST, is registered, and the deploy is manual and guarded", () => {
  const src = fs.readFileSync("azure-functions/v3-invoice-api/src/purchaseDailyEmail.js", "utf8");
  assert.match(src, /schedule: "0 30 3 \* \* \*"/);
  assert.ok(fs.readFileSync("azure-functions/v3-invoice-api/src/index.js", "utf8").includes('import "./purchaseDailyEmail.js";'));
  const wf = fs.readFileSync(".github/workflows/wineshoppos-invoice-function-deploy.yml", "utf8");
  assert.ok(wf.includes("workflow_dispatch") && !/\n  push:|\n  schedule:/.test(wf), "manual only");
  assert.ok(wf.includes("inputs.confirm == 'DEPLOY'") && wf.includes("Refuse to overwrite unknown live functions"));
  const edge = fs.readFileSync("supabase/functions/owner-daily-email/index.ts", "utf8");
  assert.ok(edge.includes("WSP_INVOICE_AUTOMATION_SECRET") && edge.includes("purchase_owner_digest_due_v1"));
});
