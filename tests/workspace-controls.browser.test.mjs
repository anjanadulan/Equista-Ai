// Opt-in Chromium smoke test. Set EQUISTA_CHROMIUM to a local Chrome/Edge executable.
// Runs the real components and synthetic form action in an isolated, disposable profile.
import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { spawn } from "node:child_process"
import { once } from "node:events"
import { createRequire } from "node:module"
import { setTimeout as sleep } from "node:timers/promises"
import ts from "typescript"

const checkout = fileURLToPath(new URL("../", import.meta.url))
const require = createRequire(import.meta.url)
const chromium = process.env.EQUISTA_CHROMIUM

async function fixture(dir) {
  const css = await readFile(
    join(checkout, "components/ui/workspace-controls.module.css"),
    "utf8"
  )
  const names = Object.fromEntries(
    Array.from(css.matchAll(/\.([A-Za-z][\w-]*)/g), ([, name]) => [name, name])
  )
  await writeFile(
    join(dir, "styles.js"),
    "export default " + JSON.stringify(names)
  )
  for (const component of [
    "choice-field",
    "confirm-action",
    "elevated",
    "search-filters",
  ]) {
    const source = await readFile(
      join(checkout, "components/ui", component + ".tsx"),
      "utf8"
    )
    const js = ts.transpileModule(
      source
        .replace("./workspace-controls.module.css", "./styles.js")
        .replace('"./elevated"', '"./elevated.js"'),
      {
        compilerOptions: {
          jsx: ts.JsxEmit.ReactJSX,
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2022,
        },
      }
    ).outputText
    await writeFile(join(dir, component + ".js"), js)
  }
  const entry = `
    import {createRoot} from "react-dom/client";
    import {useState} from "react";
    import {TranslationProvider, useTranslator} from "@/lib/i18n/client";
    import {ChoiceField} from "./choice-field.js"; import {ConfirmForm} from "./confirm-action.js";
    import {SearchFilters} from "./search-filters.js";
    const choices=[{value:"",label:"All types"},{value:"lost",label:"Lost"},{value:"found",label:"Found"}];
    const many=Array.from({length:12},(_,i)=>({value:"zone-"+i,label:"Zone "+i}));
    window.submissions=[];
    function PreviewLabels(){
      const {t}=useTranslator();
      return <div className="eq-theme" id="localized-layout">
        <nav><button className="eq-nav-link">{t("nav.staffRoles")}</button></nav>
        <div className="eq-stat"><strong>{t("analytics.reportsCreated")}</strong></div>
        <button className="eq-action">{t("claims.withdrawClaim")}</button>
      </div>;
    }
    function Fixture(){
      const [locale,setLocale]=useState("en");
      window.setFixtureLocale=(next)=>{document.documentElement.lang=next;setLocale(next)};
      return <TranslationProvider locale={locale}>
      <ConfirmForm action={data=>window.submissions.push(Object.fromEntries(data))}
        confirmation={button=>({title:"Confirm "+button.value+"?",description:"Synthetic test.",confirmLabel:"Confirm decision"})}>
        <label htmlFor="kind">Report type</label><ChoiceField id="kind" name="kind" options={choices}/>
        <label htmlFor="zone">Zone</label><ChoiceField id="zone" name="zone" options={many} defaultValue="zone-2"/>
        <input name="proof" required aria-label="Ownership evidence"/>
        <button type="submit" id="approve" name="decision" value="approve">Approve</button>
        <button type="submit" id="reject" name="decision" value="reject">Reject</button>
      </ConfirmForm>
      <SearchFilters activeCount={1}><form id="search"><label htmlFor="scope">Scope</label><ChoiceField id="scope" name="scope" options={choices}/></form></SearchFilters>
      <PreviewLabels />
      <span className="eq-spinner" aria-hidden="true" />
      </TranslationProvider>;
    }
    createRoot(document.querySelector("main")).render(<Fixture />);
  `
  await writeFile(
    join(dir, "entry.js"),
    ts.transpileModule(entry, {
      compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX,
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText
  )
  await writeFile(join(dir, "translation-loader.cjs"), `
    const ts = require(${JSON.stringify(require.resolve("typescript"))});
    module.exports = function (source) {
      return ts.transpileModule(source, {
        fileName: this.resourcePath,
        compilerOptions: {
          jsx: ts.JsxEmit.ReactJSX,
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2022,
        },
      }).outputText;
    };
  `)
  const { webpack } = require("next/dist/compiled/webpack/webpack")
  const compiler = webpack({
    mode: "development",
    devtool: false,
    entry: join(dir, "entry.js"),
    context: dir,
    resolve: {
      alias: { "@": checkout },
      extensions: [".tsx", ".ts", ".js", ".json"],
      modules: [join(checkout, "node_modules")],
    },
    module: {
      rules: [{
        test: /\.tsx?$/,
        include: [join(checkout, "lib", "i18n")],
        use: [{ loader: join(dir, "translation-loader.cjs") }],
      }],
    },
    output: { path: dir, filename: "fixture.js" },
  })
  try {
    await new Promise((res, rej) =>
      compiler.run((err, stats) =>
        err || stats.hasErrors()
          ? rej(err || Error(stats.toString({ errors: true, all: false })))
          : res()
      )
    )
  } finally {
    await new Promise((res, rej) =>
      compiler.close((err) => (err ? rej(err) : res()))
    )
  }
  const globalCss = await readFile(join(checkout, "app/globals.css"), "utf8")
  const workspaceCss = await readFile(join(checkout, "app/workspace/workspace.css"), "utf8")
  await writeFile(
    join(dir, "index.html"),
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Private synthetic fixture</title><style>' +
      globalCss + css + workspaceCss +
      '</style><main class="eq-theme"></main><script src="fixture.js"></script></html>'
  )
}

// Pipe connections are private to this disposable browser; no debugging port is exposed.
function driver(child) {
  let sequence = 0,
    buffer = ""
  const pending = new Map()
  child.stdio[4].setEncoding("utf8").on("data", (part) => {
    buffer += part
    let end
    while ((end = buffer.indexOf("\0")) >= 0) {
      const msg = JSON.parse(buffer.slice(0, end))
      buffer = buffer.slice(end + 1)
      const call = pending.get(msg.id)
      if (call) {
        pending.delete(msg.id)
        if (msg.error) call.reject(Error(msg.error.message))
        else call.resolve(msg.result)
      }
    }
  })
  child.once("exit", () => {
    for (const c of pending.values()) c.reject(Error("Chromium exited"))
    pending.clear()
  })
  return (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++sequence
      pending.set(id, { resolve, reject })
      child.stdio[3].write(
        JSON.stringify({ id, method, params, sessionId }) + "\0"
      )
    })
}

test(
  "keyboard selection, invalid submit, cancel/focus, confirmed submitter and mobile filter sheet",
  { skip: !chromium, timeout: 120000 },
  async () => {
    const dir = await mkdtemp(join(tmpdir(), "equista-ui-"))
    let child
    try {
      await fixture(dir)
      child = spawn(
        resolve(chromium),
        [
          "--headless=new",
          "--disable-gpu",
          "--disable-background-networking",
          "--disable-sync",
          "--no-first-run",
          "--no-default-browser-check",
          "--remote-debugging-pipe",
          "--user-data-dir=" + join(dir, "profile"),
          "about:blank",
        ],
        {
          stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"],
          windowsHide: true,
        }
      )
      const send = driver(child)
      const { targetId } = await send("Target.createTarget", {
        url: "about:blank",
      })
      const { sessionId } = await send("Target.attachToTarget", {
        targetId,
        flatten: true,
      })
      const cdp = (method, params) => send(method, params, sessionId)
      async function run(expression) {
        const result = await cdp("Runtime.evaluate", {
          expression,
          returnByValue: true,
          awaitPromise: true,
        })
        assert.ok(
          !result.exceptionDetails,
          result.exceptionDetails?.exception?.description || expression
        )
        return result.result.value
      }
      async function until(expression) {
        for (let i = 0; i < 120; i++) {
          if (await run(expression)) return
          await sleep(50)
        }
        assert.fail(
          "Browser condition failed: " +
            expression +
            "; focus: " +
            (await run("document.activeElement.outerHTML.slice(0,250) + ' | ' + document.body.innerText.slice(-450) + ' | ' + JSON.stringify(window.submissions)"))
        )
      }
      async function key(key, code = key, vk = 0) {
        for (const type of ["keyDown", "keyUp"])
          await cdp("Input.dispatchKeyEvent", {
            type,
            key,
            code,
            windowsVirtualKeyCode: vk,
            nativeVirtualKeyCode: vk,
            ...(type === "keyDown" && key === "Enter" ? { text: "\r", unmodifiedText: "\r" } : {}),
          })
      }
      await cdp("Emulation.setDeviceMetricsOverride", {
        width: 1200,
        height: 850,
        deviceScaleFactor: 1,
        mobile: false,
      })
      await cdp("Page.navigate", {
        url: pathToFileURL(join(dir, "index.html")).href,
      })
      await until("!!document.querySelector('#kind')")
      await run("document.querySelector('#kind').focus()")
      await key("ArrowDown", "ArrowDown", 40)
      await until("!!document.querySelector('[role=listbox]')")
      assert.equal(
        await run("document.querySelector('[role=listbox]').closest('[data-elevation]').dataset.elevation"),
        "2"
      )
      await key("End", "End", 35)
      await key("Enter", "Enter", 13)
      await until("new FormData(document.forms[0]).get('kind')==='found'")
      await run("document.querySelector('#zone').focus()")
      await key("Enter", "Enter", 13)
      await until("document.activeElement.matches('input[role=combobox]')")
      await cdp("Input.insertText", { text: "Zone 11" })
      await until(
        "[...document.querySelectorAll('[role=option]')].some(el=>el.textContent.includes('Zone 11'))"
      )
      assert.equal(await run("document.querySelector('[role=option] mark')?.textContent"), "Zone 11")
      await key("ArrowDown", "ArrowDown", 40)
      await key("Enter", "Enter", 13)
      await until("new FormData(document.forms[0]).get('zone')==='zone-11'")
      await run("document.querySelector('#reject').click()")
      assert.equal(
        await run("!!document.querySelector('[role=alertdialog]')"),
        false
      )
      await run(
        "document.querySelector('[name=proof]').value='synthetic';document.querySelector('#reject').focus()"
      )
      await key("Enter", "Enter", 13)
      await until("document.activeElement.textContent==='Go back'")
      assert.equal(
        await run("document.querySelector('[role=alertdialog]').dataset.elevation"),
        "4"
      )
      await key("Escape", "Escape", 27)
      await until(
        "document.activeElement.id==='reject' && !document.querySelector('[role=alertdialog]')"
      )
      assert.equal(await run("window.submissions.length"), 0)
      await key("Enter", "Enter", 13)
      await until("document.activeElement.textContent==='Go back'")
      await key("Tab", "Tab", 9)
      await until("document.activeElement.textContent==='Confirm decision'")
      await key("Enter", "Enter", 13)
      await until("window.submissions.length===1")
      assert.deepEqual(await run("window.submissions[0]"), {
        kind: "found",
        zone: "zone-11",
        proof: "synthetic",
        decision: "reject",
      })
      // The confirmation hands focus back to its button only when its closing animation ends.
      // Opening the sheet before that would lose the sheet's focus to the page behind it.
      await until(
        "!document.querySelector('[role=alertdialog]') && document.activeElement.id==='reject'"
      )
      await cdp("Emulation.setDeviceMetricsOverride", {
        width: 390,
        height: 844,
        deviceScaleFactor: 1,
        mobile: false,
      })
      await until(
        "!![...document.querySelectorAll('button')].find(el=>el.textContent.includes('Filters'))"
      )
      await run(
        "[...document.querySelectorAll('button')].find(el=>el.textContent.includes('Filters')).click()"
      )
      // The sheet moves focus inside itself one frame after it appears.
      await until("!!document.querySelector('[role=dialog]')?.contains(document.activeElement)")
      await run("document.querySelector('#scope').focus()")
      await key("ArrowDown", "ArrowDown", 40)
      await until("document.querySelector('#scope').getAttribute('aria-expanded')==='true' && !!document.querySelector('[role=dialog] [role=listbox]')")
      await key("Escape", "Escape", 27)
      await until(
        "document.querySelector('#scope').getAttribute('aria-expanded')==='false' && !!document.querySelector('[role=dialog]')"
      )
      await key("Escape", "Escape", 27)
      await until(
        "!document.querySelector('[role=dialog]') && document.activeElement.textContent.includes('Filters')"
      )
      for (const [locale, script] of [["si", "Sinhala"], ["ta", "Tamil"]]) {
        await run(`window.setFixtureLocale(${JSON.stringify(locale)})`)
        await until(
          `[...document.querySelectorAll('#localized-layout button, #localized-layout .eq-stat')]
            .every(el => /\\p{Script=${script}}/u.test(el.textContent))`
        )
        assert.equal(await run(`
          [...document.querySelectorAll('#localized-layout, #localized-layout button, #localized-layout .eq-stat')]
            .every(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth)
        `), true, `${locale} labels fit at 390 CSS pixels`)
      }
      await cdp("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-reduced-motion", value: "reduce" }],
      })
      assert.equal(
        await run("getComputedStyle(document.querySelector('.eq-spinner')).animationName"),
        "none"
      )
      const closed = once(child, "exit")
      await send("Browser.close").catch(() => {})
      await closed
    } finally {
      if (child && child.exitCode === null && !child.killed) {
        const end = once(child, "exit")
        child.kill()
        await end
      }
      await rm(dir, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 150,
      })
    }
  }
)
