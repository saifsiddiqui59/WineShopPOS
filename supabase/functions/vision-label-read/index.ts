// Vision Checkout · label reader. The billing screen sends one small product photo; a vision
// LLM reads what is printed on the label (brand, name words, ml, can/bottle) and returns it
// as JSON. It never sees prices, never picks the product and never sets a price: the app
// matches the words against the shop's own product list and the cashier confirms.
//
// Model is configurable (no lock-in), from edge-function secrets:
//   VISION_LLM_PROVIDER = "gemini" (Google AI Studio key in GEMINI_API_KEY, model VISION_LLM_MODEL,
//                          default gemini-3.1-flash-lite with thinking kept minimal; if Google
//                          refuses that model the call falls back to gemini-2.5-flash-lite; a photo
//                          it cannot read is retried once with VISION_LLM_STRONG_MODEL, default
//                          gemini-2.5-flash, or "off"). Gemini is used automatically when only
//                          GEMINI_API_KEY is set.
//                       | "openai" (any OpenAI-compatible endpoint: Qwen2.5-VL on Alibaba Model Studio,
//                          OpenRouter, DeepInfra, or a shop mini PC running Ollama/vLLM;
//                          VISION_LLM_BASE_URL, VISION_LLM_API_KEY, VISION_LLM_MODEL)
//   VISION_LLM_DAILY_LIMIT = per-shop daily cap (default 1500) so the bill can never run away.
// Without a provider it answers { configured: false } and the app uses its free local model only.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });

const MAX_IMAGE_BYTES = 400_000;
const PROMPT = `You are reading the label of ONE alcoholic drink product (bottle, can, pouch or tetra pack) photographed at an Indian liquor shop counter.
Report only what is printed and visible. Do not guess prices. If several products are visible, describe the largest, most central one.
Return JSON with:
- brand: main brand name as printed (e.g. "Kingfisher", "Royal Stag"), or "" if unreadable
- name: other product words on the label (variant, type, e.g. "Strong Premium Beer", "Ultra Max", "Deluxe Whisky"), or ""
- size_ml: the volume in ml as a number if printed (convert litres: 1 L = 1000), else 0
- pack: one of BOTTLE, CAN, PET, POUCH, TETRA, OTHER
- category: one of BEER, WHISKY, RUM, VODKA, GIN, BRANDY, WINE, FORTIFIED_WINE, LIQUEUR, OTHER
- text: up to 12 other short words or numbers you can read on the label
- readable: true if you could read the brand clearly`;

const SCHEMA = {
  type: "object",
  properties: {
    brand: { type: "string" },
    name: { type: "string" },
    size_ml: { type: "number" },
    pack: { type: "string", enum: ["BOTTLE", "CAN", "PET", "POUCH", "TETRA", "OTHER"] },
    category: { type: "string", enum: ["BEER", "WHISKY", "RUM", "VODKA", "GIN", "BRANDY", "WINE", "FORTIFIED_WINE", "LIQUEUR", "OTHER"] },
    text: { type: "array", items: { type: "string" } },
    readable: { type: "boolean" },
  },
  required: ["brand", "name", "size_ml", "pack", "category", "text", "readable"],
};

type Label = { brand: string; name: string; size_ml: number; pack: string; category: string; text: string[]; readable: boolean };

function clean(raw: unknown): Label {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const s = (v: unknown, n = 80) => String(v ?? "").replace(/\p{Cc}/gu, " ").trim().slice(0, n);
  const size = Math.round(Number(r.size_ml) || 0);
  return {
    brand: s(r.brand, 60),
    name: s(r.name, 120),
    size_ml: size > 0 && size <= 5000 ? size : 0,
    pack: ["BOTTLE", "CAN", "PET", "POUCH", "TETRA"].includes(String(r.pack)) ? String(r.pack) : "OTHER",
    category: s(r.category, 20).toUpperCase() || "OTHER",
    text: Array.isArray(r.text) ? r.text.slice(0, 12).map((t) => s(t, 30)).filter(Boolean) : [],
    readable: Boolean(r.readable),
  };
}

function parseJsonText(text: string) {
  const start = text.indexOf("{"), end = text.lastIndexOf("}");
  return JSON.parse(start >= 0 && end > start ? text.slice(start, end + 1) : text);
}

const GEMINI_DEFAULT = "gemini-3.1-flash-lite";
const GEMINI_FALLBACK = "gemini-2.5-flash-lite";
const GEMINI_STRONG = "gemini-2.5-flash";

// Reading a label needs no long reasoning; thinking tokens are billed as output, so keep it minimal.
function thinkingFor(model: string) {
  if (/^gemini-3/.test(model)) return { thinkingLevel: "minimal" };
  if (/^gemini-2\.5-flash/.test(model)) return { thinkingBudget: 0 };
  return undefined;
}

async function callGemini(model: string, base64: string, signal: AbortSignal, withThinking = true) {
  const thinkingConfig = withThinking ? thinkingFor(model) : undefined;
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json", "x-goog-api-key": Deno.env.get("GEMINI_API_KEY") || "" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ inline_data: { mime_type: "image/jpeg", data: base64 } }, { text: PROMPT }] }],
      generationConfig: { temperature: 0, maxOutputTokens: 600, responseMimeType: "application/json", responseSchema: SCHEMA, ...(thinkingConfig ? { thinkingConfig } : {}) },
    }),
  });
  if (!res.ok) {
    const err = new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 200)}`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text || "").join("") || "{}";
  return { label: clean(parseJsonText(text)), model, usage: data?.usageMetadata || null };
}

async function readWithGemini(base64: string, signal: AbortSignal, strong = false) {
  const model = strong ? (Deno.env.get("VISION_LLM_STRONG_MODEL") || GEMINI_STRONG) : (Deno.env.get("VISION_LLM_MODEL") || GEMINI_DEFAULT);
  try {
    return await callGemini(model, base64, signal);
  } catch (e) {
    const status = (e as { status?: number }).status || 0;
    // 400/404: the model name or the thinking setting is not accepted (renamed or retired model).
    if (status !== 400 && status !== 404) throw e;
    if (status === 400 && thinkingFor(model)) {
      try { return await callGemini(model, base64, signal, false); } catch (e2) { if (strong || model === GEMINI_FALLBACK) throw e2; }
    }
    if (strong || model === GEMINI_FALLBACK) throw e;
    return await callGemini(GEMINI_FALLBACK, base64, signal);
  }
}

async function readWithOpenAiCompatible(base64: string, signal: AbortSignal) {
  const base = (Deno.env.get("VISION_LLM_BASE_URL") || "").replace(/\/+$/, "");
  const key = Deno.env.get("VISION_LLM_API_KEY") || "";
  const model = Deno.env.get("VISION_LLM_MODEL") || "qwen2.5-vl-7b-instruct";
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify({
      model,
      temperature: 0,
      max_tokens: 300,
      response_format: { type: "json_object" },
      messages: [{
        role: "user",
        content: [
          { type: "image_url", image_url: { url: `data:image/jpeg;base64,${base64}` } },
          { type: "text", text: `${PROMPT}\nAnswer with the JSON object only, keys: brand, name, size_ml, pack, category, text, readable.` },
        ],
      }],
    }),
  });
  if (!res.ok) throw new Error(`Vision model ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  return { label: clean(parseJsonText(String(data?.choices?.[0]?.message?.content || "{}"))), model, usage: data?.usage || null };
}

function provider() {
  const p = (Deno.env.get("VISION_LLM_PROVIDER") || "").toLowerCase();
  if (p === "openai" && Deno.env.get("VISION_LLM_BASE_URL")) return "openai";
  if ((p === "gemini" || p === "") && Deno.env.get("GEMINI_API_KEY")) return "gemini";
  return "";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
  const which = provider();
  const authHeader = req.headers.get("Authorization") || "";
  const url = Deno.env.get("SUPABASE_URL")!, anon = Deno.env.get("SUPABASE_ANON_KEY")!, service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const caller = createClient(url, anon, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } });
  const { data: shopId, error: shopError } = await caller.rpc("assert_shop_access");
  if (shopError || !shopId) return json({ ok: false, error: "Sign in to a shop first" }, 401);

  const body = await req.json().catch(() => ({}));
  if (body?.action === "status") return json({ ok: true, configured: Boolean(which), provider: which || null });
  if (!which) return json({ ok: true, configured: false });

  const base64 = String(body?.image || "").replace(/^data:image\/jpeg;base64,/, "");
  if (!base64 || !/^[A-Za-z0-9+/=]+$/.test(base64) || base64.length * 0.75 > MAX_IMAGE_BYTES) return json({ ok: false, error: "Send one JPEG photo up to 400 KB" }, 400);

  const admin = createClient(url, service, { auth: { persistSession: false } });
  const limit = Number(Deno.env.get("VISION_LLM_DAILY_LIMIT") || 1500);
  const { data: quota, error: quotaError } = await admin.rpc("vision_llm_take_v1", { p_shop: shopId, p_limit: limit });
  if (quotaError) return json({ ok: false, error: "Usage check failed" }, 500);
  if (!quota?.allowed) return json({ ok: true, configured: true, limited: true, error: `Daily label-reading limit (${limit}) reached; local matching still works.` });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const started = Date.now();
    let result = which === "gemini" ? await readWithGemini(base64, controller.signal) : await readWithOpenAiCompatible(base64, controller.signal);
    let escalated = false;
    // Cheap model first; only a photo it could not read goes once to the stronger model.
    if (which === "gemini" && (!result.label.readable || !result.label.brand) && Deno.env.get("VISION_LLM_STRONG_MODEL") !== "off") {
      const { data: again } = await admin.rpc("vision_llm_take_v1", { p_shop: shopId, p_limit: limit });
      if (again?.allowed) {
        const strong = await readWithGemini(base64, controller.signal, true).catch(() => null);
        if (strong) { result = strong; escalated = true; }
      }
    }
    return json({ ok: true, configured: true, provider: which, model: result.model, escalated, label: result.label, ms: Date.now() - started, usage: result.usage });
  } catch (e) {
    return json({ ok: false, configured: true, error: e instanceof Error ? e.message.slice(0, 200) : "Label reading failed" }, 502);
  } finally {
    clearTimeout(timer);
  }
});
