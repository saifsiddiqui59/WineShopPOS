#!/usr/bin/env node
// Fails a pull request that changes what users see but does not update the
// user manual (Help & Manual). Opt out only with a line in the PR description:
//   Manual: not needed - <reason>
import { execFileSync } from "node:child_process";

const USER_FACING = [
  /^src\/pages\//,
  /^src\/components\//,
  /^src\/config\/navigation\.js$/,
  /^src\/App\.jsx$/,
  /^supabase\/migrations\/.+\.sql$/,
  /^azure-functions\/ai-owner-assistant\/src\/(agentConfig|index)\.js$/,
];
const MANUAL = "docs/manual/WineShopPOS_User_Manual_Master_Reconsolidation.md";

export function checkManual(changed, body = "") {
  const userFacing = changed.filter((f) => USER_FACING.some((re) => re.test(f)));
  if (userFacing.length === 0) return { ok: true, reason: "no user-facing files changed" };
  if (changed.includes(MANUAL)) return { ok: true, reason: "manual updated" };
  const optOut = /^\s*manual:\s*not needed\s*[-–—:]\s*\S.{3,}/im.test(body || "");
  if (optOut) return { ok: true, reason: "PR description says the manual is not needed" };
  return { ok: false, userFacing };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const base = process.argv[2] || "HEAD^1";
  const head = process.argv[3] || "HEAD";
  const changed = execFileSync("git", ["diff", "--name-only", base, head], { encoding: "utf8" })
    .split("\n").map((s) => s.trim()).filter(Boolean);
  const result = checkManual(changed, process.env.PR_BODY || "");
  if (result.ok) {
    console.log(`Manual check passed: ${result.reason}.`);
  } else {
    console.log(`::error::This PR changes what users see but does not update ${MANUAL}.`);
    console.log("Update the manual (and azure-functions/ai-owner-assistant/src/appKnowledge.js for AI Manager help), then run npm run sync:user-manual.");
    console.log('If no user can notice the change, add a line to the PR description: "Manual: not needed - <reason>".');
    console.log("User-facing files changed:\n" + result.userFacing.map((f) => "  " + f).join("\n"));
    process.exit(1);
  }
}
