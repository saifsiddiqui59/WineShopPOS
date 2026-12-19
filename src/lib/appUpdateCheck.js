// Open tabs (and the installed Edge app) keep running the JavaScript they loaded, so a
// release only reaches them after a reload. Check index.html for a new entry script and
// reload on the next page change, so nothing typed on the current screen is lost.
export function entryScriptFrom(html) {
  const match = String(html || "").match(/<script[^>]+src="([^"]*\/assets\/index-[^"]+\.js)"/);
  return match ? match[1].split("/").pop() : "";
}

export function startAppUpdateCheck({ intervalMs = 5 * 60 * 1000 } = {}) {
  const current = entryScriptFrom(document.documentElement.outerHTML);
  if (!current) return; // dev server: no hashed entry script
  let updateReady = false;

  async function check() {
    if (updateReady || document.visibilityState === "hidden" || !navigator.onLine) return;
    try {
      const res = await fetch(`./index.html?v=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) return;
      const latest = entryScriptFrom(await res.text());
      if (latest && latest !== current) updateReady = true;
    } catch {
      // offline or blocked: try again later
    }
  }

  window.addEventListener("hashchange", () => {
    if (updateReady) window.location.reload();
  });
  document.addEventListener("visibilitychange", check);
  window.addEventListener("focus", check);
  window.setInterval(check, intervalMs);
  check();
}
