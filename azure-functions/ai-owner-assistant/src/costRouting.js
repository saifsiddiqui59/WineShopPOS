// Cost routing for AI Manager.
// 1. "How do I..." questions with a clear match in the app's help knowledge are answered from it directly (no model).
// 2. Repeated questions reuse the previous answer for a few minutes (no model).
// 3. Questions go to the cheaper model; anything that asks for a change goes to the stronger model,
//    which is the only one given the propose_action tool.
import { searchAppKnowledge } from "./appKnowledge.js";

const CHANGE_WORDS = [
  // English
  "add", "added", "remove", "reduce", "increase", "decrease", "set", "change", "update", "edit", "modify", "correct",
  "hide", "unhide", "deactivate", "activate", "disable", "enable", "record", "expense",
  "send", "msg", "telegram", "whatsapp", "broken", "broke", "damage", "damaged", "missing", "mark",
  "delete", "create", "make", "draft", "notify", "remind",
  // Hinglish / Marathi-English
  "bhej", "bhejo", "badal", "badlo", "daal", "dalo", "jod", "jodo", "hatao", "kharcha", "toota", "tuta", "phuta",
];
const CHANGE_RE = new RegExp(`\\b(${CHANGE_WORDS.join("|")})\\b`, "i");
const HOW_TO_RE = /\b(how (do|to|can|should)|where (is|do|can|are)|what does|what is the (page|screen|button)|steps? to|kaise|kahan|kaha)\b/i;
const DATA_RE = /\b(today|yesterday|week|month|sales?|profit|loss|stock of|how many|how much|kitna|kitne|report|summary)\b/i;

export function isChangeRequest(message) {
  const m = String(message || "");
  if (HOW_TO_RE.test(m)) return false; // "how do I add a product" is a help question, not a change
  return CHANGE_RE.test(m);
}

// A reply in a conversation that was about a change ("the 750 ml one", "yes 24") stays on the stronger model.
export function conversationIsAboutChange(message, history = []) {
  if (isChangeRequest(message)) return true;
  const lastUser = [...history].reverse().find((h) => h.role === "user");
  const lastAssistant = [...history].reverse().find((h) => h.role === "assistant");
  const pendingCard = /\[Card "[^"]*": waiting for owner's Confirm\]/.test(lastAssistant?.content || "");
  const shortReply = String(message || "").trim().split(/\s+/).length <= 6;
  return Boolean(shortReply && (pendingCard || (lastUser && isChangeRequest(lastUser.content))));
}

export function isHowToQuestion(message) {
  const m = String(message || "");
  return HOW_TO_RE.test(m) && !DATA_RE.test(m);
}

// Answer a how-to question from the help knowledge when one topic clearly matches. Returns null otherwise.
export function helpFastAnswer(message) {
  if (!isHowToQuestion(message)) return null;
  let result;
  try { result = searchAppKnowledge(message); } catch { return null; }
  const [top, second] = result.matches || [];
  if (!top || top.relevance_score < 10) return null;
  if (second && top.relevance_score - second.relevance_score < 4) return null;
  const lines = [top.title, ""];
  if (top.summary) lines.push(top.summary, "");
  (top.steps || []).forEach((s, i) => lines.push(`${i + 1}. ${s}`));
  if (top.cautions?.length) { lines.push(""); top.cautions.forEach((c) => lines.push(`Note: ${c}`)); }
  if (top.roles?.length && top.roles.length < 3) lines.push("", `Who can do this: ${top.roles.join(", ")}.`);
  lines.push("", `Open: ${top.area}.`);
  return { answer: lines.join("\n").trim(), toolsCalled: ["get_app_help"], sources: [top.route], cached: "HELP" };
}

export function normalizeQuestion(message) {
  return String(message || "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
}

export class AnswerCache {
  constructor({ ttlMs = 10 * 60 * 1000, max = 500, now = () => Date.now() } = {}) {
    this.ttlMs = ttlMs; this.max = max; this.now = now; this.map = new Map();
  }
  key({ userId, shopId, scope, message }) {
    return `${userId}|${shopId}|${scope}|${normalizeQuestion(message)}`;
  }
  get(parts) {
    const k = this.key(parts);
    const hit = this.map.get(k);
    if (!hit) return null;
    if (this.now() - hit.at > this.ttlMs) { this.map.delete(k); return null; }
    return hit.value;
  }
  set(parts, value) {
    const k = this.key(parts);
    this.map.delete(k);
    this.map.set(k, { at: this.now(), value });
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value);
  }
}
