// npm run demo: the real app on http://localhost:3100 with a local database and local
// stand-ins for every provider. See docs/demo-environment.md.
import { spawn, spawnSync } from "node:child_process"
import { mkdir, writeFile } from "node:fs/promises"
import { connect } from "node:net"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"

import { appEnvironment, projectRoot } from "./environment.mjs"
import { startFontProxy, startGateway } from "./gateway.mjs"
import { DEMO_ORIGIN, DEMO_PORT } from "./hosts.mjs"
import { DEMO_PASSWORD, demoAccounts } from "./accounts.mjs"
import { createDemoServices } from "./services.mjs"

const output = join(projectRoot, ".demo")

function portInUse(port) {
  return new Promise((resolve) => {
    const socket = connect({ host: "localhost", port })
    socket.once("connect", () => socket.destroy(resolve(true)))
    socket.once("error", () => resolve(false))
  })
}

/** Signs in through the app and opens the dashboard: proves app, database and auth. */
async function checkApp() {
  const { email } = demoAccounts.owner
  const signIn = await fetch(DEMO_ORIGIN + "/api/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin: DEMO_ORIGIN },
    body: JSON.stringify({ email, password: DEMO_PASSWORD }),
  })
  if (!signIn.ok) throw new Error("Demo sign-in failed with status " + signIn.status)
  const cookie = signIn.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ")
  const page = await fetch(DEMO_ORIGIN + "/workspace/dashboard", {
    headers: { cookie },
    redirect: "manual",
  })
  if (page.status !== 200) throw new Error("The dashboard answered with status " + page.status)
}

async function main() {
  if (await portInUse(DEMO_PORT))
    throw new Error(`Port ${DEMO_PORT} is in use. Is the demo already running?`)

  console.log("Preparing the local database, accounts and photos...")
  const demo = await createDemoServices({
    onCode: (email, code) => console.log(`[demo email] ${email}: your code is ${code}`),
    onEmail: (to, subject) => console.log(`[demo email] ${to}: ${subject}`),
  })
  const [gateway, fontProxy] = await Promise.all([startGateway(demo.services), startFontProxy()])
  const certificatePath = join(output, "gateway-ca.pem")
  await mkdir(join(output, "photos"), { recursive: true })
  await Promise.all([
    writeFile(certificatePath, gateway.cert),
    ...Object.entries(demo.photos).map(([name, { image }]) =>
      writeFile(join(output, "photos", name + ".webp"), image)
    ),
  ])

  const next = spawn(
    process.execPath,
    [join(projectRoot, "node_modules/next/dist/bin/next"), "dev", "-p", String(DEMO_PORT), "-H", "localhost"],
    {
      cwd: projectRoot,
      stdio: ["ignore", "inherit", "inherit"],
      env: appEnvironment({
        secrets: demo.secrets,
        gatewayPort: gateway.port,
        fontProxyPort: fontProxy.port,
        certificatePath,
      }),
    }
  )

  let stopping = false
  async function stop(code) {
    if (stopping) return
    stopping = true
    // Next starts its server in a child process, so end the whole tree.
    if (next.exitCode === null && process.platform === "win32")
      spawnSync("taskkill", ["/pid", String(next.pid), "/t", "/f"], { stdio: "ignore" })
    else next.kill()
    await Promise.allSettled([gateway.close(), fontProxy.close(), demo.db.close()])
    process.exit(code)
  }
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"])
    process.on(signal, () => void stop(0))
  next.once("exit", (code) => {
    if (!stopping) console.error("Next.js stopped.")
    void stop(code ?? 1)
  })

  while (!(await portInUse(DEMO_PORT))) await sleep(250)
  try {
    await checkApp()
  } catch (error) {
    console.error(error.message)
    return stop(1)
  }

  const width = Math.max(...Object.values(demoAccounts).map(({ email }) => email.length))
  console.log(
    [
      "",
      "Equista demo is ready: " + DEMO_ORIGIN + "/workspace/sign-in",
      "",
      ...Object.values(demoAccounts).map(
        ({ email, name, role }) => `  ${email.padEnd(width)}  ${role.padEnd(13)}  ${name}`
      ),
      "",
      "  Password for all accounts: " + DEMO_PASSWORD,
      "  Photos to upload: " + join(output, "photos"),
      `  Database: in memory, migrations up to ${demo.migrations.at(-1)}`,
      "",
      demo.secrets.OPENAI_API_KEY
        ? "  Photo suggestions: on. A photo goes to OpenAI, on your key, when a finder agrees."
        : "  Photo suggestions: off. Set EQUISTA_DEMO_OPENAI_API_KEY to use OpenAI.",
      "",
      "All people, items and events are fictional. Email, photo storage and Jina AI are simulated.",
      "Nothing is sent to the live system. Restart to reset. Press Ctrl+C to stop.",
      "",
    ].join("\n")
  )
}

main().catch((error) => {
  console.error(error.message)
  process.exit(1)
})
