// Daily owner purchase email: hands the shops that are due today to the app's own mail sender
// (the Gmail-backed invoice Azure Function) and records what was sent.
// Only callers holding WSP_INVOICE_AUTOMATION_SECRET (the invoice Function) can use it. No user data is accepted.
import { createClient } from "npm:@supabase/supabase-js@2";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

function safeEqual(a: string, b: string) {
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
  const expected = Deno.env.get("WSP_INVOICE_AUTOMATION_SECRET") || "";
  if (!expected || !safeEqual(req.headers.get("x-wsp-automation-secret") || "", expected)) {
    return json({ ok: false, error: "Unauthorized" }, 401);
  }
  const url = Deno.env.get("SUPABASE_URL"), key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return json({ ok: false, error: "Service configuration incomplete" }, 500);
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "");
    if (action === "due") {
      const { data, error } = await db.rpc("purchase_owner_digest_due_v1");
      if (error) throw error;
      return json({ ok: true, digests: data || [] });
    }
    if (action === "mark") {
      const status = String(body?.status || "").toUpperCase();
      if (!["SENT", "FAILED", "SKIPPED"].includes(status)) return json({ ok: false, error: "Bad status" }, 400);
      const { error } = await db.rpc("purchase_owner_digest_mark_v1", {
        p_shop: String(body?.shop_id || ""),
        p_date: String(body?.digest_date || ""),
        p_status: status,
        p_recipients: Number(body?.recipients || 0),
        p_detail: body?.detail ? String(body.detail).slice(0, 500) : null,
      });
      if (error) throw error;
      return json({ ok: true });
    }
    return json({ ok: false, error: "Unknown action" }, 400);
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
