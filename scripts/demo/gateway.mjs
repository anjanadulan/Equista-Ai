import { once } from "node:events"
import { createServer } from "node:https"
import { connect } from "node:net"
import { createServer as createProxy } from "node:http"
import { Readable } from "node:stream"

import { createCertificate } from "./certificate.mjs"
import { FONT_HOSTS, GATEWAY_HOSTS } from "./hosts.mjs"

async function webRequest(incoming) {
  const chunks = []
  for await (const chunk of incoming) chunks.push(chunk)
  return new Request("https://" + incoming.headers.host + incoming.url, {
    method: incoming.method,
    headers: Object.entries(incoming.headers).flatMap(([name, value]) =>
      [value].flat().map((entry) => [name, entry])
    ),
    body: chunks.length ? Buffer.concat(chunks) : undefined,
  })
}

/**
 * One HTTPS server on 127.0.0.1 that answers for every provider host.
 * `services` maps a host name to a `(Request) => Promise<Response>` stand-in.
 */
export async function startGateway(services) {
  const { key, cert } = createCertificate(GATEWAY_HOSTS)
  const server = createServer({ key, cert }, async (incoming, outgoing) => {
    try {
      const service = services[incoming.headers.host]
      const response = service
        ? await service(await webRequest(incoming))
        : new Response("No stand-in for this host.", { status: 501 })
      const headers = Object.fromEntries(response.headers)
      const cookies = response.headers.getSetCookie()
      if (cookies.length) headers["set-cookie"] = cookies
      outgoing.writeHead(response.status, headers)
      if (response.body) Readable.fromWeb(response.body).pipe(outgoing)
      else outgoing.end()
    } catch (error) {
      console.error("[demo gateway]", incoming.headers.host, error)
      if (!outgoing.headersSent) outgoing.writeHead(500)
      outgoing.end()
    }
  })
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  return {
    cert,
    port: server.address().port,
    async close() {
      server.closeAllConnections()
      server.close()
      await once(server, "close")
    },
  }
}

/**
 * Turbopack downloads next/font files in native code, where the Node guard cannot see
 * them. HTTPS_PROXY points that code here, and only the two public font hosts pass.
 * Must run in a process without the network guard.
 */
export async function startFontProxy(open = (host) => connect({ host, port: 443 })) {
  const sockets = new Set()
  const track = (socket) => {
    sockets.add(socket)
    socket.once("close", () => sockets.delete(socket))
    socket.on("error", () => socket.destroy())
  }
  const server = createProxy((_request, response) => response.writeHead(403).end())
  server.on("connect", (request, client, head) => {
    track(client)
    const [host, port] = request.url.split(":")
    if (!FONT_HOSTS.includes(host) || port !== "443") {
      console.warn("[demo guard] refused " + request.url)
      client.end("HTTP/1.1 403 Forbidden\r\n\r\n")
      return
    }
    const upstream = open(host)
    track(upstream)
    upstream.once("connect", () => {
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n")
      if (head.length) upstream.write(head)
      upstream.pipe(client).pipe(upstream)
    })
    upstream.once("close", () => client.destroy())
  })
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  return {
    port: server.address().port,
    async close() {
      for (const socket of sockets) socket.destroy()
      server.close()
      await once(server, "close")
    },
  }
}
