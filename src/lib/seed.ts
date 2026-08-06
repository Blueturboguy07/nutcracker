// Nutcracker featured-event seeding — src/lib/seed.ts
// Bakes in the featured Luma event snapshot (seed/featured-event.json) so
// the app works fully offline for tonight's demo event, with zero network
// calls required. Only inserts on first run — never clobbers a fresher
// snapshot fetched live by src/modules/luma.

import featuredEventSnapshot from '../../seed/featured-event.json'
import { db } from './db'
import type { LumaEvent } from './types'

type FeaturedEventSnapshot = typeof featuredEventSnapshot

function toLumaEvent(raw: FeaturedEventSnapshot): LumaEvent {
  return {
    apiId: raw.apiId,
    slug: raw.slug,
    name: raw.name,
    startAt: raw.startAt,
    endAt: raw.endAt,
    timezone: raw.timezone,
    venue: raw.geo.short_address || raw.geo.address || raw.geo.full_address || '',
    city: raw.geo.city_state || raw.geo.city || '',
    hosts: raw.hosts,
    featuredGuests: raw.featuredGuests,
    guestCount: raw.guestCount,
    ticketTypes: raw.ticketTypes,
    raw,
    fetchedAt: raw.fetchedAt,
  }
}

/**
 * Upserts the baked-in featured event into the `events` table the first
 * time the app runs (i.e. only if no row with that apiId exists yet).
 * Safe to call on every app boot.
 */
export async function seedFeaturedEvent(): Promise<void> {
  const existing = await db.events.get(featuredEventSnapshot.apiId)
  if (existing) return
  await db.events.put(toLumaEvent(featuredEventSnapshot))
}

/** apiId of the baked-in featured event, for use as the default activeEventId. */
export const FEATURED_EVENT_ID = featuredEventSnapshot.apiId
