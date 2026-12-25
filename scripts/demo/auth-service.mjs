import { randomBytes, randomInt, randomUUID, scryptSync, timingSafeEqual } from "node:crypto"

const SESSION_COOKIE = "__Secure-neon-auth.session_token"
const SESSION_SECONDS = 7 * 24 * 60 * 60

function hashPassword(password, salt = randomBytes(16)) {
  return { salt, hash: scryptSync(password, salt, 32) }
}

/**
 * Local stand-in for the Neon Auth (Better Auth) endpoints that the app calls.
 * Users live in neon_auth."user" like in production; passwords, sessions and codes stay
 * in memory. Verification codes are passed to `onCode` instead of being emailed.
 */
export function createAuthService(db, { onCode = () => {} } = {}) {
  const passwords = new Map()
  const sessions = new Map()
  const codes = new Map()

  const failure = (status, code, message) => Response.json({ code, message }, { status })
  const cookie = (value, maxAge) => ({
    "set-cookie": `${SESSION_COOKIE}=${value}; Max-Age=${maxAge}; Path=/; HttpOnly; Secure; SameSite=Lax`,
  })
  const normalize = (email) => String(email ?? "").trim().toLowerCase()

  async function findUser(column, value) {
    const { rows } = await db.query(
      `SELECT id, name, email, "emailVerified", image, "createdAt", "updatedAt"
       FROM neon_auth."user" WHERE ${column === "id" ? "id" : "email"} = $1`,
      [value]
    )
    return rows[0]
  }

  async function createUser({ email, name, password, emailVerified = false, createdAt = new Date() }) {
    const { rows } = await db.query(
      `INSERT INTO neon_auth."user" (name, email, "emailVerified", "createdAt")
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [name, normalize(email), emailVerified, createdAt]
    )
    passwords.set(rows[0].id, hashPassword(password))
    return rows[0].id
  }

  function readSession(request) {
    const token = new RegExp(SESSION_COOKIE.replaceAll(".", "\\.") + "=([^;\\s]+)").exec(
      request.headers.get("cookie") ?? ""
    )?.[1]
    const session = sessions.get(token)
    if (!session) return null
    if (session.expiresAt > new Date()) return session
    sessions.delete(token)
    return null
  }

  function sendCode(email) {
    const code = String(randomInt(1_000_000)).padStart(6, "0")
    codes.set(email, { code, expires: Date.now() + 10 * 60_000 })
    onCode(email, code)
  }

  const routes = {
    async "POST sign-in/email"(_request, { email, password }) {
      const user = await findUser("email", normalize(email))
      const stored = user && passwords.get(user.id)
      const valid =
        stored &&
        timingSafeEqual(stored.hash, hashPassword(String(password ?? ""), stored.salt).hash)
      if (!valid)
        return failure(401, "INVALID_EMAIL_OR_PASSWORD", "Invalid email or password")
      if (!user.emailVerified) return failure(403, "EMAIL_NOT_VERIFIED", "Email not verified")
      const token = randomBytes(24).toString("base64url")
      const now = new Date()
      sessions.set(token, {
        id: randomUUID(),
        token,
        userId: user.id,
        createdAt: now,
        updatedAt: now,
        expiresAt: new Date(now.getTime() + SESSION_SECONDS * 1000),
      })
      return Response.json(
        { redirect: false, token, user },
        { headers: cookie(token, SESSION_SECONDS) }
      )
    },
    async "GET get-session"(request) {
      const session = readSession(request)
      const user = session && (await findUser("id", session.userId))
      return Response.json(user ? { session, user } : null)
    },
    async "POST sign-out"(request) {
      const session = readSession(request)
      if (session) sessions.delete(session.token)
      return Response.json({ success: true }, { headers: cookie("", 0) })
    },
    async "POST sign-up/email"(_request, { email, name, password }) {
      const address = normalize(email)
      if (await findUser("email", address))
        return failure(422, "USER_ALREADY_EXISTS", "User already exists")
      if (String(password ?? "").length < 8)
        return failure(400, "PASSWORD_TOO_SHORT", "Password too short")
      const id = await createUser({ email: address, name: String(name ?? ""), password })
      sendCode(address)
      return Response.json({ token: null, user: await findUser("id", id) })
    },
    async "POST email-otp/send-verification-otp"(_request, { email }) {
      const user = await findUser("email", normalize(email))
      if (user && !user.emailVerified) sendCode(user.email)
      return Response.json({ success: true })
    },
    async "POST email-otp/verify-email"(_request, { email, otp }) {
      const address = normalize(email)
      const saved = codes.get(address)
      if (!saved || saved.code !== otp || saved.expires < Date.now())
        return failure(400, "INVALID_OTP", "Invalid OTP")
      codes.delete(address)
      await db.query(
        `UPDATE neon_auth."user" SET "emailVerified" = true, "updatedAt" = now() WHERE email = $1`,
        [address]
      )
      return Response.json({ status: true, token: null, user: await findUser("email", address) })
    },
    async "POST delete-user"(request) {
      const session = readSession(request)
      if (!session) return failure(401, "UNAUTHORIZED", "Unauthorized")
      await db.query(`DELETE FROM neon_auth."user" WHERE id = $1`, [session.userId])
      passwords.delete(session.userId)
      for (const [token, { userId }] of sessions)
        if (userId === session.userId) sessions.delete(token)
      return Response.json({ success: true, message: "User deleted" }, { headers: cookie("", 0) })
    },
  }

  async function handle(request) {
    const path = new URL(request.url).pathname.replace(/^.*\/auth\//, "")
    const route = routes[request.method + " " + path]
    if (!route) return failure(404, "NOT_FOUND", "Not part of the demo: " + path)
    const text = request.method === "POST" ? await request.text() : ""
    return route(request, text ? JSON.parse(text) : {})
  }

  return { handle, createUser }
}
