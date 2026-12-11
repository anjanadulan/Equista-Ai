import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"
import { resolveLocale } from "../lib/i18n/locale.ts"
import { freshDatabase } from "./db-fixture.mjs"

test("profile, cookie, browser languages, then English", () => {
  assert.equal(resolveLocale("si", "en", "ta-LK"), "si")
  assert.equal(resolveLocale(null, "ta", "si-LK"), "ta")
  assert.equal(
    resolveLocale("invalid", "bad", "en;q=0.3,ta-LK;q=0.8,si;q=0"),
    "ta"
  )
  assert.equal(resolveLocale(null, null, "si-LK,ta;q=0.9"), "si")
  assert.equal(resolveLocale(null, null, "en;q=0,ta;q=no,fr,si;q=0"), "en")
})

test("explicit locale updates only the active actor profile", async (t) => {
  const db = await freshDatabase()
  t.after(() => db.close())
  const actor = randomUUID()
  const other = randomUUID()
  await db.query(
    "INSERT INTO equista.profiles (id, display_name) VALUES ($1, 'Actor'), ($2, 'Other')",
    [actor, other]
  )
  const preference = async (id) =>
    (await db.query("SELECT locale FROM equista.profiles WHERE id = $1", [id]))
      .rows[0].locale
  const set = async (id, locale) =>
    (
      await db.query("SELECT equista.set_profile_locale($1, $2) AS saved", [
        id,
        locale,
      ])
    ).rows[0].saved
  assert.equal(await preference(actor), null)
  assert.equal(await set(actor, "si"), true)
  assert.equal(await preference(actor), "si")
  assert.equal(await preference(other), null)
  assert.equal(await set(actor, "fr"), false)
  assert.equal(await set(actor, null), false)
  assert.equal(await set(randomUUID(), "ta"), false)
  await db.query(
    "UPDATE equista.profiles SET deleted_at = now(), display_name = 'Deleted user' WHERE id = $1",
    [other]
  )
  assert.equal(await set(other, "ta"), false)
  await assert.rejects(
    db.query("UPDATE equista.profiles SET locale = 'fr' WHERE id = $1", [
      actor,
    ]),
    /profiles_locale_check/
  )
})
