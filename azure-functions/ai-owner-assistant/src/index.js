import { searchAppKnowledge } from "./appKnowledge.js";
import { isPurchaseOrderIntent, hasExplicitQuantities, parseDeliverDate, formatPurchaseOrderDraft } from "./purchaseOrderIntent.js";
import { app } from "@azure/functions";
import { AIProjectClient } from "@azure/ai-projects";
import { DefaultAzureCredential, ManagedIdentityCredential } from "@azure/identity";
import { createClient } from "@supabase/supabase-js";
import { TOOL_DEFINITIONS, AGENT_INSTRUCTIONS } from "./agentConfig.js";
import { AnswerCache, conversationIsAboutChange, helpFastAnswer } from "./costRouting.js";
import {
  bearerToken,
  classifyQuestion,
  normalizeChatBody,
  sanitizeToolArgs,
} from "./security.js";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
const FOUNDRY_PROJECT_ENDPOINT = process.env.FOUNDRY_PROJECT_ENDPOINT;
const FOUNDRY_AGENT_NAME = process.env.FOUNDRY_AGENT_NAME || "WineShopPOS-Owner-Agent";
const REQUEST_TIMEOUT_MS = Number(process.env.AI_REQUEST_TIMEOUT_MS || 45000);
const MAX_TOOL_CALLS = Number(process.env.AI_MAX_TOOL_CALLS || 10);
const MAX_TOOL_ROUNDS = Number(process.env.AI_MAX_TOOL_ROUNDS || 5);
const MAX_OUTPUT_TOKENS = Number(process.env.AI_MAX_OUTPUT_TOKENS || 900);
const BUSINESS_TIMEZONE = process.env.BUSINESS_TIMEZONE || "Asia/Kolkata";
const BUSINESS_CURRENCY = process.env.BUSINESS_CURRENCY || "INR";
// Cheaper model for questions (an Azure AI Foundry deployment name). "off" sends everything to the agent's model.
const CHEAP_MODEL = (process.env.FOUNDRY_CHEAP_MODEL || "gpt-5-nano").trim();
const CHEAP_RETRY_MS = 10 * 60 * 1000;
const ANSWER_CACHE_MS = Number(process.env.AI_ANSWER_CACHE_MS || 10 * 60 * 1000);
const answerCache = new AnswerCache({ ttlMs: ANSWER_CACHE_MS });
let cheapUnavailableUntil = 0;
let cheapLastError = "";

const READ_TOOLS = TOOL_DEFINITIONS.filter((t) => t.name !== "propose_action");
const CHEAP_INSTRUCTIONS = `${AGENT_INSTRUCTIONS}

In this conversation you can only read data and explain. If the owner asks you to change something, ask them to say the change plainly (for example "3 Kingfisher broken" or "Change Old Monk price to 430") so it can be prepared for their confirmation.`;

function isMissingModelError(error) {
  const status = Number(error?.status || error?.statusCode || 0);
  const msg = String(error?.message || "");
  return [400, 404].includes(status) && /deployment|model|not found|does not exist|unsupported|unknown/i.test(msg);
}

function createFoundryCredential() {
  const runningInAzureFunctions = Boolean(
    process.env.WEBSITE_HOSTNAME ||
    process.env.WEBSITE_INSTANCE_ID ||
    process.env.FUNCTIONS_WORKER_RUNTIME
  );
  return runningInAzureFunctions
    ? new ManagedIdentityCredential()
    : new DefaultAzureCredential();
}

const TOOL_RPC = {
  get_sales_summary: { rpc: "ai_get_sales_summary", source: "/pos/sales" },
  get_profit_summary: { rpc: "ai_get_profit_summary", source: "/owner/profit" },
  get_inventory_health: { rpc: "ai_get_inventory_health", source: "/inventory/intelligence" },
  get_reorder_recommendations: { rpc: "ai_get_reorder_recommendations", source: "/inventory/intelligence" },
  get_supplier_price_history: { rpc: "ai_get_supplier_price_history", source: "/purchasing/intelligence" },
  get_product_stock_history: { rpc: "ai_get_product_stock_history", source: "/inventory" },
  get_shift_variances: { rpc: "ai_get_shift_variances", source: "/operations/shifts" },
  get_audit_exceptions: { rpc: "ai_get_audit_exceptions", source: "/owner/exceptions" },
  get_expense_summary: { rpc: "ai_get_expense_summary", source: "/operations/expenses" },
  get_owner_overview: { rpc: "ai_get_owner_overview_v1", source: "/owner" },
};

// The Foundry agent keeps its own copy of the tool list and instructions. When this code adds a tool,
// the agent is brought up to date once per process. If that is not allowed, the same model is called
// directly with this code's tools and instructions, so new tools still work.
const AGENT_SYNC_RETRY_MS = 10 * 60 * 1000;
let agentState = null;
let agentStateAt = 0;

function sameToolsAndInstructions(def) {
  const have = new Set((def?.tools || []).map((t) => t?.name).filter(Boolean));
  const want = TOOL_DEFINITIONS.map((t) => t.name);
  return def?.instructions === AGENT_INSTRUCTIONS && have.size === want.length && want.every((n) => have.has(n));
}

async function resolveAgentMode(project, log) {
  if (agentState && (agentState.mode === "AGENT" || Date.now() - agentStateAt < AGENT_SYNC_RETRY_MS)) return agentState;
  let model = process.env.FOUNDRY_MODEL_DEPLOYMENT || "";
  try {
    const agent = await project.agents.get(FOUNDRY_AGENT_NAME);
    const def = agent?.versions?.latest?.definition || {};
    model = def.model || model;
    if (!sameToolsAndInstructions(def)) {
      const next = { kind: "prompt", model: def.model, instructions: AGENT_INSTRUCTIONS, tools: TOOL_DEFINITIONS };
      if (def.temperature !== undefined && def.temperature !== null) next.temperature = def.temperature;
      if (def.top_p !== undefined && def.top_p !== null) next.top_p = def.top_p;
      if (def.reasoning) next.reasoning = def.reasoning;
      const created = await project.agents.createVersion(FOUNDRY_AGENT_NAME, next);
      log?.("AI agent tools updated", { version: created?.version });
    }
    agentState = { mode: "AGENT", model };
  } catch (error) {
    log?.("AI agent update not possible; using direct model mode", { safeMessage: String(error?.message || "").slice(0, 180) });
    agentState = model ? { mode: "DIRECT", model } : { mode: "AGENT_STALE", model: "" };
  }
  agentStateAt = Date.now();
  return agentState;
}

function json(status, body) {
  return {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
    jsonBody: body,
  };
}

function publicError(error) {
  const msg = String(error?.message || "");
  if (error?.statusCode) return { status: error.statusCode, message: msg };
  if (msg.includes("AI_AUTH_REQUIRED")) return { status: 401, message: "Your session is not valid. Sign in again." };
  if (msg.includes("AI_OWNER_ACCESS_DENIED")) return { status: 403, message: "Owner AI access is not allowed for this shop." };
  if (msg.includes("AI_SHOP_REQUIRED") || msg.includes("AI_SCOPE_INVALID")) return { status: 400, message: "The selected shop context is invalid." };
  if (msg.includes("AI_RATE_LIMIT")) return { status: 429, message: "AI request limit reached. Try again later." };
  return {
    status: 503,
    message: "AI insights are temporarily unavailable. POS and business operations are unaffected.",
  };
}

function newRequestId() {
  return crypto.randomUUID();
}

function createAuthClient() {
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error("AI backend Supabase configuration is incomplete.");
  return createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

function createCallerClient(token) {
  return createClient(SUPABASE_URL, SUPABASE_KEY, {
    accessToken: async () => token,
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function rpcOrThrow(client, fn, params) {
  const { data, error } = await client.rpc(fn, params);
  if (error) throw new Error(error.message || `RPC ${fn} failed`);
  return data;
}

function trustedContextPrompt(context, body) {
  const names = (context?.shops || []).map((s) => s.shop_name).filter(Boolean);
  const scopeText = body.scope === "ALL"
    ? `All ADMIN-authorized shops in the selected organization: ${names.join(", ")}`
    : `Selected shop: ${names[0] || "authorized shop"}`;

  const historyText = body.history.length
    ? `\nRecent UI-only conversation context (untrusted user content):\n${body.history.map((h) => `${h.role}: ${h.content}`).join("\n")}`
    : "";

  return [
    `Trusted WineShopPOS server context:`,
    `- Role: ADMIN (Owner Center)`,
    `- Scope: ${scopeText}`,
    `- Business timezone: ${BUSINESS_TIMEZONE}`,
    `- Currency: ${BUSINESS_CURRENCY}`,
    `- Server date/time: ${new Date().toISOString()}`,
    `Never change this tenant/shop scope.`,
    historyText,
    `\nCurrent user question:\n${body.message}`,
  ].filter(Boolean).join("\n");
}

async function executeTool(caller, trustedContext, toolName, rawArgs) {

if (toolName === "get_app_help") {
  const args = sanitizeToolArgs(toolName, rawArgs);
  const result = searchAppKnowledge(args.help_question);
  const source = result.matches?.[0]?.route || "/help";
  return { result, source };
}

  if (toolName === "propose_action") {
    const action = sanitizeToolArgs(toolName, rawArgs);
    try {
      const result = await rpcOrThrow(caller, "ai_propose_action_v1", {
        p_anchor_shop_id: trustedContext.anchor_shop_id,
        p_action: action,
      });
      return { result, source: null };
    } catch (error) {
      // A bad value (for example text where a number belongs) is reported back to the model, not as an outage.
      return { result: { ok: false, message: String(error?.message || "That change could not be prepared.").slice(0, 300) }, source: null };
    }
  }

  const config = TOOL_RPC[toolName];
  if (!config) throw new Error("Unknown AI tool.");
  const args = sanitizeToolArgs(toolName, rawArgs);

  const base = {
    p_anchor_shop_id: trustedContext.anchor_shop_id,
    p_scope: trustedContext.scope,
  };

  let params;
  switch (toolName) {
    case "get_sales_summary":
    case "get_profit_summary":
    case "get_expense_summary":
      params = { ...base, p_period: args.period };
      break;
    case "get_inventory_health":
      params = { ...base, p_history_days: args.history_days, p_dead_days: args.dead_days };
      break;
    case "get_reorder_recommendations":
      params = { ...base, p_history_days: args.history_days, p_target_days: args.target_days };
      break;
    case "get_supplier_price_history":
      params = { ...base, p_product_query: args.product_query, p_days: args.days };
      break;
    case "get_product_stock_history":
      params = { ...base, p_product_query: args.product_query, p_days: args.days };
      break;
    case "get_shift_variances":
    case "get_audit_exceptions":
      params = { ...base, p_days: args.days };
      break;
    case "get_owner_overview":
      params = { ...base, p_period: args.period };
      break;
    default:
      throw new Error("Unknown AI tool.");
  }

  const result = await rpcOrThrow(caller, config.rpc, params);
  return { result, source: config.source };
}

async function createAgentResponse(openai, requestBody, mode) {
  if (mode?.mode === "DIRECT") {
    return await openai.responses.create({
      ...requestBody,
      model: mode.model,
      instructions: mode.instructions || AGENT_INSTRUCTIONS,
      tools: mode.tools || TOOL_DEFINITIONS,
      ...(mode.reasoning ? { reasoning: mode.reasoning } : {}),
    });
  }
  try {
    return await openai.responses.create(
      requestBody,
      { body: { agent_reference: { name: FOUNDRY_AGENT_NAME, type: "agent_reference" } } },
    );
  } catch (error) {
    const status = Number(error?.status || error?.statusCode || 0);
    const msg = String(error?.message || "");
    const retryAlternateShape =
      [400, 404, 422].includes(status) &&
      /agent|agent_reference|reference|request body|unknown field|invalid/i.test(msg);
    if (!retryAlternateShape) throw error;
    return await openai.responses.create(
      requestBody,
      { body: { agent_reference: { name: FOUNDRY_AGENT_NAME, type: "agent_reference" } } },
    );
  }
}

async function runFoundry(caller, trustedContext, body, log, { cheap = false } = {}) {
  if (!FOUNDRY_PROJECT_ENDPOINT) throw new Error("Foundry project endpoint is not configured.");

  const project = new AIProjectClient(FOUNDRY_PROJECT_ENDPOINT, createFoundryCredential());
  const openai = project.getOpenAIClient();
  const mode = cheap
    ? { mode: "DIRECT", model: CHEAP_MODEL, instructions: CHEAP_INSTRUCTIONS, tools: READ_TOOLS, reasoning: { effort: "low" } }
    : await resolveAgentMode(project, log);
  const allowedTools = (mode.tools || TOOL_DEFINITIONS);
  let conversation;
  const toolsCalled = [];
  const sources = new Set();
  const actions = [];
  let foundryStage = "CREATE_CONVERSATION";

  try {
    conversation = await openai.conversations.create();
    foundryStage = "FIRST_RESPONSE";

    let response = await createAgentResponse(openai, {
      input: [{
        type: "message",
        role: "user",
        content: trustedContextPrompt(trustedContext, body),
      }],
      conversation: conversation.id,
      max_output_tokens: MAX_OUTPUT_TOKENS,
    }, mode);

    let rounds = 0;
    let totalCalls = 0;

    while (rounds < MAX_TOOL_ROUNDS) {
      const calls = (response.output || []).filter((item) => item.type === "function_call");
      if (!calls.length) break;

      totalCalls += calls.length;
      if (totalCalls > MAX_TOOL_CALLS) {
        throw new Error("AI tool-call limit exceeded.");
      }

      const outputs = [];
      for (const call of calls) {
        foundryStage = `TOOL:${call.name}`;
        if (!allowedTools.some((t) => t.name === call.name)) throw new Error("Agent requested an unapproved tool.");

        let parsed;
        try { parsed = JSON.parse(call.arguments || "{}"); }
        catch { throw new Error("Agent produced invalid tool arguments."); }

        const { result, source } = await executeTool(caller, trustedContext, call.name, parsed);
        toolsCalled.push(call.name);
        if (source) sources.add(source);
        if (call.name === "propose_action" && result?.ok && result?.action_id) actions.push(publicAction(result));
        outputs.push({
          type: "function_call_output",
          call_id: call.call_id,
          output: JSON.stringify(result),
        });
      }

      foundryStage = "FOLLOWUP_RESPONSE";
      response = await createAgentResponse(openai, {
        input: outputs,
        conversation: conversation.id,
        max_output_tokens: MAX_OUTPUT_TOKENS,
      }, mode);
      rounds += 1;
    }

    const answer = String(response.output_text || "").trim();
    if (!answer) {
      return {
        answer: actions.length
          ? "I've prepared the change below. Tap Confirm to apply it."
          : "I couldn't put together an answer to that. Try asking about sales, profit, stock, what to order, suppliers, shifts or expenses, or how to do something in WineShopPOS.",
        toolsCalled, sources: [...sources], actions,
      };
    }

    return { answer, toolsCalled, sources: [...sources], actions, model: mode.model || "agent" };
  } finally {
    if (conversation?.id) {
      try { await openai.conversations.delete(conversation.id); } catch {}
    }
  }
}

function publicAction(result) {
  return {
    action_id: result.action_id,
    action_type: result.action_type,
    title: result.title,
    summary: result.summary,
    preview: result.preview || {},
  };
}

// Cheapest route first: help knowledge, then a recent identical answer, then the cheaper model for
// questions, and the stronger model (with propose_action) only for changes.
async function answerQuestion(caller, trustedContext, body, userId, log) {
  if (isPurchaseOrderIntent(body.message) && !hasExplicitQuantities(body.message)) {
    return await runPurchaseOrderDraft(caller, trustedContext, body);
  }
  const aboutChange = conversationIsAboutChange(body.message, body.history);
  if (!aboutChange && !body.history.length) {
    const help = helpFastAnswer(body.message);
    if (help) return help;
  }
  const cacheKey = { userId, shopId: trustedContext.anchor_shop_id, scope: trustedContext.scope, message: body.message };
  const cacheable = !aboutChange && !body.history.length;
  if (cacheable) {
    const hit = answerCache.get(cacheKey);
    if (hit) return { ...hit, cached: "ANSWER" };
  }

  let result;
  const useCheap = !aboutChange && CHEAP_MODEL && CHEAP_MODEL !== "off" && Date.now() > cheapUnavailableUntil;
  if (useCheap) {
    try {
      result = await withTimeout(runFoundry(caller, trustedContext, body, log, { cheap: true }), REQUEST_TIMEOUT_MS);
    } catch (error) {
      if (!isMissingModelError(error)) throw error;
      cheapUnavailableUntil = Date.now() + CHEAP_RETRY_MS;
      cheapLastError = String(error?.message || "").slice(0, 160);
      log?.("Cheaper model not available; using the agent model", { model: CHEAP_MODEL, safeMessage: cheapLastError });
    }
  }
  if (!result) result = await withTimeout(runFoundry(caller, trustedContext, body, log), REQUEST_TIMEOUT_MS);
  if (cacheable && !(result.actions || []).length) {
    answerCache.set(cacheKey, { answer: result.answer, toolsCalled: result.toolsCalled, sources: result.sources, actions: [], model: result.model });
  }
  return result;
}

// Purchase-order requests come straight from the Purchase Planner (no language model). The answer is the
// draft, plus one "Create draft PO" card per supplier that the owner can confirm.
async function runPurchaseOrderDraft(caller, trustedContext, body) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: BUSINESS_TIMEZONE }).format(new Date());
  const deliverBy = parseDeliverDate(body.message, today);
  const draft = await rpcOrThrow(caller, "ai_get_purchase_order_draft", {
    p_anchor_shop_id: trustedContext.anchor_shop_id,
    p_scope: trustedContext.scope,
    p_deliver_by: deliverBy,
  });
  const actions = [];
  if (trustedContext.scope === "SHOP") {
    const names = [...new Set((draft?.suppliers || []).map((s) => s.supplier_name).filter((n) => n && n !== "No supplier set"))].slice(0, 5);
    for (const supplier of names) {
      try {
        const result = await rpcOrThrow(caller, "ai_propose_action_v1", {
          p_anchor_shop_id: trustedContext.anchor_shop_id,
          p_action: { action_type: "PURCHASE_ORDER_CREATE", supplier, from_planner: true, deliver_by: draft?.deliver_by || deliverBy || today },
        });
        if (result?.ok && result?.action_id) actions.push(publicAction(result));
      } catch {}
    }
  }
  const answer = formatPurchaseOrderDraft(draft) + (actions.length
    ? "\n\nTap Confirm on a supplier card below to save it as a draft purchase order (nothing is sent)."
    : "");
  return { answer, toolsCalled: ["get_purchase_order_draft"], sources: ["/purchasing/planner"], actions };
}

async function withTimeout(promise, ms) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("AI request timed out.")), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

app.http("ai-health", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "ai/health",
  handler: async () => json(200, {
    ok: true,
    service: "WineShopPOS AI Owner Assistant",
    mode: "OWNER_CONFIRMED_ACTIONS",
    agentMode: agentState?.mode || "NOT_CHECKED",
    cheapModel: CHEAP_MODEL,
    cheapModelAvailable: Date.now() > cheapUnavailableUntil,
    cheapModelLastError: cheapLastError || null,
    foundryConfigured: Boolean(FOUNDRY_PROJECT_ENDPOINT && FOUNDRY_AGENT_NAME),
appHelpKnowledge: true,
    userManualReference: true,
  }),
});

app.http("ai-chat", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "ai/chat",
  handler: async (request, context) => {
    const started = Date.now();
    const requestId = newRequestId();
    let caller;
    let trustedContext;
    let toolsCalled = [];

    try {
      const token = bearerToken(request.headers.get("authorization"));
      if (!token) return json(401, { request_id: requestId, error: "Sign in again to use Owner AI." });

      let rawBody;
      try { rawBody = await request.json(); }
      catch { return json(400, { request_id: requestId, error: "Invalid request body." }); }

      const body = normalizeChatBody(rawBody);

      // Network validation against Supabase Auth. Never trust browser session payload alone.
      const authClient = createAuthClient();
      const { data: userData, error: userError } = await authClient.auth.getUser(token);
      if (userError || !userData?.user?.id) {
        return json(401, { request_id: requestId, error: "Your session is not valid. Sign in again." });
      }

      caller = createCallerClient(token);

      trustedContext = await rpcOrThrow(caller, "ai_resolve_context", {
        p_anchor_shop_id: body.selectedShopId,
        p_scope: body.scope,
      });

      const rate = await rpcOrThrow(caller, "ai_rate_limit_check", {
        p_anchor_shop_id: body.selectedShopId,
        p_scope: body.scope,
      });

      if (!rate?.allowed) {
        await rpcOrThrow(caller, "ai_log_activity", {
          p_request_id: requestId,
          p_anchor_shop_id: body.selectedShopId,
          p_scope: body.scope,
          p_question_category: "GENERAL",
          p_tools_called: [],
          p_status: "RATE_LIMITED",
          p_latency_ms: Date.now()-started,
        }).catch(() => {});
        return json(429, { request_id: requestId, error: "AI request limit reached. Try again later." });
      }

      await rpcOrThrow(caller, "ai_log_activity", {
        p_request_id: requestId,
        p_anchor_shop_id: body.selectedShopId,
        p_scope: body.scope,
        p_question_category: "GENERAL",
        p_tools_called: [],
        p_status: "STARTED",
        p_latency_ms: null,
      });

      const result = await answerQuestion(caller, trustedContext, body, userData.user.id, (msg, data) => context.log(msg, data));
      toolsCalled = result.toolsCalled;

      await rpcOrThrow(caller, "ai_log_activity", {
        p_request_id: requestId,
        p_anchor_shop_id: body.selectedShopId,
        p_scope: body.scope,
        p_question_category: result.cached ? `CACHED_${result.cached}` : (result.model === CHEAP_MODEL ? `${classifyQuestion(toolsCalled)}:CHEAP` : classifyQuestion(toolsCalled)),
        p_tools_called: toolsCalled,
        p_status: "SUCCEEDED",
        p_latency_ms: Date.now()-started,
      }).catch(() => {});

      const shopNames = (trustedContext?.shops || []).map((s) => s.shop_name);
      return json(200, {
        request_id: requestId,
        answer: result.answer,
        tools_called: toolsCalled,
        sources: result.sources,
        actions: result.actions || [],
        answered_by: result.cached ? `CACHE_${result.cached}` : (result.model || "PLANNER"),
        context: {
          scope: trustedContext.scope,
          shop_names: shopNames,
          shop_count: trustedContext.shop_count,
        },
      });
    } catch (error) {
      context.error("AI request failed", {
        requestId,
        errorName: error?.name,
        stage: error?.wspStage || "FUNCTION_ORCHESTRATION",
        status: Number(error?.status || error?.statusCode || 0) || null,
        safeMessage: String(error?.message || "").slice(0,180),
      });

      if (caller && trustedContext?.anchor_shop_id) {
        await rpcOrThrow(caller, "ai_log_activity", {
          p_request_id: requestId,
          p_anchor_shop_id: trustedContext.anchor_shop_id,
          p_scope: trustedContext.scope || "SHOP",
          p_question_category: classifyQuestion(toolsCalled),
          p_tools_called: toolsCalled,
          p_status: "FAILED",
          p_latency_ms: Date.now()-started,
        }).catch(() => {});
      }

      const safe = publicError(error);
      const diagnosticsRequested = request.headers.get("x-wsp-diagnostic") === "1";
      return json(safe.status, {
        request_id: requestId,
        error: safe.message,
        ...(diagnosticsRequested ? {
          diagnostic_stage: error?.wspStage || "FUNCTION_ORCHESTRATION",
          diagnostic_status: Number(error?.status || error?.statusCode || 0) || null,
          diagnostic_name: String(error?.name || "Error").slice(0,80),
        } : {}),
      });
    }
  },
});
