import { generateKeyPairSync, randomBytes } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

import { AUTH_HOST, BLOB_HOST, BLOB_STORE, DATABASE_HOST, DEMO_ORIGIN } from "./hosts.mjs"

export const projectRoot = fileURLToPath(new URL("../../", import.meta.url))
const guard = new URL("./network-guard.mjs", import.meta.url).href

// What a program needs to run on this computer. Nothing else is inherited, so a
// DATABASE_URL or token exported in the shell never reaches the demo.
const inherited = /^(path|pathext|systemroot|systemdrive|windir|comspec|temp|tmp|tmpdir|home|homedrive|homepath|userprofile|username|user|appdata|localappdata|programdata|programfiles.*|commonprogram.*|number_of_processors|processor_.*|os|lang|lc_.*|term|colorterm|force_color|no_color|shell)$/i

/** Variable names only: values in .env files are never read into the demo. */
export function envFileNames(directory = projectRoot) {
  const names = new Set()
  for (const file of [".env", ".env.local", ".env.development", ".env.development.local"]) {
    const path = directory + "/" + file
    if (!existsSync(path)) continue
    for (const [, name] of readFileSync(path, "utf8").matchAll(/^\s*(?:export\s+)?([\w.-]+)\s*[=:]/gm))
      names.add(name)
  }
  return [...names]
}

const secret = () => randomBytes(32).toString("base64url")

/** Throwaway values for every variable the app reads. Created again on each start. */
export function demoSecrets() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" })
  const { x, y } = publicKey.export({ format: "jwk" })
  const databaseUrl = `postgresql://demo:${randomBytes(16).toString("hex")}@${DATABASE_HOST}/equista`
  return {
    DATABASE_URL: databaseUrl,
    DATABASE_URL_UNPOOLED: databaseUrl,
    NEON_BRANCH: "local-demo",
    NEON_BRANCH_ID: "local-demo",
    NEON_FUNCTION_HOST_SUFFIX: "",
    NEON_AUTH_BASE_URL: `https://${AUTH_HOST}/equista/auth`,
    NEON_AUTH_JWKS_URL: `https://${AUTH_HOST}/equista/auth/.well-known/jwks.json`,
    NEON_AUTH_COOKIE_SECRET: secret(),
    JINA_API_KEY: "demo-" + secret(),
    // Real, and only from this variable. Empty turns the photo suggestions off.
    OPENAI_API_KEY: process.env.EQUISTA_DEMO_OPENAI_API_KEY?.trim() ?? "",
    BLOB_READ_WRITE_TOKEN: `vercel_blob_rw_${BLOB_STORE}_${randomBytes(16).toString("hex")}`,
    BLOB_STORE_ID: "",
    VERCEL_BLOB_API_URL: "",
    VERCEL_OIDC_TOKEN: "",
    MATCHING_BLOB_ORIGIN: "https://" + BLOB_HOST,
    REPORT_PHOTO_SIGNING_SECRET: secret(),
    CLAIM_EVIDENCE_KEYS: JSON.stringify({ 1: secret() }),
    HANDOVER_CODE_KEY: secret(),
    HANDOVER_PUBLIC_ORIGIN: DEMO_ORIGIN,
    TAG_CODE_SECRET: secret(),
    APP_ORIGIN: DEMO_ORIGIN,
    RESEND_API_KEY: "demo-" + secret(),
    NOTIFICATION_EMAIL_FROM: "EquistaAI demo <demo@equista.invalid>",
    NOTIFICATION_APP_ORIGIN: "https://demo.equista.invalid",
    VAPID_PUBLIC_KEY: Buffer.concat([
      Buffer.from([4]),
      Buffer.from(x, "base64url"),
      Buffer.from(y, "base64url"),
    ]).toString("base64url"),
    VAPID_PRIVATE_KEY: privateKey.export({ format: "jwk" }).d,
    VAPID_SUBJECT: "mailto:demo@equista.invalid",
    CRON_SECRET: secret(),
  }
}

/**
 * Environment of the Next.js process. Next never replaces a variable that already exists,
 * even an empty one, so every name in the .env files is set here. Names we do not know
 * are set to an empty string.
 */
export function appEnvironment({
  secrets,
  gatewayPort,
  fontProxyPort,
  certificatePath,
  directory = projectRoot,
}) {
  const fontProxy = fontProxyPort ? "http://127.0.0.1:" + fontProxyPort : ""
  return {
    ...Object.fromEntries(Object.entries(process.env).filter(([name]) => inherited.test(name))),
    ...Object.fromEntries(envFileNames(directory).map((name) => [name, ""])),
    ...secrets,
    NODE_ENV: "development",
    NODE_OPTIONS: "--import=" + guard,
    NODE_EXTRA_CA_CERTS: certificatePath,
    NEXT_TELEMETRY_DISABLED: "1",
    HTTP_PROXY: fontProxy,
    HTTPS_PROXY: fontProxy,
    NO_PROXY: "localhost,127.0.0.1",
    EQUISTA_DEMO_GATEWAY_PORT: String(gatewayPort),
    EQUISTA_DEMO_ALLOW_OPENAI: secrets.OPENAI_API_KEY ? "1" : "",
    EQUISTA_DEMO_OWNER_PID: String(process.pid),
  }
}
