const CACHE_PREFIX = "wineshoppos-shell-";
const CACHE = `${CACHE_PREFIX}v22-static-assets-only`;
const SHELL = ["./", "./index.html"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  // Never intercept or cache API responses, authenticated requests or other origins.
  if (url.origin !== self.location.origin || event.request.headers.has("Authorization")) return;
  const staticAsset = /^\/assets\/[a-zA-Z0-9_./-]+\.(?:js|css|png|webp|svg|woff2?|ttf)$/i.test(url.pathname);
  const shell = url.pathname === "/" || url.pathname === "/index.html";
  if (!staticAsset && !shell) return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok && response.type === "basic" && !/no-store|private/i.test(response.headers.get("Cache-Control") || "")) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy)).catch(() => {});
        }
        return response;
      })
      .catch(async () => {
        const cache = await caches.open(CACHE);
        const cached = await cache.match(event.request);
        if (cached) return cached;
        if (event.request.mode === "navigate") return cache.match("./index.html");
        throw new Error("OFFLINE_NOT_CACHED");
      }),
  );
});
