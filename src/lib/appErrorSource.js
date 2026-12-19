// Helpers for the global "Application error" dialog.

// WineShopPOS code always runs from script files on its own site (/assets/*.js in PROD,
// /src/*.jsx in dev). The page itself has no inline scripts, so an error whose source is the
// page address (for example "https://site/" or "https://site/index.html") was injected by a
// browser extension or by the browser's own autofill/password features. Those are not
// WineShopPOS failures and must not interrupt the owner.
function isOwnScriptUrl(url, origin) {
  const value = String(url || "");
  if (!origin || !value.startsWith(origin)) return false;
  const path = value.slice(origin.length).split(/[?#]/)[0].replace(/:\d+(:\d+)?$/, "");
  return /\.(m?js|jsx|tsx?)$/i.test(path);
}

export function isOwnScriptError(filename, message, origin = globalThis.location?.origin || "", stack = "") {
  if (/^Script error\.?$/i.test(String(message || ""))) return false;
  if (isOwnScriptUrl(filename, origin)) return true;
  // No usable file name: trust the stack only when one of its frames is our own script file.
  const frames = String(stack || "").match(/(?:https?|file):\/\/[^\s)]+/g) || [];
  return frames.some((frame) => isOwnScriptUrl(frame, origin));
}

// Where the error happened, so a screenshot of the dialog is enough to find it.
export function errorWhere(filename, line, column, hash = globalThis.location?.hash || globalThis.location?.pathname || "") {
  const file = String(filename || "").split("/").pop() || "unknown";
  return `Page: ${hash || "/"} · Source: ${file}${line ? `:${line}:${column || 0}` : ""}`;
}
