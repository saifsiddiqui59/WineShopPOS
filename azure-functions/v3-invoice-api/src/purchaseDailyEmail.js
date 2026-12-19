import { app } from "@azure/functions";
import nodemailer from "nodemailer";
import { sendPurchaseDailyEmails } from "./purchaseDailyEmailCore.js";

// Daily purchase summary to each shop owner, sent from the app's own Gmail account at 9:00 AM IST.
// The list of shops due today (and their ADMIN emails) comes from the owner-daily-email edge function.
// Supplier orders are never sent from here; the email only tells the owner what to review.
const GMAIL_EMAIL = String(process.env.GMAIL_EMAIL || "").trim().toLowerCase();
const GMAIL_APP_PASSWORD = String(process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "");
const SUPABASE_URL = String(process.env.SUPABASE_URL || "").replace(/\/$/, "");
const AUTOMATION_SECRET = process.env.WSP_INVOICE_AUTOMATION_SECRET || "";
const ENABLED = String(process.env.PURCHASE_DAILY_EMAIL_ENABLED || "true").toLowerCase() !== "false";

async function digestApi(action, body = {}) {
  const response = await fetch(`${SUPABASE_URL}/functions/v1/owner-daily-email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-wsp-automation-secret": AUTOMATION_SECRET },
    body: JSON.stringify({ action, ...body }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload?.ok === false) throw new Error(payload?.error || `Digest request failed (${response.status})`);
  return payload;
}

async function runOnce(context) {
  const transport = nodemailer.createTransport({
    host: "smtp.gmail.com", port: 465, secure: true,
    auth: { user: GMAIL_EMAIL, pass: GMAIL_APP_PASSWORD },
    connectionTimeout: 30000, greetingTimeout: 30000, socketTimeout: 30000,
  });
  try { return await sendPurchaseDailyEmails(context, { digestApi, transport, from: GMAIL_EMAIL }); }
  finally { transport.close?.(); }
}

if (typeof app?.timer === "function") {
  app.timer("purchase-daily-email", {
    schedule: "0 30 3 * * *", // 03:30 UTC = 9:00 AM IST
    runOnStartup: false,
    handler: async (_timer, context) => {
      if (!ENABLED) { context.log("Purchase daily email disabled"); return; }
      if (!GMAIL_EMAIL || !GMAIL_APP_PASSWORD || !SUPABASE_URL || !AUTOMATION_SECRET) {
        context.error("Purchase daily email: missing configuration"); return;
      }
      try { context.log("Purchase daily email run", await runOnce(context)); }
      catch (e) { context.error("Purchase daily email run failed", { message: String(e?.message || "").slice(0, 180) }); }
    },
  });
}
