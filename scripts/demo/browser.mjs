// Headless Chrome for screenshots and scripted rehearsals of the local demo. It speaks the
// DevTools protocol over a private pipe, so no debugging port is opened.
import { spawn } from "node:child_process"
import { once } from "node:events"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"

import { DEMO_ORIGIN } from "./hosts.mjs"
import { DEMO_PASSWORD, demoAccounts } from "./accounts.mjs"

const chrome =
  process.env.EQUISTA_CHROMIUM ?? "C:/Program Files/Google/Chrome/Application/chrome.exe"

/** The first visible match for a CSS selector, "text=Label" or "option=Label". Runs inside the page. */
function findInPage(target) {
  const visible = (element) => {
    const box = element.getBoundingClientRect()
    return box.width > 0 && box.height > 0 && getComputedStyle(element).visibility !== "hidden"
  }
  // An open dialog covers the page, so only its own controls can be used.
  const scope =
    [...document.querySelectorAll("[role=alertdialog],[role=dialog],dialog[open]")].filter(visible).at(-1) ??
    document
  const optionOnly = target.startsWith("option=")
  if (!optionOnly && !target.startsWith("text=")) {
    const matches = [...scope.querySelectorAll(target)]
    // File inputs are usually hidden behind a styled label.
    return matches.find(visible) ?? matches.find((element) => element.type === "file")
  }
  const label = target.slice(target.indexOf("=") + 1).trim().toLowerCase()
  const nameOf = (element) =>
    (element.getAttribute("aria-label") || element.innerText || element.value || "")
      .replace(/\s+/g, " ").trim().toLowerCase()
  const controls = [
    ...scope.querySelectorAll(
      optionOnly ? "[role=option]" : "button,a,label,summary,input[type=submit],[role=button],[role=option],[role=tab],[role=menuitem],[role=radio],[role=checkbox]"
    ),
  ].filter(visible)
  return (
    controls.find((element) => nameOf(element) === label) ??
    controls.find((element) => nameOf(element).includes(label))
  )
}

/**
 * Next.js updates or reloads open pages when files change or when other pages are compiled for
 * the first time. That would empty a half-filled form or never let a page settle, so tabs here
 * ignore it. They load the newest code on their next `goto`.
 */
function ignoreUpdates() {
  const updates = /"type":"(?:reloadPage|turbopack-message|serverComponentChanges|clientChanges)"/
  window.WebSocket = class extends WebSocket {
    constructor(...options) {
      super(...options)
      this.addEventListener("message", (event) => {
        if (typeof event.data === "string" && updates.test(event.data))
          event.stopImmediatePropagation()
      })
    }
  }
}

/** React logs "message %s" with the values as extra arguments. */
function consoleText(args) {
  const [first, ...rest] = args.map(({ value, description }) => String(value ?? description))
  const text = String(first).replace(/%[sdo]/g, () => rest.shift() ?? "")
  return [text, ...rest].join(" ")
}

function protocol(child) {
  let sequence = 0
  let buffer = ""
  const pending = new Map()
  const listeners = new Map()
  child.stdio[4].setEncoding("utf8").on("data", (part) => {
    buffer += part
    let end
    while ((end = buffer.indexOf("\0")) >= 0) {
      const message = JSON.parse(buffer.slice(0, end))
      buffer = buffer.slice(end + 1)
      if (!message.id) {
        listeners.get(message.sessionId)?.(message.method, message.params)
        continue
      }
      const call = pending.get(message.id)
      pending.delete(message.id)
      if (message.error) call?.reject(new Error(message.error.message))
      else call?.resolve(message.result)
    }
  })
  child.stdio[3].on("error", () => {})
  child.once("exit", () => {
    for (const { reject } of pending.values()) reject(new Error("Chrome stopped"))
    pending.clear()
  })
  const send = (method, params = {}, sessionId) =>
    new Promise((done, reject) => {
      const id = ++sequence
      pending.set(id, { resolve: done, reject })
      child.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0")
    })
  return { send, listeners }
}

async function openPage({ send, listeners }, contextId, { width, height, dark }) {
  const { targetId } = await send("Target.createTarget", {
    url: "about:blank",
    browserContextId: contextId,
  })
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true })
  const cdp = (method, params) => send(method, params, sessionId)
  /** Console errors, exceptions and failed requests since the last `goto`. */
  const problems = []
  const requests = new Map()
  let lastActivity = Date.now()
  let loads = 0

  const events = {
    "Page.loadEventFired": () => loads++,
    // Chrome does not report the end of requests that belonged to the previous document.
    "Page.frameNavigated": ({ frame }) => {
      if (frame.parentId) return
      for (const [id, { loaderId }] of requests) if (loaderId !== frame.loaderId) requests.delete(id)
    },
    "Runtime.consoleAPICalled": ({ type, args }) => {
      if (type === "error" || type === "assert")
        problems.push("console: " + consoleText(args))
    },
    "Runtime.exceptionThrown": ({ exceptionDetails }) =>
      problems.push(
        "exception: " + (exceptionDetails.exception?.description ?? exceptionDetails.text)
      ),
    "Network.requestWillBeSent": ({ requestId, loaderId, request, type }) => {
      // Open streams never finish, so they must not keep the page "busy".
      if (type === "EventSource" || type === "WebSocket") return
      // The end of a web worker's own script is reported to the worker, not to this page.
      if (!loaderId) return
      requests.set(requestId, { loaderId, name: request.method + " " + request.url })
      lastActivity = Date.now()
    },
    "Network.responseReceived": ({ response, requestId }) => {
      if (response.status >= 400)
        problems.push(`request: ${response.status} ${requests.get(requestId)?.name ?? response.url}`)
    },
    "Network.loadingFinished": ({ requestId }) => {
      requests.delete(requestId)
      lastActivity = Date.now()
    },
    "Network.loadingFailed": ({ requestId, errorText, canceled }) => {
      if (!canceled && requests.has(requestId))
        problems.push(`request: ${errorText} ${requests.get(requestId).name}`)
      requests.delete(requestId)
      lastActivity = Date.now()
    },
  }
  listeners.set(sessionId, (method, params) => events[method]?.(params))
  await Promise.all(["Page", "Runtime", "Network", "DOM"].map((domain) => cdp(domain + ".enable")))
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `(${ignoreUpdates})()` })
  const resize = (nextHeight) =>
    cdp("Emulation.setDeviceMetricsOverride", {
      width, height: nextHeight, deviceScaleFactor: 1, mobile: width < 700,
    })
  await resize(height)
  await cdp("Emulation.setFocusEmulationEnabled", { enabled: true })
  await cdp("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-color-scheme", value: dark ? "dark" : "light" },
      { name: "prefers-reduced-motion", value: "reduce" },
    ],
  })

  /** Runs a function (with JSON arguments) or an expression in the page. */
  async function run(script, ...values) {
    const expression =
      typeof script === "function"
        ? `(${script})(${values.map((value) => JSON.stringify(value)).join(",")})`
        : script
    const { result, exceptionDetails } = await cdp("Runtime.evaluate", {
      expression, awaitPromise: true, returnByValue: true,
    })
    if (exceptionDetails)
      throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }

  /** Waits until a check returns something truthy. A navigation in between is fine. */
  async function until(check, description, timeout = 60_000) {
    const end = Date.now() + timeout
    while (Date.now() < end) {
      const value = await check().catch((error) => {
        if (/context|navigated|Cannot find/i.test(error.message)) return null
        throw error
      })
      if (value) return value
      await sleep(80)
    }
    const text = await run("document.body.innerText.slice(0, 600)").catch(() => "")
    throw new Error(`Timed out waiting for ${description}. The page shows:\n${text}`)
  }

  /** Waits for requests, fonts and React to finish. */
  async function settle(quiet = 500) {
    await until(async () => {
      if (requests.size || Date.now() - lastActivity < quiet) return false
      return run("document.readyState === 'complete' && document.fonts.status === 'loaded'")
    }, "the page to settle").catch((error) => {
      const open = [...requests.values()].map(({ name }) => name)
      throw open.length ? new Error("Requests still open: " + open.join(", ")) : error
    })
  }

  async function goto(path) {
    problems.length = 0
    requests.clear()
    const before = loads
    const { errorText } = await cdp("Page.navigate", { url: new URL(path, DEMO_ORIGIN).href })
    if (errorText) throw new Error("Could not open " + path + ": " + errorText)
    await until(async () => loads > before, path + " to load")
    await settle()
    return run("location.pathname + location.search")
  }

  /** Centre of an element after scrolling to it. */
  async function locate(target) {
    return until(
      () =>
        run(`((target) => {
          const element = (${findInPage})(target)
          if (!element || element.disabled) return null
          element.scrollIntoView({ block: "center", behavior: "instant" })
          const box = element.getBoundingClientRect()
          return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
        })(${JSON.stringify(target)})`),
      target,
      20_000
    )
  }

  async function click(target) {
    let { x, y } = await locate(target)
    // A photo that is still loading can move the target, so wait until it stays in place.
    await until(async () => {
      await sleep(60)
      const now = await locate(target)
      const still = Math.abs(now.x - x) < 1 && Math.abs(now.y - y) < 1
      ;({ x, y } = now)
      return still
    }, target + " to stop moving", 20_000)
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"])
      await cdp("Input.dispatchMouseEvent", {
        type, x, y, button: type === "mouseMoved" ? "none" : "left", clickCount: 1,
      })
    await sleep(120)
    await settle(250)
  }

  /** Replaces the value of a text field like a person would. */
  async function type(target, text) {
    await locate(target)
    await run(`((target) => {
      const element = (${findInPage})(target)
      element.focus()
      element.select?.()
    })(${JSON.stringify(target)})`)
    await cdp("Input.insertText", { text })
  }

  async function press(key) {
    const codes = { Enter: 13, Tab: 9, Escape: 27, ArrowDown: 40, ArrowUp: 38, " ": 32 }
    const params = { key, code: key === " " ? "Space" : key, windowsVirtualKeyCode: codes[key] }
    await cdp("Input.dispatchKeyEvent", { type: "keyDown", ...params, text: key === "Enter" ? "\r" : undefined })
    await cdp("Input.dispatchKeyEvent", { type: "keyUp", ...params })
    await sleep(80)
  }

  async function upload(target, ...files) {
    await locate(target)
    const { result } = await cdp("Runtime.evaluate", {
      expression: `(${findInPage})(${JSON.stringify(target)})`,
    })
    await cdp("DOM.setFileInputFiles", {
      objectId: result.objectId, files: files.map((file) => resolve(file)),
    })
    await settle(250)
  }

  const waitForText = (text, timeout) =>
    until(() => run((value) => document.body.innerText.includes(value), text), `"${text}"`, timeout)

  /** One PNG of the whole page, including pages that scroll inside a panel. */
  async function screenshot(file, { fullPage = true } = {}) {
    // The Next.js development badge is not part of the app.
    await run(() => {
      const style = document.createElement("style")
      style.textContent = "nextjs-portal{display:none!important}"
      document.head.append(style)
    })
    if (fullPage) {
      await run("window.scrollTo(0, 0)")
      const needed = await run((viewport) => {
        const inner = [...document.querySelectorAll("main, main *, [class*=content]")]
          .filter((element) => /auto|scroll/.test(getComputedStyle(element).overflowY))
          .map((element) => element.scrollHeight - element.clientHeight)
        return Math.max(document.documentElement.scrollHeight, viewport + Math.max(0, ...inner))
      }, height)
      await resize(Math.min(needed, 12_000))
      await sleep(350)
      await settle(250)
    }
    // Chrome never starts lazy images in a background tab, and tabs run in parallel here.
    await run(() => {
      for (const image of document.images) image.loading = "eager"
    })
    await sleep(100)
    await settle(250)
    await run(async () => {
      const images = [...document.images].filter((image) => image.currentSrc)
      const painted = Promise.all(images.map((image) => image.decode().catch(() => {})))
      await Promise.race([painted, new Promise((done) => setTimeout(done, 5000))])
    })
    await sleep(150)
    const { data } = await cdp("Page.captureScreenshot", { format: "png" })
    if (fullPage) await resize(height)
    await writeFile(file, Buffer.from(data, "base64"))
    return file
  }

  return {
    problems, goto, run, until, settle, click, type, press, upload, waitForText, screenshot,
    close: () => send("Target.closeTarget", { targetId }),
  }
}

/**
 * Starts Chrome with a temporary profile that can only reach localhost.
 *
 *   const browser = await openBrowser()
 *   const owner = await browser.session({ as: "owner" })
 *   const page = await owner.page()
 *   await page.goto("/workspace/dashboard")
 *   await page.click("text=Report a lost item")
 *
 * Each session has its own cookies, so several people can be signed in at once.
 */
export async function openBrowser() {
  const profile = await mkdtemp(join(tmpdir(), "equista-demo-chrome-"))
  const child = spawn(
    chrome,
    [
      "--headless=new", "--disable-gpu", "--disable-background-networking", "--disable-sync",
      "--no-first-run", "--no-default-browser-check", "--hide-scrollbars",
      "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost",
      "--remote-debugging-pipe", "--user-data-dir=" + profile, "about:blank",
    ],
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"], windowsHide: true }
  )
  await once(child, "spawn")
  const connection = protocol(child)

  async function session({ as, width = 1440, height = 900, dark = false, locale } = {}) {
    const { browserContextId } = await connection.send("Target.createBrowserContext")
    const page = (options = {}) =>
      openPage(connection, browserContextId, { width, height, dark, ...options })
    if (locale)
      await connection.send("Storage.setCookies", {
        browserContextId,
        cookies: [{ name: "equista-locale", value: locale, url: DEMO_ORIGIN }],
      })
    if (as) {
      const account = demoAccounts[as]
      if (!account) throw new Error("Unknown account. Use one of: " + Object.keys(demoAccounts).join(", "))
      const tab = await page()
      await tab.goto("/workspace/sign-in")
      await tab.type("input[name=email]", account.email)
      await tab.type("input[name=password]", DEMO_PASSWORD)
      await tab.press("Enter")
      await tab.until(() => tab.run("location.pathname === '/workspace/dashboard'"), "the dashboard after sign-in")
      await tab.settle()
      await tab.close()
    }
    return {
      page,
      close: () => connection.send("Target.disposeBrowserContext", { browserContextId }),
    }
  }

  async function close() {
    const exited = once(child, "exit")
    await connection.send("Browser.close").catch(() => {})
    await Promise.race([exited, sleep(5000).then(() => child.kill())])
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {})
  }
  return { session, close }
}
