// Screenshots of the running demo (start it first with `npm run demo`):
//   node scripts/demo/shot.mjs --as owner --out shots [--width 1440] [--dark] [--locale si] /workspace/dashboard ...
import { mkdir } from "node:fs/promises"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { parseArgs } from "node:util"

import { openBrowser } from "./browser.mjs"

export { openBrowser } from "./browser.mjs"
export { DEMO_PASSWORD, demoAccounts, demoId } from "./accounts.mjs"

const TABS = 3

/** Git Bash turns "/workspace/x" into "C:/Program Files/Git/workspace/x". Undo that. */
export function appPath(argument) {
  const path = argument.replaceAll("\\", "/").replace(/^[a-z]:\/.*?\/(?=(?:workspace|account|auth|offline|t)(?:[/?]|$))/i, "/")
  if (/^[a-z]:/i.test(path)) return "/"
  return path.startsWith("/") ? path : "/" + path
}

/** Takes one full-page PNG per path. Returns `{ path, landed, file, problems }` for each. */
export async function takeScreenshots({ as, out, paths, width = 1440, dark = false, locale }) {
  await mkdir(out, { recursive: true })
  const browser = await openBrowser()
  try {
    const session = await browser.session({ as, width, dark, locale })
    const queue = [...paths]
    const results = []
    const lane = async () => {
      const page = await session.page()
      for (let path = queue.shift(); path; path = queue.shift()) {
        const name = [
          as ?? "guest",
          path.replace(/^\//, "").replace(/[^\w-]+/g, "-").replace(/-+$/, "") || "home",
          width !== 1440 && width, dark && "dark", locale,
        ].filter(Boolean).join("-")
        const file = resolve(join(out, name + ".png"))
        try {
          const landed = await page.goto(path)
          await page.screenshot(file)
          results.push({ path, landed, file, problems: [...new Set(page.problems)] })
        } catch (error) {
          results.push({ path, landed: null, file: null, problems: [error.message, ...page.problems] })
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(TABS, paths.length) }, lane))
    return results
  } finally {
    await browser.close()
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      as: { type: "string" },
      out: { type: "string" },
      width: { type: "string", default: "1440" },
      dark: { type: "boolean", default: false },
      locale: { type: "string" },
    },
  })
  if (!values.out || !positionals.length)
    throw new Error(
      "Usage: node scripts/demo/shot.mjs --as owner --out <dir> [--width 1440] [--dark] [--locale si] /workspace/dashboard ..."
    )
  const results = await takeScreenshots({
    ...values, width: Number(values.width), paths: positionals.map(appPath),
  })
  for (const { path, landed, file, problems } of results) {
    console.log(`${file ? "saved " + file : "FAILED"}  ${path}${landed && landed !== path ? " -> " + landed : ""}`)
    for (const problem of problems) console.log("  " + problem.split("\n").slice(0, 4).join("\n    "))
  }
  if (results.some(({ file }) => !file)) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
