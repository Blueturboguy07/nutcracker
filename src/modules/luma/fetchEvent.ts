// Nutcracker live Luma fetch — src/modules/luma/fetchEvent.ts
//
// Hits our own `/api/luma?slug=` proxy (see `api/luma.ts` at the repo
// root) rather than `api.lu.ma` directly, because Luma sends no CORS
// headers on that endpoint. Any failure — bad slug, network error, non-2xx,
// unparsable JSON, or a document that doesn't map to a real event —
// resolves to `null` so the UI can fall back to the baked-in snapshot or
// the guest/event paste flow. This function never throws.
//
// Dev-server note (out of scope for this module — vite.config.ts belongs to
// the scaffold/Wire agent): `vite dev` alone won't serve `/api/luma`. Either
// add a Vite proxy for `/api` to a local `vercel dev` instance, or just run
// `vercel dev` in place of `vite dev` locally, which serves `api/*` for
// free. In a static deploy (GitHub Pages) with no serverless function
// available, the fetch below 404s and this correctly returns null.

import type { LumaEvent } from '../../lib/types'
import { extractSlug, mapLumaData } from './mapLumaEvent'

export async function fetchEvent(urlOrSlug: string): Promise<LumaEvent | null> {
  const slug = extractSlug(urlOrSlug)
  if (!slug) return null

  try {
    const res = await fetch(`/api/luma?slug=${encodeURIComponent(slug)}`)
    if (!res.ok) return null

    const json: unknown = await res.json()
    return mapLumaData(json, slug)
  } catch {
    return null
  }
}
