import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import vm from "node:vm"

const source = await readFile(new URL("../public/sw.js", import.meta.url), "utf8")
const ORIGIN = "https://equista.example"

test("sw.js declares network-only prefixes for signed-in pages, API and /t", () => {
  assert.match(source, /NETWORK_ONLY_PREFIXES = \["\/workspace", "\/api", "\/account", "\/t"\]/)
  // Only the cache-first branch writes to a cache, and it is not reached for private paths.
  assert.equal((source.match(/cache\.put\(/g) ?? []).length, 1)
  assert.ok(source.indexOf("async function cacheFirst") < source.indexOf("cache.put("))
  assert.ok(source.indexOf("isNetworkOnly(url.pathname)") < source.indexOf("isStaticAsset(url.pathname)"))
  assert.match(source, /PRECACHE_URLS = \["\/offline", "\/icons\/icon-192\.png", "\/icons\/badge-96\.png"\]/)
})

test("sw.js only opens same-origin targets from notifications", () => {
  const click = source.slice(source.indexOf('addEventListener("notificationclick"'))
  assert.match(click, /sameOriginTarget\(/)
  assert.match(source, /target\.origin === self\.location\.origin/)
  assert.match(click, /clients\.openWindow\(target\)/)
  assert.match(click, /new URL\(client\.url\)\.origin === self\.location\.origin/)
})

function harness(offlineHtml = "offline page") {
  const listeners = {}
  const cacheStores = new Map()
  const opened = []
  const fetched = []
  let fetchImpl = async (request) => {
    fetched.push(request.url)
    return { ok: true, status: 200, type: "basic", headers: new Headers(), clone() { return this }, body: request.url }
  }
  const shown = []
  const opened_windows = []
  const keyOf = (request) => (typeof request === "string" ? new URL(request, ORIGIN).href : request.url)
  const caches = {
    open: async (name) => {
      opened.push(name)
      if (!cacheStores.has(name)) cacheStores.set(name, new Map())
      const store = cacheStores.get(name)
      return {
        match: async (request) => store.get(keyOf(request)),
        put: async (request, response) => store.set(keyOf(request), response),
        add: async (url) => {
          const body = url === "/offline" ? offlineHtml : url
          store.set(keyOf(url), { ok: true, status: 200, type: "basic", headers: new Headers(), body, text: async () => body })
        },
      }
    },
    keys: async () => [...cacheStores.keys()],
    delete: async (name) => cacheStores.delete(name),
  }
  const context = {
    self: {
      location: { origin: ORIGIN },
      addEventListener: (type, fn) => (listeners[type] = fn),
      registration: { showNotification: async (title, options) => shown.push({ title, options }) },
      clients: {
        claim: async () => {},
        matchAll: async () => [],
        openWindow: async (url) => opened_windows.push(url),
      },
      skipWaiting: async () => {},
    },
    caches,
    fetch: (request) => fetchImpl(request),
    Headers,
    Response: globalThis.Response,
    URL,
    console,
  }
  vm.createContext(context)
  vm.runInContext(source, context)
  return {
    listeners,
    cacheStores,
    opened,
    fetched,
    shown,
    opened_windows,
    setFetch(fn) {
      fetchImpl = fn
    },
    async install() {
      let pending
      listeners.install({ waitUntil: (promise) => { pending = promise } })
      await pending
    },
    async dispatchFetch(url, mode = "no-cors", method = "GET") {
      let pending
      const event = {
        request: { url: ORIGIN + url, method, mode },
        respondWith(promise) {
          pending = promise
        },
      }
      listeners.fetch(event)
      return pending ? await pending : undefined
    },
  }
}

test("private paths are fetched over the network and never touch a cache", async () => {
  const sw = harness()
  for (const path of ["/workspace/dashboard", "/api/account/export", "/account", "/t/abc", "/workspace"]) {
    const openedBefore = sw.opened.length
    const response = await sw.dispatchFetch(path, "navigate")
    assert.equal(response.body, ORIGIN + path)
    assert.equal(sw.opened.length, openedBefore, path + " touched a cache")
  }
  for (const store of sw.cacheStores.values()) {
    for (const key of store.keys()) {
      assert.ok(!/\/(workspace|api|account|t)(\/|$)/.test(new URL(key).pathname), key)
    }
  }
})

test("a failed private navigation falls back to the offline page without caching the private URL", async () => {
  const sw = harness()
  await sw.install()
  sw.setFetch(async () => {
    throw new Error("offline")
  })
  const response = await sw.dispatchFetch("/workspace/reports/1", "navigate")
  assert.equal(response.body, "offline page")
  for (const store of sw.cacheStores.values()) {
    assert.ok(![...store.keys()].some((key) => key.includes("/workspace")))
  }
})

test("the offline page's styles and reload script are precached before their first request", async () => {
  const css = "/_next/static/chunks/offline.css"
  const script = "/_next/static/chunks/offline.js"
  const sw = harness(`<link href="${css}" rel="stylesheet"><script src="${script}"></script><a href="/workspace">Workspace</a><script src="/_next/static/../../account"></script>`)
  await sw.install()
  sw.setFetch(async () => { throw new Error("offline") })
  assert.equal((await sw.dispatchFetch(css)).body, ORIGIN + css)
  assert.equal((await sw.dispatchFetch(script)).body, ORIGIN + script)
  for (const store of sw.cacheStores.values()) {
    assert.equal(store.has(ORIGIN + "/workspace"), false)
    assert.equal(store.has(ORIGIN + "/account"), false)
  }
})

test("static build assets are cache-first and served from cache on the next request", async () => {
  const sw = harness()
  await sw.dispatchFetch("/_next/static/chunks/app.js")
  await sw.dispatchFetch("/_next/static/chunks/app.js")
  assert.equal(sw.fetched.filter((url) => url.endsWith("app.js")).length, 1)
})

test("push shows only the generic title and an inbox target", async () => {
  const sw = harness()
  let pending
  sw.listeners.push({
    data: { json: () => ({ title: "Claim approved", url: "/workspace/inbox" }) },
    waitUntil(promise) {
      pending = promise
    },
  })
  await pending
  assert.equal(sw.shown[0].title, "Claim approved")
  assert.equal(sw.shown[0].options.data.url, ORIGIN + "/workspace/inbox")
  assert.ok(!("body" in sw.shown[0].options))
})

test("notification clicks never open a cross-origin URL", async () => {
  const sw = harness()
  for (const [data, expected] of [
    [{ url: "https://evil.example/steal" }, ORIGIN + "/workspace/inbox"],
    [{ url: "//evil.example/x" }, ORIGIN + "/workspace/inbox"],
    [{ url: "/workspace/reports/7" }, ORIGIN + "/workspace/reports/7"],
    [undefined, ORIGIN + "/workspace/inbox"],
  ]) {
    let pending
    sw.listeners.notificationclick({
      notification: { data, close() {} },
      waitUntil(promise) {
        pending = promise
      },
    })
    await pending
    assert.equal(sw.opened_windows.at(-1), expected)
  }
})
