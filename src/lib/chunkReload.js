// Pure helpers for recovering from a failed page download (no React import, so tests run without packages).
const KEY = "wsp-chunk-reload-at";

export function isChunkLoadError(error) {
  const text = String(error?.message || error || "");
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Loading chunk .* failed/i.test(text);
}

export function shouldReloadAfterChunkError(now = Date.now(), storage = globalThis.sessionStorage) {
  try {
    const last = Number(storage?.getItem(KEY) || 0);
    if (now - last < 30000) return false; // reloaded in the last 30 s: give up and show the error instead
    storage?.setItem(KEY, String(now));
    return true;
  } catch {
    return false;
  }
}
