// A fixed relative prefix keeps the redirect same-origin. URL's encoded path and
// search stay intact, including nested report IDs and old sign-in return links.
export function legacyWorkspaceRedirect(request: Request): Response {
  if (request.method !== "GET" && request.method !== "HEAD")
    return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } })
  const { pathname, search } = new URL(request.url)
  if (pathname !== "/demo" && !pathname.startsWith("/demo/"))
    return new Response(null, { status: 404 })
  return new Response(null, {
    status: 308,
    headers: { Location: "/workspace" + pathname.slice(5) + search, "Cache-Control": "private, no-store" },
  })
}
