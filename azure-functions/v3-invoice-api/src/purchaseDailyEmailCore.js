// Pure send loop for the daily owner purchase email (no Azure or SMTP imports, so it can be unit tested).
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export async function sendPurchaseDailyEmails(context, deps = {}) {
  const api = deps.digestApi;
  const transport = deps.transport;
  const from = deps.from;
  const { digests = [] } = await api("due");
  let sent = 0, failed = 0;
  for (const d of digests) {
    const to = (Array.isArray(d.to) ? d.to : []).filter((x) => EMAIL_RE.test(String(x)));
    if (!to.length) {
      await api("mark", { shop_id: d.shop_id, digest_date: d.digest_date, status: "SKIPPED", recipients: 0, detail: "No owner email" });
      continue;
    }
    try {
      await transport.sendMail({ from: `WineShopPOS <${from}>`, to: to.join(", "), subject: String(d.subject || "Daily purchase summary"), text: String(d.text || "") });
      await api("mark", { shop_id: d.shop_id, digest_date: d.digest_date, status: "SENT", recipients: to.length });
      sent += 1;
    } catch (e) {
      failed += 1;
      await api("mark", { shop_id: d.shop_id, digest_date: d.digest_date, status: "FAILED", recipients: 0, detail: String(e?.message || e).slice(0, 300) }).catch(() => {});
      context?.error?.("Purchase daily email failed", { shop: d.shop_id, message: String(e?.message || "").slice(0, 180) });
    }
  }
  return { due: digests.length, sent, failed };
}

