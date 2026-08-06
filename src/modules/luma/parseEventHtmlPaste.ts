// Nutcracker event-page paste parser — src/modules/luma/parseEventHtmlPaste.ts
//
// Fallback path for when `/api/luma` isn't reachable (static deploy, offline,
// Luma downtime): the user pastes the full HTML of a Luma event page (e.g.
// via "Save Page" / view-source / copy from devtools) and we pull the
// event out of Next.js's embedded `__NEXT_DATA__` script tag, which carries
// the same data the page was server-rendered with at
// `props.pageProps.initialData.data`.

import type { LumaEvent } from '../../lib/types'
import { mapLumaData } from './mapLumaEvent'

/** Pulls the raw JSON text out of `<script id="__NEXT_DATA__">...</script>`. */
function extractNextDataJson(html: string): string | null {
  if (typeof DOMParser !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(html, 'text/html')
      const script = doc.getElementById('__NEXT_DATA__')
      if (script?.textContent?.trim()) return script.textContent
    } catch {
      // Fall through to the regex path below.
    }
  }

  // Regex fallback covers non-DOM environments and partial/malformed pastes
  // (e.g. just the <script> tag with no surrounding <html>/<body>).
  const match = html.match(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i)
  return match ? match[1] : null
}

export function parseEventHtmlPaste(html: string): LumaEvent | null {
  if (!html || !html.trim()) return null

  const json = extractNextDataJson(html)
  if (!json) return null

  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    return null
  }

  if (parsed === null || typeof parsed !== 'object') return null
  const root = parsed as Record<string, unknown>
  const props = (root.props ?? {}) as Record<string, unknown>
  const pageProps = (props.pageProps ?? {}) as Record<string, unknown>
  const initialData = (pageProps.initialData ?? {}) as Record<string, unknown>
  const data = initialData.data

  if (data === undefined || data === null) return null
  return mapLumaData(data)
}
