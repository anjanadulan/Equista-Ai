import assert from "node:assert/strict"
import test from "node:test"
import { createRequire, registerHooks } from "node:module"
import { readFileSync, existsSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
import { resolve, dirname } from "node:path"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import ts from "typescript"
// Exercise real React server rendering without a running Next app, auth or a database.
// Node has no TSX / CSS-module loader; only transform this checkout's source.
const root = fileURLToPath(new URL("../", import.meta.url))
const hooks = registerHooks({
  resolve(id, ctx, next) {
    if (
      id.startsWith("@/") ||
      (id.startsWith("./") &&
        ctx.parentURL?.startsWith("file:") &&
        !ctx.parentURL.includes("/node_modules/"))
    ) {
      const base = id.startsWith("@/")
        ? resolve(root, id.slice(2))
        : resolve(dirname(fileURLToPath(ctx.parentURL)), id)
      for (const ext of ["", ".tsx", ".ts"]) {
        const file = base + ext
        if (/\.(?:tsx?|css)$/.test(file) && existsSync(file))
          return {
            url: pathToFileURL(file).href,
            format: "commonjs",
            shortCircuit: true,
          }
      }
    }
    return next(id, ctx)
  },
  load(url, ctx, next) {
    if (url.endsWith("/@phosphor-icons/react/dist/index.cjs.js"))
      return {
        shortCircuit: true,
        format: "commonjs",
        source: readFileSync(new URL(url), "utf8"),
      }
    if (url.startsWith("file:") && !url.includes("/node_modules/")) {
      if (url.endsWith(".module.css"))
        return {
          shortCircuit: true,
          format: "commonjs",
          source: "module.exports={}",
        }
      if (/\.tsx?$/.test(url))
        return {
          shortCircuit: true,
          format: "commonjs",
          source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
            compilerOptions: {
              jsx: ts.JsxEmit.ReactJSX,
              module: ts.ModuleKind.CommonJS,
              target: ts.ScriptTarget.ES2022,
              esModuleInterop: true,
            },
          }).outputText,
        }
    }
    return next(url, ctx)
  },
})
const require = createRequire(pathToFileURL(resolve(root, "entry.cjs")))
const { RewardsScreen } = require("./components/workspace/rewards.tsx")
hooks.deregister()
const rewards = {
  enabled: true,
  points: 10,
  returns: 1,
  month: "2026-12",
  badges: [
    { name: "First Return", target: 1, earned: true },
    { name: "Campus Helper", target: 5, earned: false },
  ],
  history: [],
  optedIn: false,
  alias: null,
  boardVisible: false,
  board: [],
  campus: { returns: 4, target: 30 },
}
const render = (dto) =>
  renderToStaticMarkup(
    createElement(RewardsScreen, {
      rewards: dto,
      changeParticipation: async () => null,
    })
  )
const leaked =
  /CONFIDENTIAL|private-reporter-id|private-claim-id|person@example\.test/

test("paused pilot exposes no balances, rankings or join button, but still allows opting out", () => {
  const html = render({ ...rewards, enabled: false, alias: "CONFIDENTIAL" })
  assert.doesNotMatch(
    html,
    /Monthly return goal|Join with an alias|10 points|<table/
  )
  assert.doesNotMatch(html, leaked)
  assert.match(html, /Clear my participation/)
  assert.match(html, /name="participation" value="leave"/)
})

test("private impact and opt-in are distinct; a hidden group renders no entries or participation count", () => {
  const html = render({
    ...rewards,
    alias: "CONFIDENTIAL",
    board: [
      { alias: "CONFIDENTIAL", rank: 1, points: 10, badge: "First Return" },
    ],
  })
  assert.match(html, /10 points/)
  assert.match(html, /1 of 5 verified returns/)
  assert.match(html, /Your first return starts here/)
  assert.match(html, /December 2026/)
  assert.match(html, /at least five finders/)
  assert.match(html, /Join with an alias/)
  assert.match(html, /name="participation" value="join"/)
  assert.doesNotMatch(html, /<table|1 participant/)
  assert.doesNotMatch(html, leaked)
})

test("published rankings use shared ranks and aliases only; private history does not render item or claim fields", () => {
  const rows = Array.from({ length: 5 }, (_, i) => ({
    rank: 1,
    alias: "Campus Owl " + i,
    points: 10,
    badge: "First Return",
    id: "private-reporter-id",
    email: "person@example.test",
  }))
  const history = [
    {
      kind: "return",
      at: "2026-11-30T22:00:00Z",
      points: 10,
      status: "disputed",
      itemTitle: "CONFIDENTIAL",
    },
    {
      kind: "reversal",
      at: "2026-12-02T19:30:00Z",
      points: -10,
      status: "reversed",
      claimId: "private-claim-id",
    },
  ]
  const html = render({
    ...rewards,
    boardVisible: true,
    board: rows,
    alias: rows[0].alias,
    optedIn: true,
    history,
    campus: { returns: 32, target: 30 },
  })
  const board = html.match(/<table[\s\S]+?<\/table>/)?.[0]
  assert.ok(board)
  assert.equal((board.match(/<td>1<\/td>/g) || []).length, 5)
  assert.match(board, /Campus Owl 4/)
  assert.doesNotMatch(board, /<time|under review|private/)
  assert.doesNotMatch(html, leaked)
  assert.match(html, /Not counted while under review/)
  assert.match(html, /Credit reversed/)
  assert.match(html, /-10 points/)
  assert.match(html, /Leave the board/)
  assert.match(html, /Goal reached/)
  assert.match(html, /Dec 1, 2026/)
})
