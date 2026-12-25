import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"

import { createTranslator } from "../lib/i18n/messages.ts"
import { inboxCopy } from "../lib/i18n/notifications.ts"

const locales = ["en", "si", "ta"]
const flatten = (tree, prefix = "") =>
  Object.fromEntries(
    Object.entries(tree).flatMap(([key, value]) =>
      typeof value === "string"
        ? [[prefix + key, value]]
        : Object.entries(flatten(value, prefix + key + "."))
    )
  )
const params = (value) => [...new Set(value.match(/\{\w+\}/g) ?? [])].sort()

test("all dictionaries have the same nonblank keys and placeholders", async () => {
  const [english, ...translations] = await Promise.all(
    locales.map(async (locale) =>
      flatten(
        JSON.parse(
          await readFile(
            new URL(`../lib/i18n/messages/${locale}.json`, import.meta.url),
            "utf8"
          )
        )
      )
    )
  )
  for (const [index, dictionary] of [english, ...translations].entries()) {
    const locale = locales[index]
    assert.deepEqual(
      Object.keys(dictionary).sort(),
      Object.keys(english).sort(),
      locale
    )
    for (const [key, value] of Object.entries(dictionary)) {
      assert.ok(value.trim(), `${locale}: ${key}`)
      assert.deepEqual(params(value), params(english[key]), `${locale}: ${key}`)
    }
  }
})

test("translator interpolates values and selects a plural", () => {
  const { t } = createTranslator("en")
  assert.equal(t("nav.inboxUnread", { count: 1 }), "Inbox, 1 unread")
  assert.equal(t("nav.inboxUnread", { count: 2500 }), "Inbox, 2,500 unread")
  assert.equal(t("inbox.unreadAlertCount", { count: 1 }), "1 new message")
  assert.equal(t("inbox.unreadAlertCount", { count: 3 }), "3 new messages")
})

test("known inbox events use UI copy and report titles stay as stored", () => {
  const translator = createTranslator("ta")
  const item = {
    title: "My red notebook",
    body: "Stored body",
    href: null,
    preset: null,
  }
  assert.deepEqual(inboxCopy(translator, { ...item, kind: "custom" }), {
    title: item.title,
    body: item.body,
    action: translator.t("inbox.open"),
  })
  assert.deepEqual(inboxCopy(translator, { ...item, kind: "match" }), {
    title: item.title,
    body: translator.t("inbox.events.possibleMatch"),
    action: translator.t("inbox.openSuggestion"),
  })
  assert.equal(
    inboxCopy(translator, { ...item, kind: "claim_approved" }).title,
    translator.t("inbox.events.claimApproved.title")
  )
  assert.equal(
    inboxCopy(translator, {
      ...item,
      kind: "claim_submitted",
      href: "/workspace/review/123",
    }).title,
    translator.t("inbox.events.reviewClaim.title")
  )
})
