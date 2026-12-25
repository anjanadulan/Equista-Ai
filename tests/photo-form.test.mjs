import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { createRequire, registerHooks } from "node:module"
import { dirname, resolve } from "node:path"
import test from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"
import React from "react"
import ts from "typescript"

import { createTranslator } from "../lib/i18n/messages.ts"

// Runs the real report forms without a browser. React's state is replaced by the few lines
// below, and the photo check, the painting and the server actions wait for the test.
const root = fileURLToPath(new URL("../", import.meta.url))
let instance
const cell = (create) => (instance.cells[instance.next++] ??= create())
const outside = (globalThis.outside = {
  react: {
    ...React,
    startTransition: (run) => run(),
    useId: () => "id",
    useRef: (current) => cell(() => ({ current })),
    useState(initial) {
      const state = cell(() => ({ value: typeof initial === "function" ? initial() : initial }))
      return [state.value, (next) => (state.value = typeof next === "function" ? next(state.value) : next)]
    },
    useEffect(run, deps) {
      const effect = cell(() => ({}))
      if (effect.deps && deps.every((value, index) => Object.is(value, effect.deps[index]))) return
      effect.deps = deps
      instance.effects.push(() => {
        effect.stop?.()
        effect.stop = run()
      })
    },
    useActionState(action, initial) {
      const state = cell(() => ({ value: initial, pending: false }))
      return [state.value, async (data) => {
        state.pending = true
        state.value = await action(state.value, data)
        state.pending = false
      }, state.pending]
    },
  },
  translator: createTranslator("en"),
  checkPhoto: (photo, signal) => new Promise((done) => {
    outside.checks.push(done)
    signal.addEventListener("abort", () => done({ ...nothing, complete: false }))
  }),
  suggest: () => new Promise((done) => outside.answers.push(done)),
  save: async (data) => (outside.saved.push(data), { ok: true, id: "1" }),
})
const nothing = { faces: 0, numbers: 0, covers: [], card: null, complete: true }
const stubs = {
  react: "module.exports = outside.react",
  "next/navigation": "exports.useRouter = () => ({ replace() {} }); exports.useSearchParams = () => new URL(window.location.href).searchParams",
  "@/lib/i18n/client": "exports.useTranslator = () => outside.translator",
  "@/components/ui/photo-check": "exports.checkPhoto = outside.checkPhoto",
  "@/components/ui/photo-redactor-image": "exports.coverPhoto = async (file, boxes) => new File([], file.name + ' with ' + boxes.length + ' covers')",
  "@/lib/photo-assist/actions": "exports.suggestFromPhoto = outside.suggest",
  "@/app/workspace/(workspace)/(reporter)/reports/actions": "exports.saveReport = outside.save",
  "@/app/workspace/(workspace)/(custodian)/desk/actions": "exports.logDeskItem = outside.save",
}
const hooks = registerHooks({
  resolve(id, context, next) {
    const ours = context.parentURL?.startsWith("file:") && !context.parentURL.includes("/node_modules/")
    if (!ours) return next(id, context)
    if (Object.hasOwn(stubs, id)) return { url: "stub:" + encodeURIComponent(id), format: "commonjs", shortCircuit: true }
    if (id.startsWith("@/") || id.startsWith(".")) {
      const base = id.startsWith(".") ? resolve(dirname(fileURLToPath(context.parentURL)), id) : resolve(root, id.slice(2))
      for (const file of [base, base + ".tsx", base + ".ts"])
        if (/\.(?:tsx?|css|json)$/.test(file) && existsSync(file))
          return { url: pathToFileURL(file).href, format: file.endsWith(".json") ? "json" : "commonjs", shortCircuit: true }
    }
    return next(id, context)
  },
  load(url, context, next) {
    if (url.startsWith("stub:"))
      return { shortCircuit: true, format: "commonjs", source: stubs[decodeURIComponent(url.slice(5))] }
    if (/@phosphor-icons\/react\/dist\/.*\.cjs\.js$/.test(url))
      return { shortCircuit: true, format: "commonjs", source: readFileSync(new URL(url), "utf8") }
    if (url.includes("/node_modules/") || !/\.(?:tsx?|css)$/.test(url)) return next(url, context)
    if (url.endsWith(".css")) return { shortCircuit: true, format: "commonjs", source: "module.exports = {}" }
    return {
      shortCircuit: true, format: "commonjs",
      source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
      }).outputText,
    }
  },
})
const require = createRequire(pathToFileURL(resolve(root, "entry.cjs")))
const { EditReportScreen, NewReportScreen } = require("./components/workspace/reports.tsx")
const { DeskIntakeForm } = require("./components/workspace/desk-forms.tsx")
hooks.deregister()

/** Parts of the page that are really run. Of all others only the props are looked at. */
const opened = ["NewReport", "PhotoAssistPanel"]

function open(screen, props, address = "/") {
  Object.assign(outside, { checks: [], answers: [], saved: [] })
  const visited = [new URL(address, "http://localhost").href]
  const history = {
    pushState: (_, __, to) => visited.push(new URL(to, visited.at(-1)).href),
    replaceState: (_, __, to) => visited.splice(-1, 1, new URL(to, visited.at(-1)).href),
  }
  globalThis.window = { history, location: { get href() { return visited.at(-1) } } }
  let instances = new Map()

  const close = ({ cells }) => cells.forEach(({ stop }) => stop?.())
  function render() {
    const before = instances
    instances = new Map()
    const expand = (node, path) => {
      if (Array.isArray(node)) return node.flatMap((child, index) => expand(child, path + "/" + index))
      if (!node || typeof node !== "object") return []
      const { type, key, props: given } = node
      const here = `${path}/${type.name}:${key}`
      if (type !== screen && !opened.includes(type.name)) return [node, ...expand(given.children, here)]
      instance = before.get(here) ?? { cells: [] }
      Object.assign(instance, { next: 0, effects: [] })
      instances.set(here, instance)
      return [node, ...expand(type(given), here)]
    }
    const nodes = expand({ type: screen, key: null, props }, "")
    for (const [path, old] of before) if (!instances.has(path)) close(old)
    for (const { effects } of instances.values()) effects.forEach((run) => run())
    return nodes
  }
  const page = {
    visited,
    history,
    /** Everything on the page after all state changes that are not waiting for the test. */
    async nodes() {
      for (let round = 0; round < 4; round++) {
        await new Promise(setImmediate)
        render()
      }
      return render()
    },
    async part(name) {
      return (await page.nodes()).find(({ type }) => type === name || type.name === name)?.props
    },
    async choose(name) {
      const { state } = (await page.part("ReportPhotoField"))
      await state.choose(new File(["x"], name, { type: "image/png" }))
      return state
    },
    async submit() {
      // The form waits for the check, so the test does not wait for the form.
      const fields = new FormData()
      void (await page.part("form")).onSubmit({ preventDefault() {}, currentTarget: fields })
    },
    leave: () => instances.forEach(close),
  }
  return page
}

const now = "2026-12-25T10:00"
const taxonomy = {
  categories: [{ id: "bags", name: "Bags", active: true }],
  zones: [{ id: "library", name: "Library", active: true }],
}
const report = {
  id: "1", kind: "Found", title: "Blue bottle", summary: "A blue bottle", details: "", categoryId: "bags", zoneId: "library",
  eventAt: "2026-12-20T05:00:00Z", revision: 2, hasPhoto: true, photoMatchingApproved: false,
}
const edit = (values) => open(EditReportScreen, { report: { ...report, ...values }, now, ...taxonomy })
const found = (address = "/workspace/reports/new?kind=Found") =>
  open(NewReportScreen, { id: "1", now, photoFirstEnabled: true, photoAssist: true, ...taxonomy }, address)

test("a photo that was not fully checked is sent only after the person had a look", async () => {
  const page = edit()
  await page.choose("a.png")
  await page.submit()
  outside.checks[0]({ ...nothing, complete: false })
  assert.equal((await page.part("ReportPhotoField")).state.review, 1)
  assert.equal(outside.saved.length, 0)
  await page.submit()
  await page.nodes()
  assert.equal(outside.saved.length, 1)
})

test("a pressed button goes on when the check finds nothing or is skipped", async () => {
  for (const end of [() => outside.checks[0](nothing), (state) => state.skipCheck()]) {
    const page = edit()
    await page.choose("a.png")
    await page.submit()
    assert.equal((await page.part("ItemFields")).disabled, true)
    assert.equal(outside.saved.length, 0)
    end((await page.part("ReportPhotoField")).state)
    await page.nodes()
    assert.equal(outside.saved.length, 1)
  }
})

test("leaving the page while a button waits for the check saves nothing", async () => {
  const page = edit()
  await page.choose("a.png")
  await page.submit()
  await page.nodes()
  page.leave()
  await new Promise(setImmediate)
  assert.equal(outside.saved.length, 0)

  // The page of a new report stays open when only its step is left.
  const form = found()
  await form.choose("a.png")
  await form.submit()
  await form.nodes()
  form.visited.push("http://localhost/workspace/reports/new")
  outside.checks[0](nothing)
  await form.nodes()
  assert.equal(form.visited.at(-1), "http://localhost/workspace/reports/new")
})

test("the consent for a new photo does not move to the saved one", async () => {
  for (const photoMatchingApproved of [false, true]) {
    const page = edit({ photoMatchingApproved })
    await page.choose("a.png")
    outside.checks[0](nothing)
    const { state } = await page.part("ReportPhotoField")
    assert.equal(state.approved, false)
    state.setApproved(!photoMatchingApproved)
    state.clear()
    assert.equal((await page.part("ReportPhotoField")).state.approved, photoMatchingApproved)
  }
})

test("what was set for the saved photo returns when a new photo is removed", async () => {
  const page = edit({ photoMatchingApproved: true })
  let { state } = await page.part("ReportPhotoField")
  state.setApproved(false)
  state.setRemoved(true)
  await page.choose("a.png")
  outside.checks[0](nothing)
  ;({ state } = await page.part("ReportPhotoField"))
  assert.equal(state.removed, false)
  state.clear()
  ;({ state } = await page.part("ReportPhotoField"))
  assert.deepEqual([state.approved, state.removed], [false, true])
})

test("the step after the photo stays closed while the photo is checked", async () => {
  const page = found("/workspace/reports/new?kind=Found&step=2")
  await page.choose("a.png")
  assert.equal(await page.part("ItemFields"), undefined)
  outside.checks[0]({ ...nothing, numbers: 1, covers: [{ x: 0, y: 0, w: 0.2, h: 0.1 }] })
  // The covers are shown first. The form does not jump to the step in the address.
  assert.equal((await page.part("ReportPhotoField")).state.photo.boxes.length, 1)
  await page.submit()
  assert.ok(await page.part("ItemFields"))
})

const wallet = { status: "ok", suggestion: { title: "Black wallet", categoryId: "bags", details: [], sensitive: [] } }
async function askAssistant(page) {
  const consent = (nodes) => nodes.filter(({ type, props }) => type === "input" && props.type === "checkbox").at(-1).props
  assert.equal(consent(await page.nodes()).checked, false)
  consent(await page.nodes()).onChange({ currentTarget: { checked: true } })
  const button = (await page.nodes()).filter(({ props }) => props.variant === "secondary" && props.onClick).at(-1)
  assert.equal(button.props.disabled, false)
  button.props.onClick()
}

test("a late answer of the assistant keeps what was typed", async () => {
  const page = found()
  await page.choose("a.png")
  outside.checks[0](nothing)
  await askAssistant(page)
  await page.submit()
  ;(await page.part("ItemFields")).onChange({ title: "My own name" })
  ;(await page.part("PublicTextField")).onChange({ summary: "My own words" })
  outside.answers[0](wallet)
  const { fields } = await page.part("ItemFields")
  assert.deepEqual([fields.title, fields.summary, fields.categoryId], ["My own name", "My own words", "bags"])
})

test("an answer and a consent belong to one photo", async () => {
  const page = found()
  await page.choose("a.png")
  outside.checks[0](nothing)
  await askAssistant(page)
  await page.choose("b.png")
  outside.checks[1](nothing)
  outside.answers[0](wallet)
  await page.nodes()
  // This also expects that the box is not ticked for the second photo.
  await askAssistant(page)
  await page.submit()
  const { fields } = await page.part("ItemFields")
  assert.deepEqual([fields.title, fields.categoryId], ["", ""])
})

test("the desk form cannot be changed while it waits for the check", async () => {
  const page = open(DeskIntakeForm, { id: "1", ...taxonomy, locations: [{ id: "shelf", name: "Shelf", active: true }], latest: now })
  const frozen = async () => (await page.nodes()).filter(({ props }) => props.inert).length
  await page.choose("a.png")
  assert.equal(await frozen(), 0)
  const RealFormData = globalThis.FormData
  globalThis.FormData = class extends RealFormData { constructor() { super() } }
  try {
    await page.submit()
    assert.equal(await frozen(), 3)
  } finally {
    globalThis.FormData = RealFormData
    page.leave()
  }
})
