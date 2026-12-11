// EquistaAI service worker. It caches static build assets and the offline page only.
// Authenticated pages and API responses are never stored.
const VERSION = "v1";
const STATIC_CACHE = "equista-static-" + VERSION;
const PRECACHE_URLS = ["/offline", "/icons/icon-192.png", "/icons/badge-96.png"];
const INBOX_PATH = "/workspace/inbox";
// Network-only: signed-in pages and data. These are never read from or written to a cache.
const NETWORK_ONLY_PREFIXES = ["/workspace", "/api", "/account", "/t"];
// Cache-first: hashed build output and icons, which are the same for every signed-in user.
const STATIC_PREFIXES = ["/_next/static/", "/icons/"];

function isUnder(pathname, prefix) {
  return pathname === prefix || pathname.startsWith(prefix.endsWith("/") ? prefix : prefix + "/");
}

function isNetworkOnly(pathname) {
  return NETWORK_ONLY_PREFIXES.some((prefix) => isUnder(pathname, prefix));
}

function isStaticAsset(pathname) {
  return STATIC_PREFIXES.some((prefix) => isUnder(pathname, prefix));
}

function inboxUrl() {
  return new URL(INBOX_PATH, self.location.origin).href;
}

// Notification targets must stay on this origin. Anything else opens the inbox instead.
function sameOriginTarget(value) {
  try {
    const target = new URL(typeof value === "string" ? value : INBOX_PATH, self.location.origin);
    return target.origin === self.location.origin ? target.href : inboxUrl();
  } catch {
    return inboxUrl();
  }
}

async function offlinePage() {
  const cache = await caches.open(STATIC_CACHE);
  return (await cache.match("/offline")) || Response.error();
}

async function networkOnly(request) {
  try {
    return await fetch(request);
  } catch {
    if (request.mode === "navigate") return offlinePage();
    return Response.error();
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok && response.type === "basic" && !response.headers.has("set-cookie")) {
    await cache.put(request, response.clone());
  }
  return response;
}

async function precacheOffline() {
  const cache = await caches.open(STATIC_CACHE);
  await Promise.all(PRECACHE_URLS.map((url) => cache.add(url).catch(() => undefined)));
  const page = await cache.match("/offline");
  if (!page) return;

  // Preload this route's styles and hydration scripts before the first offline navigation.
  const html = await page.text();
  const assets = new Set();
  for (const [, path] of html.matchAll(/\b(?:src|href)="(\/_next\/static\/[^"]+)"/g)) {
    const url = new URL(path, self.location.origin);
    if (url.origin === self.location.origin && isUnder(url.pathname, "/_next/static/")) {
      assets.add(url.href);
    }
  }
  await Promise.all([...assets].map((url) => cache.add(url).catch(() => undefined)));
}

self.addEventListener("install", (event) => {
  event.waitUntil(precacheOffline().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("equista-") && key !== STATIC_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (isNetworkOnly(url.pathname)) {
    event.respondWith(networkOnly(request));
    return;
  }
  if (isStaticAsset(url.pathname)) {
    event.respondWith(cacheFirst(request));
    return;
  }
  if (request.mode === "navigate") {
    // Public navigations go to the network and fall back to the offline page. Their HTML is not stored.
    event.respondWith(
      fetch(request).catch(() => offlinePage())
    );
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  // The payload carries only the generic title and an inbox path. No body text is shown.
  const title =
    typeof data.title === "string" && data.title.trim()
      ? data.title.trim().slice(0, 80)
      : "EquistaAI";
  event.waitUntil(
    self.registration.showNotification(title, {
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      data: { url: sameOriginTarget(data.url) },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = sameOriginTarget(event.notification.data && event.notification.data.url);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (new URL(client.url).origin === self.location.origin && "focus" in client) {
          await client.focus();
          if ("navigate" in client) await client.navigate(target);
          return;
        }
      }
      await self.clients.openWindow(target);
    })()
  );
});
