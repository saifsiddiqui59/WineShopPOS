// Helpers for the global "Application error" dialog.
export function isOwnScriptError(filename, message, origin = globalThis.location?.origin || "") {
  const file = String(filename || "");
  if (!file) return !/^Script error\.?$/i.test(String(message || ""));
  return file.startsWith(origin);
}

// Where the error happened, so a screenshot of the dialog is enough to find it.
export function errorWhere(filename, line, column, hash = globalThis.location?.hash || globalThis.location?.pathname || "") {
  const file = String(filename || "").split("/").pop() || "unknown";
  return `Page: ${hash || "/"} · Source: ${file}${line ? `:${line}:${column || 0}` : ""}`;
}

