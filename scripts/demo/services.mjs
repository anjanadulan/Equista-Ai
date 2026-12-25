import { createAuthService } from "./auth-service.mjs"
import { createBlobService } from "./blob-service.mjs"
import { createDatabase, createSqlService } from "./database.mjs"
import { demoSecrets } from "./environment.mjs"
import { AUTH_HOST, JINA_HOST, RESEND_HOST, SQL_HOST } from "./hosts.mjs"
import { createEmailService, createEmbeddingService } from "./model-services.mjs"
import { renderPhotos } from "./photos.mjs"
import { seedDemo } from "./seed.mjs"

/**
 * The database and every provider stand-in, without any network. `services` maps a host
 * name to a request handler; `request` is a `fetch` that calls those handlers directly.
 */
export async function createDemoServices({ onCode, onEmail = () => {} } = {}) {
  const secrets = demoSecrets()
  const [{ db, migrations }, photos] = await Promise.all([createDatabase(), renderPhotos()])
  const auth = createAuthService(db, { onCode })
  const blob = createBlobService(secrets.BLOB_READ_WRITE_TOKEN)
  const services = {
    [SQL_HOST]: createSqlService(db, secrets.DATABASE_URL),
    [AUTH_HOST]: auth.handle,
    ...blob.services,
    [JINA_HOST]: await createEmbeddingService(Object.values(photos)),
    [RESEND_HOST]: createEmailService(onEmail),
  }

  async function request(input, init) {
    const incoming = new Request(input, init)
    const service = services[new URL(incoming.url).host]
    if (!service) throw new Error("No demo stand-in for " + incoming.url)
    return service(incoming)
  }

  const seeded = await seedDemo({
    db,
    secrets,
    photos,
    request,
    createUser: auth.createUser,
    storePhoto: (key, body) => blob.store(key, body, "image/webp"),
  })
  return { db, migrations, secrets, services, request, photos, seeded }
}
