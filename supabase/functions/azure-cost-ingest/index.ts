// Receives the daily Azure cost lines from the GitHub job "WineShopPOS Azure cost sync" and saves them as
// shared infrastructure costs (split per shop by real usage in the database).
// Security: no stored secret. The caller must present a GitHub Actions OIDC token, signed by GitHub, for
// exactly this repository, branch, environment and workflow. Only then is the service role used, and only
// for platform_infra_cost_azure_sync_v1. verify_jwt is off because the token is GitHub's, not Supabase's.
import { createRemoteJWKSet, jwtVerify } from "npm:jose@5.9.6";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const ISSUER = "https://token.actions.githubusercontent.com";
const AUDIENCE = "wineshoppos-cost-ingest";
const JWKS = createRemoteJWKSet(new URL(`${ISSUER}/.well-known/jwks`));
const EXPECTED = {
  repository: "saifsiddiqui59/WineShopPOS",
  repository_id: "1350566616",
  repository_owner_id: "80577424",
  ref: "refs/heads/main",
  environment: "wineshoppos-deploy",
};
const WORKFLOW_PREFIX = "saifsiddiqui59/WineShopPOS/.github/workflows/wineshoppos-azure-cost-sync.yml@refs/heads/main";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "POST only" });
  const auth = req.headers.get("Authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return json(401, { error: "Missing token" });

  let claims: Record<string, unknown>;
  try {
    const { payload } = await jwtVerify(token, JWKS, { issuer: ISSUER, audience: AUDIENCE, clockTolerance: 60 });
    claims = payload as Record<string, unknown>;
  } catch {
    return json(401, { error: "Invalid token" });
  }
  for (const [key, value] of Object.entries(EXPECTED)) {
    if (String(claims[key] ?? "") !== value) return json(403, { error: `Token not allowed (${key})` });
  }
  if (!String(claims.workflow_ref ?? "").startsWith(WORKFLOW_PREFIX)) return json(403, { error: "Token not allowed (workflow)" });

  let body: { months?: Array<{ month?: string; lines?: unknown[] }> };
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "Body must be JSON" });
  }
  const months = Array.isArray(body?.months) ? body.months.slice(0, 3) : [];
  if (!months.length) return json(400, { error: "No months" });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const results = [];
  for (const m of months) {
    if (!/^\d{4}-\d{2}-01$/.test(String(m?.month)) || !Array.isArray(m?.lines)) return json(400, { error: "Bad month entry" });
    const { data, error } = await db.rpc("platform_infra_cost_azure_sync_v1", { p_month: m.month, p_lines: m.lines });
    if (error) return json(500, { error: "Save failed", month: m.month });
    results.push(data);
  }
  return json(200, { ok: true, results });
});
