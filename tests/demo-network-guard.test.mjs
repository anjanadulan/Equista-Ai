import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { createServer, connect } from "node:net"
import { once } from "node:events"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"

import { appEnvironment, demoSecrets, envFileNames } from "../scripts/demo/environment.mjs"
import { startFontProxy } from "../scripts/demo/gateway.mjs"
import { GATEWAY_HOSTS } from "../scripts/demo/hosts.mjs"

const run = promisify(execFile)
const root = fileURLToPath(new URL("../", import.meta.url))
const guard = new URL("../scripts/demo/network-guard.mjs", import.meta.url).href

async function guarded(source, env = {}) {
  const { stdout } = await run(
    process.execPath,
    ["--import=" + guard, "--input-type=module", "-e", source],
    { cwd: root, env: { ...process.env, NODE_OPTIONS: "", ...env }, timeout: 60_000 }
  )
  return JSON.parse(stdout.trim().split("\n").at(-1))
}

test("no library can open a connection or look up a name outside this computer", async () => {
  // Node creates one of these native objects for every real connection or DNS query,
  // so an empty list proves that nothing was handed to the operating system.
  const { attempts, native, control } = await guarded(`
    import { createHook } from "node:async_hooks"
    import dgram from "node:dgram"
    import { lookup } from "node:dns"
    import { resolve4 } from "node:dns/promises"
    import http from "node:http"
    import https from "node:https"
    import { createRequire } from "node:module"
    import net, { connect } from "node:net"
    import tls from "node:tls"
    import { neon, Pool } from "@neondatabase/serverless"

    const native = []
    createHook({
      init(_id, type) {
        if (/CONNECTWRAP|SENDWRAP|GETADDRINFO|GETNAMEINFO|QUERY|WRAP\\b.*DNS/i.test(type)) native.push(type)
      },
    }).enable()

    const require = createRequire(import.meta.resolve("@vercel/blob"))
    const undici = require("undici")
    const host = "ep-example-123.ap-southeast-1.aws.neon.tech"
    const url = "postgresql://user:secret@" + host + "/neondb"
    const emitted = (emitter) => new Promise((resolve, reject) => {
      emitter.once("error", reject)
      emitter.once("connect", resolve)
      emitter.once("response", resolve)
    })
    const code = (error) => {
      for (let cause = error; cause; cause = cause.sourceError ?? cause.cause ?? cause.error)
        if (cause.code === "EQUISTA_DEMO_REFUSED" || /demo network guard refused/.test(cause.message)) return "refused"
      return String(error?.message ?? error)
    }
    const attempts = {}
    for (const [name, attempt] of Object.entries({
      fetch: () => fetch("https://" + host + "/sql"),
      "fetch by address": () => fetch("http://203.0.113.7/"),
      undici: () => undici.fetch("https://" + host + "/sql"),
      https: () => emitted(https.get("https://" + host)),
      http: () => emitted(http.get("http://" + host)),
      net: () => emitted(net.connect(5432, host)),
      "named import": () => emitted(connect({ host, port: 5432 })),
      "own lookup": () => emitted(net.connect({ host, port: 5432, lookup: (_h, _o, done) => done(null, "203.0.113.7", 4) })),
      tls: () => emitted(tls.connect({ host, port: 5432 })),
      WebSocket: () => new Promise((resolve, reject) => {
        const socket = new WebSocket("wss://" + host + "/v2")
        socket.onopen = resolve
        socket.onerror = reject
      }),
      "neon query": () => neon(url)\`SELECT 1\`,
      "neon pool": () => new Pool({ connectionString: url, connectionTimeoutMillis: 2000 }).query("SELECT 1"),
      dns: () => new Promise((resolve, reject) => lookup(host, (error) => (error ? reject(error) : resolve()))),
      "dns resolver": () => resolve4(host),
      udp: async () => dgram.createSocket("udp4").send("x", 53, "203.0.113.7"),
    })) {
      attempts[name] = await Promise.race([
        attempt().then(() => "connected", code),
        new Promise((resolve) => setTimeout(resolve, 5000, "no answer")),
      ])
    }
    const seen = [...native]

    // The same measurement does notice a connection to this computer.
    const server = http.createServer((_request, response) => response.end("ok")).listen(0, "127.0.0.1")
    await new Promise((resolve) => server.once("listening", resolve))
    const reply = await (await fetch("http://127.0.0.1:" + server.address().port)).text()
    console.log(JSON.stringify({ attempts, native: seen, control: { reply, native: native.length } }))
    process.exit(0)
  `)
  for (const [name, result] of Object.entries(attempts))
    if (name !== "WebSocket" && name !== "neon pool") assert.equal(result, "refused", name)
  // These two hide the reason, but must not connect either.
  assert.notEqual(attempts.WebSocket, "connected")
  assert.notEqual(attempts["neon pool"], "connected")
  assert.deepEqual(native, [])
  assert.equal(control.reply, "ok")
  assert.ok(control.native > 0)
})

test("provider hosts are refused too when there is no local gateway", async () => {
  const results = await guarded(
    `const results = []
     for (const host of ${JSON.stringify(GATEWAY_HOSTS)})
       results.push(await fetch("https://" + host).then(() => "connected", (error) => error.cause.code))
     console.log(JSON.stringify(results))`,
    { EQUISTA_DEMO_GATEWAY_PORT: "" }
  )
  assert.deepEqual(new Set(results), new Set(["EQUISTA_DEMO_REFUSED"]))
})

test("OpenAI is reachable only with the user's own demo key, and only by HTTPS", async (t) => {
  // A second preload stands where the operating system would be asked, so nothing goes online.
  const source = `
    import net from "node:net"
    const code = (port, host) => new Promise((resolve) => {
      const socket = net.connect({ port, host })
      socket.once("error", (error) => resolve(error.code))
      socket.once("connect", () => { socket.destroy(); resolve("connected") })
    })
    console.log(JSON.stringify([
      await code(443, "api.openai.com"), await code(80, "api.openai.com"), await code(443, "openai.com"),
    ]))`
  const fakeDns = "data:text/javascript," + encodeURIComponent(`
    import dns from "node:dns"
    import { syncBuiltinESMExports } from "node:module"
    dns.lookup = (_host, _options, done) => done(Object.assign(new Error("asked"), { code: "ASKED" }))
    syncBuiltinESMExports()`)
  const ask = async (env) => {
    const { stdout } = await run(
      process.execPath,
      ["--import=" + fakeDns, "--import=" + guard, "--input-type=module", "-e", source],
      { cwd: root, env: { ...process.env, NODE_OPTIONS: "", EQUISTA_DEMO_ALLOW_OPENAI: "", ...env }, timeout: 60_000 }
    )
    return JSON.parse(stdout.trim().split("\n").at(-1))
  }
  const refused = "EQUISTA_DEMO_REFUSED"
  const environment = () => {
    const secrets = demoSecrets()
    const { OPENAI_API_KEY, EQUISTA_DEMO_ALLOW_OPENAI } = appEnvironment({ secrets, gatewayPort: 1, certificatePath: "" })
    return { OPENAI_API_KEY, EQUISTA_DEMO_ALLOW_OPENAI }
  }
  const before = process.env.EQUISTA_DEMO_OPENAI_API_KEY
  t.after(() => {
    if (before === undefined) delete process.env.EQUISTA_DEMO_OPENAI_API_KEY
    else process.env.EQUISTA_DEMO_OPENAI_API_KEY = before
  })
  delete process.env.EQUISTA_DEMO_OPENAI_API_KEY
  assert.deepEqual(environment(), { OPENAI_API_KEY: "", EQUISTA_DEMO_ALLOW_OPENAI: "" })
  assert.deepEqual(await ask(environment()), [refused, refused, refused])
  // A key for something else in the shell does not count.
  assert.deepEqual(await ask({ OPENAI_API_KEY: "other" }), [refused, refused, refused])
  process.env.EQUISTA_DEMO_OPENAI_API_KEY = "test-key"
  assert.deepEqual(environment(), { OPENAI_API_KEY: "test-key", EQUISTA_DEMO_ALLOW_OPENAI: "1" })
  assert.deepEqual(await ask(environment()), ["ASKED", refused, refused])
})

test("Next.js cannot read any value from the .env files or the shell", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "equista-demo-env-"))
  t.after(() => rm(directory, { recursive: true, force: true }))
  await writeFile(
    join(directory, ".env.local"),
    "DATABASE_URL=postgresql://live\nexport JINA_API_KEY='live'\n  SOMETHING_NEW = live\n"
  )
  await writeFile(join(directory, ".env"), "OTHER_NEW=live\n")
  assert.deepEqual(envFileNames(directory).sort(), ["DATABASE_URL", "JINA_API_KEY", "OTHER_NEW", "SOMETHING_NEW"])

  process.env.EQUISTA_SHELL_SECRET = "live"
  t.after(() => delete process.env.EQUISTA_SHELL_SECRET)
  const env = appEnvironment({
    secrets: demoSecrets(), gatewayPort: 1, fontProxyPort: 1, certificatePath: "", directory,
  })
  const { stdout } = await run(
    process.execPath,
    [
      "-e",
      `require("@next/env").loadEnvConfig(${JSON.stringify(directory)}, true, { info() {}, error() {} })
       console.log(JSON.stringify(process.env))`,
    ],
    { cwd: root, env: { ...env, NODE_EXTRA_CA_CERTS: "" } }
  )
  const seen = JSON.parse(stdout)
  assert.deepEqual(Object.entries(seen).filter(([, value]) => value.includes("live")), [])
  assert.equal(new URL(seen.DATABASE_URL).hostname, "demo-db.equista.invalid")
  assert.equal(seen.SOMETHING_NEW, "")
})

test("the demo sets every variable named in this checkout's .env files", () => {
  const env = appEnvironment({ secrets: demoSecrets(), gatewayPort: 1, certificatePath: "" })
  assert.deepEqual(envFileNames().filter((name) => !(name in env)), [])
})

test("the font proxy passes the two public font hosts and nothing else", async (t) => {
  const echo = createServer((socket) => socket.pipe(socket)).listen(0, "127.0.0.1")
  await once(echo, "listening")
  const opened = []
  const proxy = await startFontProxy((host) => {
    opened.push(host)
    return connect(echo.address().port, "127.0.0.1")
  })
  t.after(async () => {
    await proxy.close()
    echo.close()
  })
  const ask = async (target) => {
    const socket = connect(proxy.port, "127.0.0.1")
    socket.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n\r\n`)
    const [reply] = await once(socket, "data")
    socket.destroy()
    return String(reply).split(" ")[1]
  }
  assert.equal(await ask("fonts.googleapis.com:443"), "200")
  assert.equal(await ask("fonts.googleapis.com:80"), "403")
  assert.equal(await ask("api.ep-example.neon.tech:443"), "403")
  assert.deepEqual(opened, ["fonts.googleapis.com"])
})
