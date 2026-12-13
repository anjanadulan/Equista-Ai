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
          source: "module.exports=" + JSON.stringify(Object.fromEntries(
            Array.from(readFileSync(new URL(url), "utf8").matchAll(/\.([A-Za-z][\w-]*)/g), ([, name]) => [name, name])
          )),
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
  assert.doesNotMatch(html, /Return badges|Lifetime points/)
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
  const board = html.match(/<ol[\s\S]+?<\/ol>/)?.[0]
  assert.ok(board)
  assert.equal((board.match(/>1<\/span>/g) || []).length, 5)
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

const recognition = {
  ...rewards,
  optedIn: true,
  alias: "Campus Owl 42",
  points: 20,
  returns: 2,
  level: { key: "scout", nextKey: "guardian", progress: 0, nextAt: 5 },
  badges: [{ key: "first_return", earnedAt: "2026-11-30T20:30:00Z" }],
  thanksReceived: { count: 3, presets: { grateful: 2, "made-day": 1, "campus-kindness": 0 } },
  owlOfMonth: { alias: "Purple Kite", count: 7 },
}

test("recognition is optional and private even if the caller supplies unexpected fields", () => {
  for (const dto of [{ ...recognition, optedIn: false }, { ...recognition, enabled: false }, { ...recognition, level: undefined }]) {
    const html = render(dto)
    assert.doesNotMatch(html, /Purple Kite|Thanks received|Return badges|Lifetime points|Your level/)
  }
})

test("level progress, dated earned badge, locked hints, preset counts and previous winner render", () => {
  const html = render(recognition)
  assert.match(html, /<h2>Scout<\/h2>/)
  assert.match(html, /3 more returns to reach Guardian/)
  assert.match(html, /<progress[^>]+value="0"[^>]+max="3"/)
  assert.match(html, /Lifetime points<\/span><strong>20 points/)
  assert.equal((html.match(/Not earned yet/g) || []).length, 6)
  assert.match(html, /First Return<\/h3><p><time dateTime="2026-11-30T20:30:00Z">Earned Dec 1, 2026/)
  assert.match(html, /Speed Finder<\/h3><p>Complete a handover within 24 hours/)
  assert.match(html, /3 thank-you notes received/)
  assert.match(html, /Grateful [x×]2/)
  assert.match(html, /Made my day [x×]1/)
  assert.doesNotMatch(html, /Campus kindness [x×]0/)
  assert.match(html, /Purple Kite[^<]*7 returns/)
})

test("a new opted-in finder sees the Owlet empty state, while a Legend has no next level", () => {
  const dto = { ...recognition, level: { key: "owlet", nextKey: "scout", progress: 0, nextAt: 2 },
    points: 0, returns: 0, badges: [], owlOfMonth: null,
    thanksReceived: { count: 0, presets: { grateful: 0, "made-day": 0, "campus-kindness": 0 } } }
  const empty = render(dto)
  assert.match(empty, /<h2>Owlet<\/h2>/)
  assert.match(empty, /2 more returns to reach Scout/)
  assert.equal((empty.match(/Not earned yet/g) || []).length, 7)
  assert.match(empty, /No thank-you notes yet/)
  assert.match(empty, /No winner to show for last month/)
  const top = render({ ...dto, level: { key: "legend", nextKey: null, nextAt: null, progress: 0 }, returns: 15, points: 150 })
  assert.match(top, /<h2>Legend<\/h2>/)
  assert.match(top, /reached the highest level/)
  assert.doesNotMatch(top, /more returns to reach|<progress[^>]*max="0"/)
})

test("seeded rewards layout fits a phone and desktop in Chromium", { skip: !process.env.EQUISTA_CHROMIUM, timeout: 60000 }, async (t) => {
  // Render the actual workspace component against an opted-in fixture, not a live campus identity.
  // Both layouts are served on loopback. This does not use production auth, the real DB or app actions.
  const { createServer } = await import("node:http")
  const { mkdtemp, rm } = await import("node:fs/promises")
  const { tmpdir } = await import("node:os")
  const { execFile } = await import("node:child_process")
  const { promisify } = await import("node:util")
  const dir = await mkdtemp(resolve(tmpdir(), "equista-rewards-browser-"))
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }))
  const globals = readFileSync(resolve(root, "app/globals.css"), "utf8")
    .replace(/^@import[^;]+;/gm, "").replace("@theme static {", ":root {")
  const workspace = readFileSync(resolve(root, "app/workspace/workspace.css"), "utf8")
  const css = readFileSync(resolve(root, "components/workspace/rewards.module.css"), "utf8").replace(/:global\((\.[\w-]+)\)/g, "$1")
  const fixture = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>' +
    globals + workspace + css + '</style><main class="eq-theme">' + render(recognition) + '</main>'
  const server = createServer((req, res) => {
    if (req.method !== "GET" || !["/workspace/rewards", "/check"].includes(req.url)) { res.writeHead(404).end(); return }
    res.setHeader("Content-Type", "text/html; charset=utf-8")
    res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-src 'self'")
    if (req.url === "/workspace/rewards") { res.end(fixture); return }
    res.end(`<!doctype html><body><iframe width="390" src="/workspace/rewards"></iframe>
      <iframe width="1200" src="/workspace/rewards"></iframe><output></output>
      <script>onload=()=>{document.querySelector('output').textContent=JSON.stringify(
        Array.from(document.querySelectorAll('iframe'),frame=>{
          const doc=frame.contentDocument, win=frame.contentWindow
          const grid=doc.querySelector('.badgeGrid')
          return {width:win.innerWidth,cols:win.getComputedStyle(grid).gridTemplateColumns.split(' ').length,
            fits:doc.documentElement.scrollWidth<=win.innerWidth,level:doc.querySelector('.levelTop h2').textContent,
            badges:grid.children.length,winner:doc.querySelector('.spotlight p').textContent}
        }))}</script></body>`)
  })
  await new Promise((ok, fail) => server.once("error", fail).listen(0, "127.0.0.1", ok))
  t.after(() => new Promise(ok => server.close(ok)))
  const { stdout } = await promisify(execFile)(process.env.EQUISTA_CHROMIUM, [
    "--headless", "--disable-gpu", "--disable-background-networking", "--disable-extensions",
    "--no-first-run", "--user-data-dir=" + dir, "--dump-dom",
    "http://127.0.0.1:" + server.address().port + "/check",
  ], { windowsHide: true, timeout: 35000 })
  const layouts = JSON.parse(stdout.match(/<output>([^<]+)<\/output>/)?.[1] ?? "null")
  assert.ok(layouts)
  for (const layout of layouts) {
    assert.ok(layout.fits, "horizontal overflow at " + layout.width)
    assert.equal(layout.level, "Scout")
    assert.equal(layout.badges, 7)
    assert.match(layout.winner, /Purple Kite/)
  }
  assert.equal(layouts[0].width, 390)
  assert.equal(layouts[0].cols, 1)
  assert.equal(layouts[1].width, 1200)
  assert.ok(layouts[1].cols > 1)
})
