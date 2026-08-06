// Nutcracker Luma proxy — api/luma.ts
//
// The ONLY server-side code in Nutcracker (see PLAN.md decision #2 — no
// backend, no accounts, no telemetry). This proxies exactly one thing:
// Luma's *public* event JSON, because `api.lu.ma` sends no CORS headers and
// the browser can't call it directly. No user data ever passes through
// here — the only input is a public event slug.
//
// GET /api/luma?slug=<event-slug>
//   -> 200 passthrough of https://api.lu.ma/url?url=<slug>'s JSON body
//   -> 400 if slug is missing/malformed
//   -> 405 for any non-GET method
//   -> 502 if Luma's API itself errors: non-2xx response, or a
//      malformed/non-JSON body on an otherwise-200 response (this is NOT a
//      timeout and must never be reported as one — a client or monitoring
//      system keying off status code needs 502 vs 504 to mean different
//      things)
//   -> 504 on our own 10s timeout, or any other fetch-level failure
//      reaching Luma at all (e.g. network error)
//
// Written against the Fetch API (Request in, Response out) rather than the
// Node (req, res) signature, so it needs no @vercel/node type dependency —
// Vercel's Node.js runtime supports this signature natively, and Node 18+
// (this repo targets Node 24) provides fetch/Request/Response/AbortController
// as globals with no imports required.
//
// Local dev note: `vite dev` does not serve this file — either run
// `vercel dev` locally (serves /api/* for free) or add a Vite dev-server
// proxy for `/api/luma` to a local `vercel dev` instance. vite.config.ts is
// out of scope for this module (owned by the scaffold/Wire agent). On a
// static-only deploy (e.g. GitHub Pages) with no serverless function
// available, `fetchEvent` in src/modules/luma simply gets a failed fetch and
// resolves to null, and the UI falls back to the baked-in snapshot or the
// paste flow — that fallback is not optional, it's the whole point of this
// proxy being "nice to have, not load-bearing".

/** Same charset Luma itself uses for slugs — lowercase/uppercase letters, digits, hyphens. */
const SLUG_PATTERN = /^[a-z0-9-]+$/i

const LUMA_API_BASE = 'https://api.lu.ma/url?url='
const TIMEOUT_MS = 10_000

function jsonResponse(body: unknown, status: number, cacheControl: string): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'cache-control': cacheControl,
    },
  })
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'GET') {
    return jsonResponse({ error: 'method not allowed' }, 405, 'no-store')
  }

  let slug = ''
  try {
    slug = new URL(request.url).searchParams.get('slug') ?? ''
  } catch {
    return jsonResponse({ error: 'invalid request url' }, 400, 'no-store')
  }

  if (!slug || !SLUG_PATTERN.test(slug)) {
    return jsonResponse({ error: 'invalid slug' }, 400, 'no-store')
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS)

  // The fetch itself and the JSON parse are handled in separate try/catches
  // so that a malformed/non-JSON 200 body from Luma (not a timeout, not a
  // fetch-level failure) is never misreported as one. Fetch-level failures
  // (including a real AbortError timeout) keep the existing 504 status —
  // that part of the contract is unchanged.
  let upstream: Response
  try {
    upstream = await fetch(`${LUMA_API_BASE}${encodeURIComponent(slug)}`, {
      signal: controller.signal,
      headers: { accept: 'application/json' },
    })
  } catch (err) {
    const timedOut = err instanceof Error && err.name === 'AbortError'
    const message = timedOut ? 'luma upstream timed out' : err instanceof Error ? err.message : 'fetch failed'
    return jsonResponse({ error: message }, 504, 'no-store')
  } finally {
    clearTimeout(timeout)
  }

  if (!upstream.ok) {
    return jsonResponse({ error: `luma upstream responded ${upstream.status}` }, 502, 'no-store')
  }

  try {
    const body: unknown = await upstream.json()
    // Passthrough JSON, cached at the edge for 5 minutes — public event data
    // changes slowly and this is the only load-bearing perf lever we have
    // on a proxy with no database of its own.
    return jsonResponse(body, 200, 's-maxage=300, stale-while-revalidate')
  } catch (err) {
    const message = err instanceof Error ? err.message : 'invalid JSON from upstream'
    return jsonResponse({ error: `luma upstream returned malformed JSON: ${message}` }, 502, 'no-store')
  }
}
