const VERSION = "km-pwa-v3";
const STATIC_CACHE = `km-static-${VERSION}`;
const SCHEME_CACHE = `km-schemes-${VERSION}`;

self.addEventListener("install", event => {
  event.waitUntil(
    (async () => {
      const shell = await fetch("/");
      const html = await shell.clone().text();
      const assets = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map(match => match[1]);
      const cache = await caches.open(STATIC_CACHE);
      await cache.put("/", shell);
      await cache.addAll(["/manifest.webmanifest", "/icon.svg", "/farmer-login-background.png", ...assets]);
    })()
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(key => key.startsWith("km-") && key !== STATIC_CACHE && key !== SCHEME_CACHE)
        .map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (url.pathname === "/api/schemes") {
    event.respondWith((async () => {
      const cache = await caches.open(SCHEME_CACHE);
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        if (response.ok) return response;
        return (await cache.match(request, { ignoreVary: true })) || response;
      } catch (error) {
        return (await cache.match(request, { ignoreVary: true })) || new Response(
          JSON.stringify({ error: "Schemes are unavailable offline until they have loaded once." }),
          { status: 503, headers: { "Content-Type": "application/json" } }
        );
      }
    })());
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(STATIC_CACHE);
          await cache.put(new Request(`${self.location.origin}/`), response.clone());
        }
        return response;
      } catch (error) {
        const cache = await caches.open(STATIC_CACHE);
        return (await cache.match(new Request(`${self.location.origin}/`), { ignoreVary: true })) ||
          (await cache.match(new Request(`${self.location.origin}/index.html`), { ignoreVary: true })) ||
          new Response("Kisan Mitra is not available offline yet.", { status: 503 });
      }
    })());
    return;
  }

  if (url.pathname.startsWith("/assets/") || url.pathname === "/manifest.webmanifest" ||
      url.pathname === "/icon.svg" || url.pathname === "/farmer-login-background.png") {
    event.respondWith((async () => {
      const cache = await caches.open(STATIC_CACHE);
      const cached = await cache.match(request, { ignoreVary: true });
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    })());
  }
});
