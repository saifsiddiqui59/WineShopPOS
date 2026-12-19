// WineShopPOS Telegram bot.
//
// One function, three entry points (verify_jwt = false; each checks its own input):
//   1. Telegram webhook updates   - must carry X-Telegram-Bot-Api-Secret-Token (derived from the bot token).
//   2. {"action":"drain"}          - sends PENDING rows from notification_outbox (only what the DB already queued).
//   3. {"action":"setup"}          - points the bot's webhook at this function and records runtime info
//                                    (idempotent; takes no input, so a caller cannot redirect anything).
//
// The bot token is read from env TELEGRAM_BOT_TOKEN, else from Supabase Vault through a service-role RPC.
// It is never returned to callers or logged.
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
// Buttons link back to the app origin the owner connected from (stored per chat by the app), or WSP_APP_URL.
const DEFAULT_APP_URL = Deno.env.get("WSP_APP_URL") || "";
const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

const FUNCTION_URL = `${SUPABASE_URL.replace(/\/$/, "")}/functions/v1/telegram-bot`;

let cachedToken: string | null = null;
async function botToken(): Promise<string> {
  if (cachedToken) return cachedToken;
  const env = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (env) return (cachedToken = env.trim());
  const { data, error } = await admin.rpc("telegram_bot_token_v1");
  if (error || !data) throw new Error("Telegram bot token is not configured");
  return (cachedToken = String(data).trim());
}

async function webhookSecret(token: string): Promise<string> {
  const bytes = new TextEncoder().encode(`wsp-telegram-webhook:${token}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

type TgResult = { ok: boolean; status: number; description?: string; result?: unknown; retryAfter?: number };
async function tg(method: string, body: Record<string, unknown>): Promise<TgResult> {
  const token = await botToken();
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let json: Record<string, unknown> = {};
  try { json = await res.json(); } catch { /* non-JSON */ }
  const params = (json.parameters || {}) as Record<string, unknown>;
  return {
    ok: res.ok && json.ok === true,
    status: res.status,
    description: typeof json.description === "string" ? json.description : res.statusText,
    result: json.result,
    retryAfter: typeof params.retry_after === "number" ? params.retry_after : undefined,
  };
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

function plannerButton(appUrl: string | null | undefined) {
  const base = (appUrl || DEFAULT_APP_URL || "").replace(/\/$/, "");
  if (!/^https:\/\//.test(base)) return undefined;
  return { inline_keyboard: [[{ text: "Open Purchase Planner", url: `${base}/purchasing/planner` }]] };
}
function shiftButton(appUrl: string | null | undefined) {
  const base = (appUrl || DEFAULT_APP_URL || "").replace(/\/$/, "");
  if (!/^https:\/\//.test(base)) return undefined;
  return { inline_keyboard: [[{ text: "Open Cashier Shift", url: `${base}/operations/shifts` }]] };
}

// ------------------------------------------------------------------ drain
async function drain() {
  let sent = 0, failed = 0, retry = 0;
  for (let round = 0; round < 5; round++) {
    const { data, error } = await admin.rpc("telegram_claim_v1", { p_limit: 20 });
    if (error) throw new Error(`claim failed: ${error.message}`);
    const rows = (data || []) as Array<{ id: string; recipient: string; kind: string; body: string; app_url: string | null }>;
    if (!rows.length) break;
    for (const row of rows) {
      const markup = row.kind === "PURCHASE_SUMMARY" ? plannerButton(row.app_url)
        : row.kind === "SHIFT_CLOSE_REQUESTED" ? shiftButton(row.app_url) : undefined;
      let r: TgResult;
      try {
        r = await tg("sendMessage", {
          chat_id: row.recipient,
          text: row.body,
          disable_web_page_preview: true,
          ...(markup ? { reply_markup: markup } : {}),
        });
      } catch (e) {
        r = { ok: false, status: 0, description: String((e as Error).message || e) };
      }
      // 400 "chat not found" / 403 "bot was blocked" will never succeed: disable that chat.
      const permanent = !r.ok && (r.status === 403 || (r.status === 400 && /chat not found|user is deactivated/i.test(r.description || "")));
      await admin.rpc("telegram_mark_v1", {
        p_id: row.id, p_ok: r.ok, p_error: r.ok ? null : `${r.status} ${r.description || ""}`.trim(), p_permanent: permanent,
      });
      if (r.ok) sent++; else if (permanent) failed++; else retry++;
      if (r.retryAfter) return { sent, failed, retry, throttled: r.retryAfter };
    }
  }
  return { sent, failed, retry };
}

// ------------------------------------------------------------------ setup
async function setup() {
  const token = await botToken();
  const me = await tg("getMe", {});
  if (!me.ok) throw new Error(`getMe failed: ${me.status} ${me.description}`);
  const username = (me.result as Record<string, unknown>)?.username as string;
  const hook = await tg("setWebhook", {
    url: FUNCTION_URL,
    secret_token: await webhookSecret(token),
    allowed_updates: ["message"],
    max_connections: 10,
  });
  if (!hook.ok) throw new Error(`setWebhook failed: ${hook.status} ${hook.description}`);
  await tg("setMyCommands", {
    commands: [
      { command: "plan", description: "Purchase summary: what to order" },
      { command: "today", description: "Today's sales so far" },
      { command: "help", description: "How this bot works" },
      { command: "stop", description: "Stop alerts in this chat" },
    ],
  });
  await tg("setMyDescription", {
    description: "WineShopPOS shop alerts: shift close summaries, the daily purchase plan, purchase orders and messages from the shop. Connect from WineShopPOS → Owner → Telegram Alerts.",
  });
  const { error } = await admin.rpc("telegram_set_runtime_v1", { p_function_url: FUNCTION_URL, p_bot_username: username });
  if (error) throw new Error(`runtime save failed: ${error.message}`);
  return { ok: true, bot_username: username, webhook: FUNCTION_URL };
}

// ------------------------------------------------------------------ updates
const HELP = [
  "WineShopPOS owner alerts",
  "",
  "To connect: the shop owner opens WineShopPOS → Owner → Telegram Alerts and sends you an invite link (or adds this bot to a group from there).",
  "",
  "/plan – purchase summary (what to order)",
  "/today – today's sales so far",
  "/stop – stop alerts in this chat",
].join("\n");

async function reply(chatId: number, text: string, markup?: unknown) {
  await tg("sendMessage", { chat_id: chatId, text, disable_web_page_preview: true, ...(markup ? { reply_markup: markup } : {}) });
}

async function handleUpdate(update: Record<string, unknown>) {
  const msg = update.message as Record<string, unknown> | undefined;
  if (!msg) return;
  const chat = msg.chat as Record<string, unknown>;
  const chatId = Number(chat?.id);
  if (!Number.isFinite(chatId)) return;
  // A group upgraded to a supergroup gets a new id: move its alerts over.
  if (typeof msg.migrate_to_chat_id === "number") {
    await admin.rpc("telegram_migrate_chat_v1", { p_old: chatId, p_new: msg.migrate_to_chat_id });
    return;
  }
  const text = typeof msg.text === "string" ? msg.text.trim() : "";
  const [rawCmd, ...args] = text.split(/\s+/);
  const cmd = (rawCmd || "").toLowerCase().replace(/@.*$/, "");

  if (cmd === "/start" && args[0]) {
    const from = (msg.from || {}) as Record<string, unknown>;
    const isGroup = chat.type === "group" || chat.type === "supergroup";
    const name = (isGroup ? (chat.title as string) : [from.first_name, from.last_name].filter(Boolean).join(" ")) || (from.username as string) || "Telegram";
    const code = args[0].replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
    const { data, error } = await admin.rpc("telegram_link_chat_v2", {
      p_code: code, p_chat_id: chatId, p_display_name: name, p_chat_type: String(chat.type || "private"),
    });
    if (error) return reply(chatId, "Sorry, something went wrong while connecting. Please try again from WineShopPOS.");
    const r = (data || {}) as Record<string, unknown>;
    if (r.ok) {
      const shop = r.shop_name || "the shop";
      if (r.supplier) {
        return reply(chatId, `Connected to ${shop}.\n\nPurchase orders from ${shop} will arrive here.\n\n/stop – stop messages`);
      }
      const where = isGroup ? "this group" : "here";
      return reply(chatId, `Connected to ${shop}.\n\nShift close summaries, the 9 AM purchase summary and messages from the shop will arrive ${where} automatically.\n\n/plan – purchase summary now\n/today – today's sales so far\n/stop – stop alerts`);
    }
    const why = r.reason === "EXPIRED" ? "This invite link has expired." : r.reason === "USED" ? "This invite link was already used by another chat." : "This invite link is not valid.";
    return reply(chatId, `${why} Ask the shop owner for a new link (WineShopPOS → Owner → Telegram Alerts).`);
  }

  if (cmd === "/plan" || cmd === "/today") {
    const { data: link } = await admin.rpc("telegram_chat_shop_v2", { p_chat_id: chatId });
    const row = Array.isArray(link) ? link[0] : link;
    const shop = row?.shop_id;
    if (!shop) return reply(chatId, `This chat is not connected to a shop yet.\n\n${HELP}`);
    if (row?.is_supplier) return reply(chatId, "This chat gets purchase orders from the shop. Summaries are only for the shop team.");
    const fn = cmd === "/plan" ? "telegram_purchase_text_v1" : "shop_today_owner_summary_v1";
    const { data: body, error } = await admin.rpc(fn, { p_shop: shop });
    if (error || !body) return reply(chatId, "Sorry, the summary could not be prepared right now. Please try again in a minute.");
    return reply(chatId, String(body), cmd === "/plan" ? plannerButton(row?.app_url) : undefined);
  }

  if (cmd === "/stop") {
    const { data: n } = await admin.rpc("telegram_unlink_chat_v1", { p_chat_id: chatId });
    return reply(chatId, Number(n) > 0 ? "Alerts stopped for this chat. You can connect again any time from WineShopPOS → Owner → Telegram Alerts." : "This chat was not connected.");
  }

  if (cmd === "/start" || cmd === "/help" || (chat?.type === "private" && text)) {
    return reply(chatId, HELP);
  }
}

// ------------------------------------------------------------------ entry
Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: true, service: "telegram-bot" });
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { return json({ ok: false, error: "bad json" }, 400); }

  try {
    const header = req.headers.get("x-telegram-bot-api-secret-token");
    if (header !== null) {
      const expected = await webhookSecret(await botToken());
      if (header !== expected) return json({ ok: false }, 401);
      await handleUpdate(body);
      return json({ ok: true });
    }
    if (body.action === "drain") return json({ ok: true, ...(await drain()) });
    if (body.action === "setup") return json(await setup());
    return json({ ok: false, error: "unknown request" }, 400);
  } catch (e) {
    console.error("telegram-bot error:", (e as Error).message);
    // Always 200 to Telegram so it does not retry the same update forever.
    return json({ ok: false, error: (e as Error).message }, req.headers.has("x-telegram-bot-api-secret-token") ? 200 : 500);
  }
});
