// Preloaded into every Node process of the demo with NODE_OPTIONS=--import.
//
// All TCP in Node (fetch, undici, http, https, tls, WebSocket, pg) ends in
// Socket.prototype.connect, so this one place sends the provider hosts to the local
// gateway and refuses every other address that is not this computer. OpenAI is the one
// exception, and only when the user started the demo with a key for it.
import dgram from "node:dgram"
import dns from "node:dns"
import { syncBuiltinESMExports } from "node:module"
import net from "node:net"

import { GATEWAY_HOSTS, OPENAI_HOST } from "./hosts.mjs"

const gatewayPort = Number(process.env.EQUISTA_DEMO_GATEWAY_PORT)
const redirected = new Set(GATEWAY_HOSTS)
const reported = new Set()
const allowed = (host) =>
  process.env.EQUISTA_DEMO_ALLOW_OPENAI === "1" && host === OPENAI_HOST

export function isLoopback(host) {
  const name = String(host).toLowerCase().replace(/^\[|\]$/g, "")
  if (name === "localhost" || name === "::1") return true
  return net.isIPv4(name) && name.startsWith("127.")
}

function refusal(target) {
  if (!reported.has(target)) {
    reported.add(target)
    console.warn("[demo guard] refused " + target)
  }
  return Object.assign(
    new Error("The demo network guard refused a connection to " + target + "."),
    { code: "EQUISTA_DEMO_REFUSED" }
  )
}

/** Options object of any Socket.connect call shape: options, (port, host), or normalised. */
function connectOptions(args) {
  const [first, second] = Array.isArray(args[0]) ? args[0] : args
  if (first && typeof first === "object") return { ...first }
  if (typeof first === "string" && !/^\d+$/.test(first)) return { path: first }
  return { port: first, host: typeof second === "string" ? second : undefined }
}

const connect = net.Socket.prototype.connect
net.Socket.prototype.connect = function (...args) {
  const options = connectOptions(args)
  const callback = (Array.isArray(args[0]) ? args[0] : args).findLast(
    (value) => typeof value === "function"
  )

  if (options.path) {
    // Named pipes stay on this computer, except UNC paths that name another one.
    const path = String(options.path).replaceAll("/", "\\")
    if (!path.startsWith("\\\\") || /^\\\\[.?]\\pipe\\/i.test(path)) {
      return connect.apply(this, args)
    }
    process.nextTick(() => this.destroy(refusal(path)))
    return this
  }

  const host = String(options.host ?? "localhost").toLowerCase()
  if (redirected.has(host) && gatewayPort) {
    options.host = "127.0.0.1"
    options.port = gatewayPort
  } else if (!isLoopback(host) && !(allowed(host) && Number(options.port) === 443)) {
    process.nextTick(() => this.destroy(refusal(host + ":" + options.port)))
    return this
  }
  // A caller's own lookup could resolve an allowed name to somewhere else.
  delete options.lookup
  return connect.call(this, options, ...(callback ? [callback] : []))
}

function guardDns(target, promises) {
  for (const name of Object.keys(target)) {
    if (!/^(lookup|resolve|reverse)/.test(name)) continue
    const original = target[name]
    target[name] = function (host, ...rest) {
      if (host == null || isLoopback(host) || (name === "lookup" && (net.isIP(host) || allowed(host))))
        return original.call(this, host, ...rest)
      const error = refusal(host + " (DNS)")
      if (promises) return Promise.reject(error)
      const callback = rest.findLast((value) => typeof value === "function")
      if (!callback) throw error
      process.nextTick(callback, error)
    }
  }
}
guardDns(dns, false)
guardDns(dns.promises, true)
guardDns(dns.Resolver.prototype, false)
guardDns(dns.promises.Resolver.prototype, true)

for (const name of ["send", "connect"]) {
  const original = dgram.Socket.prototype[name]
  dgram.Socket.prototype[name] = function (...args) {
    const host = args.findLast((value) => typeof value === "string" && value !== args[0])
    if (host && !isLoopback(host)) throw refusal(host + " (UDP)")
    return original.apply(this, args)
  }
}
syncBuiltinESMExports()

// The dev server must not outlive the process that owns its database.
const owner = Number(process.env.EQUISTA_DEMO_OWNER_PID)
if (owner && owner !== process.pid) {
  setInterval(() => {
    try {
      process.kill(owner, 0)
    } catch {
      process.exit(0)
    }
  }, 2000).unref()
}
