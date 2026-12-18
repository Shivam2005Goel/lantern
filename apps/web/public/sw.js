// Spec 03: lets the app open offline. Same-origin GETs only, so API and Cognito responses are never cached.
// The build ID comes in the script URL (/sw.js?v=...), so each deploy gets a fresh cache and old ones are deleted.
const CACHE = `lantern-${new URL(self.location.href).searchParams.get("v") || "dev"}`;

// The app's pages, stored at install: users often reach them by in-app navigation, which never fetches the page itself.
const PAGES = ["/", "/sign-in", "/caretaker", "/volunteer", "/coordinator"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // Store each page and the build files it loads, or an offline page would have no script to run.
      const html = await Promise.all(
        PAGES.map(async (page) => {
          const res = await fetch(page);
          if (!res.ok) throw new Error(`precache ${page}: ${res.status}`);
          await cache.put(page, res.clone());
          return res.text();
        }),
      );
      const files = new Set(html.flatMap((h) => [...h.matchAll(/\/_next\/static\/[^"'\s)\\]+/g)].map((m) => m[0])));
      await Promise.allSettled([...files].map((f) => cache.add(f)));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(new URL(req.url).pathname.startsWith("/_next/static/") ? cacheFirst(req) : networkFirst(req));
});

// Hashed build files never change, so a cached copy is always right.
async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

// Pages and everything else: fresh when online, the last copy when offline.
async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    // A page opened offline matches its stored copy whatever the query string.
    return (await cache.match(req, { ignoreSearch: req.mode === "navigate" })) ?? Response.error();
  }
}
