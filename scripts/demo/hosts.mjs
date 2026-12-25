// Host names the app talks to in the demo. The ones we choose end in ".invalid", a
// reserved domain that never resolves, so a missing guard fails instead of going online.
export const DEMO_PORT = 3100
export const DEMO_ORIGIN = "http://localhost:" + DEMO_PORT

export const DATABASE_HOST = "demo-db.equista.invalid"
/** @neondatabase/serverless swaps the first label for "api". */
export const SQL_HOST = "api.equista.invalid"
export const AUTH_HOST = "demo-auth.equista.invalid"
export const BLOB_STORE = "equistademo"
export const BLOB_HOST = BLOB_STORE + ".private.blob.vercel-storage.com"
export const BLOB_API_HOST = "vercel.com"
export const JINA_HOST = "api.jina.ai"
export const RESEND_HOST = "api.resend.com"

/** The one real provider, and only with the user's own key in EQUISTA_DEMO_OPENAI_API_KEY. */
export const OPENAI_HOST = "api.openai.com"

/** Every host the network guard redirects to the local gateway. */
export const GATEWAY_HOSTS = [
  SQL_HOST,
  AUTH_HOST,
  BLOB_HOST,
  BLOB_API_HOST,
  JINA_HOST,
  RESEND_HOST,
]

/** Public font files used by next/font. Turbopack downloads them outside Node. */
export const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"]
