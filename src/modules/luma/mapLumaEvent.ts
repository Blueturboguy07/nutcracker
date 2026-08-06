// Nutcracker Luma mapping core — src/modules/luma/mapLumaEvent.ts
//
// Both `fetchEvent` (the live api.lu.ma/url proxy path) and
// `parseEventHtmlPaste` (the __NEXT_DATA__ paste path) land on this one
// mapper. Luma exposes the same event data through two different casings
// depending on entry point:
//   - `GET https://api.lu.ma/url?url=<slug>` returns a flat, already-camelCase
//     document — see `seed/featured-event.json`, captured live from this
//     exact endpoint, for the authoritative shape (apiId, slug, startAt,
//     endAt, geo, hosts, featuredGuests, guestCount, ticketTypes, ...).
//   - The Next.js page's `__NEXT_DATA__` embeds the same event under
//     `props.pageProps.initialData.data`, but in the backend's raw
//     snake_case REST shape (`event.api_id`, `event.start_at`,
//     `event.geo_address_info`, `hosts`, `featured_guests`, `guest_count`,
//     `ticket_types`), with the event core nested under a `data.event` key.
//
// `mapLumaData` is deliberately tolerant of both: it looks for values under
// either casing and either nesting, so both entry points funnel through one
// well-tested mapping instead of two divergent, drift-prone ones. Anything
// genuinely missing degrades to an empty/zero default rather than throwing —
// only a missing apiId, name, or startAt makes the whole thing return null,
// since without those there is no event to show.

import type { LumaEvent, LumaHost, LumaGuest, LumaTicketType } from '../../lib/types'

type AnyRecord = Record<string, unknown>

function asRecord(value: unknown): AnyRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as AnyRecord) : {}
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

/** First value that is neither `undefined` nor `null`. */
function firstDefined<T>(...values: Array<T | undefined | null>): T | undefined {
  for (const value of values) {
    if (value !== undefined && value !== null) return value
  }
  return undefined
}

/**
 * Extracts a Luma event slug from a full URL (`https://luma.com/foo`,
 * `lu.ma/foo?ref=x`, with or without protocol/trailing slash) or passes a
 * bare slug straight through. Query strings and hash fragments are always
 * stripped. Returns '' if nothing slug-shaped is found.
 */
export function extractSlug(urlOrSlug: string): string {
  const trimmed = (urlOrSlug || '').trim()
  if (!trimmed) return ''

  const withoutHash = trimmed.split('#')[0] ?? ''
  const withoutQuery = withoutHash.split('?')[0] ?? ''
  if (!withoutQuery) return ''

  const looksLikeUrl = /^https?:\/\//i.test(withoutQuery) || /^(www\.)?(luma\.com|lu\.ma)\//i.test(withoutQuery)

  if (looksLikeUrl) {
    const withoutProtocol = withoutQuery.replace(/^https?:\/\//i, '')
    const segments = withoutProtocol.split('/').filter(Boolean)
    // segments[0] is the host (luma.com / lu.ma) — the slug is whatever's left.
    return segments.length > 1 ? segments[segments.length - 1] : ''
  }

  return withoutQuery.replace(/^\/+/, '').replace(/\/+$/, '')
}

function normalizeHost(input: unknown): LumaHost {
  const h = asRecord(input)
  return {
    name: asString(h.name),
    bio: asString(h.bio),
    avatarUrl: asString(firstDefined(h.avatarUrl, h.avatar_url)),
    linkedin: asString(firstDefined(h.linkedin, h.linkedinUrl, h.linkedin_url)),
  }
}

function normalizeGuest(input: unknown): LumaGuest {
  const g = asRecord(input)
  return {
    name: asString(g.name),
    avatarUrl: asString(firstDefined(g.avatarUrl, g.avatar_url)),
  }
}

function normalizeTicketType(input: unknown): LumaTicketType {
  const t = asRecord(input)
  return {
    name: asString(t.name),
    numGuests: asNumber(firstDefined(t.numGuests, t.num_guests)),
  }
}

/**
 * Maps a Luma event document (either casing/nesting described above) into
 * our stored `LumaEvent` shape. `input` is kept verbatim as `raw`.
 * `slugFallback` is used only if the document itself carries no url/slug.
 * Returns null if the document doesn't look like a real event.
 */
export function mapLumaData(input: unknown, slugFallback = ''): LumaEvent | null {
  const root = asRecord(input)
  // The NEXT_DATA paste shape nests event fields under `data.event`; the
  // flat api.lu.ma/url shape has them at the top level. Either way, hosts /
  // featuredGuests / guestCount / ticketTypes live alongside (not inside).
  const eventCore = asRecord(firstDefined(root.event, root))

  const apiId = asString(firstDefined(eventCore.apiId, eventCore.api_id))
  const name = asString(firstDefined(eventCore.name, root.name))
  const startAt = asString(firstDefined(eventCore.startAt, eventCore.start_at))
  if (!apiId || !name || !startAt) return null

  const endAt = asString(firstDefined(eventCore.endAt, eventCore.end_at))
  const timezone = asString(firstDefined(eventCore.timezone, root.timezone))

  const geo = asRecord(firstDefined(eventCore.geo, eventCore.geoAddressInfo, eventCore.geo_address_info, root.geo))
  const venue = asString(firstDefined(geo.shortAddress, geo.short_address, geo.address, geo.fullAddress, geo.full_address))
  const city = asString(firstDefined(geo.cityState, geo.city_state, geo.city))

  const urlField = asString(firstDefined(eventCore.url, root.url))
  const explicitSlug = asString(firstDefined(eventCore.slug, root.slug))
  const slug = explicitSlug || (urlField ? extractSlug(urlField) : '') || slugFallback

  const hosts = asArray(firstDefined(root.hosts, eventCore.hosts)).map(normalizeHost)
  const featuredGuests = asArray(
    firstDefined(root.featuredGuests, root.featured_guests, eventCore.featuredGuests, eventCore.featured_guests),
  ).map(normalizeGuest)
  const guestCount = asNumber(
    firstDefined(root.guestCount, root.guest_count, eventCore.guestCount, eventCore.guest_count),
  )
  const ticketTypes = asArray(
    firstDefined(root.ticketTypes, root.ticket_types, eventCore.ticketTypes, eventCore.ticket_types),
  ).map(normalizeTicketType)

  return {
    apiId,
    slug,
    name,
    startAt,
    endAt,
    timezone,
    venue,
    city,
    hosts,
    featuredGuests,
    guestCount,
    ticketTypes,
    raw: input,
    fetchedAt: new Date().toISOString(),
  }
}
