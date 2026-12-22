export const PROD_STATIC_HOST = "wineshoppos.z29.web.core.windows.net";
export const V4_QA_STATIC_HOST = "wspv4d66ca1d443.z29.web.core.windows.net";

// Shared environment identity; a demo login is an account entry mode, not a separate deployment.
export function classifyEnvironment(hostname, hash = "", search = "", configured = "") {
  const host = String(hostname || "").toLowerCase();
  const queryIndex = hash.indexOf("?");
  const mode = new URLSearchParams(queryIndex >= 0 ? hash.slice(queryIndex + 1) : "").get("mode")
    || new URLSearchParams(search).get("mode");
  const deployment = String(configured || "").trim().toUpperCase();
  const production = host === PROD_STATIC_HOST || host.startsWith("app.") || host.startsWith("prod.")
    || deployment === "PROD" || deployment === "PRODUCTION";
  const qa = !production && (host === V4_QA_STATIC_HOST || host.startsWith("qa.") || host.startsWith("dev.")
    || (host.startsWith("wspv") && host.includes("qa")) || host.startsWith("wspv4")
    || deployment === "DEV" || deployment === "QA" || deployment === "QA / DEV"
    || deployment.startsWith("QA / DEV ·"));
  return {
    production,
    qa,
    demoEntry: mode === "demo",
    label: production ? "PRODUCTION" : qa ? "QA / DEV · NOT PROD" : "UNKNOWN ENVIRONMENT",
  };
}

export function getEnvironment() {
  return classifyEnvironment(window.location.hostname, window.location.hash, window.location.search, import.meta.env?.VITE_ENV_BADGE);
}
