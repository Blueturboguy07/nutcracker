// Nutcracker graph module — bridges.ts
// Match event guest names against the user's own graph and pooled graphs to
// find warm paths into a room. Pure, no React/Dexie.

import type { Bridge, Contact } from '../../lib/types'
import { normalizeCompany, normalizeName } from './normalize'

/**
 * An event guest as pasted (a bare name) or, when the caller has richer
 * event data (e.g. a featured-guest list with a listed company), an
 * enriched guest. This *widens* the LAW `bridges(names: string[], ...)`
 * signature from PLAN.md — a plain `string[]` remains perfectly valid here
 * since `string` is one arm of `GuestInput`, so existing/expected call
 * sites are unaffected. Not in `lib/types.ts`; noted here for Wire to
 * promote if the Event screen wants it.
 */
export type EnrichedGuest = { name: string; company?: string }
export type GuestInput = string | EnrichedGuest

function guestName(input: GuestInput): string {
  return typeof input === 'string' ? input : input.name
}

function guestCompany(input: GuestInput): string | undefined {
  return typeof input === 'string' ? undefined : input.company
}

/**
 * For each guest: an exact normalized-name hit in the user's own contacts is
 * a `'1st'`-degree bridge; an exact normalized-name hit in a pooled contact
 * is a `'2nd'`-degree bridge (the reason names the pool owner as the intro
 * path — see PLAN.md's graph-pooling mechanism). A bare name alone carries
 * no company signal, so company-overlap can't be inferred for it — those
 * guests are skipped rather than guessed at. Enriched guests that carry a
 * `company` and don't name-match get one more chance: overlap between that
 * company (normalized) and the user's own contacts' companies is a
 * `'warm'` bridge. Guests with no match at all are omitted from the result
 * — `Bridge.degree` has no "no match" state, so this keeps the return type
 * exact per PLAN.md.
 */
export function bridges(names: GuestInput[], allContacts: Contact[]): Bridge[] {
  const mine = allContacts.filter((c) => c.owner === 'me')
  const pooled = allContacts.filter((c) => c.owner !== 'me')

  const results: Bridge[] = []

  for (const input of names) {
    const rawName = guestName(input)
    const normName = normalizeName(rawName)
    if (!normName) continue

    const mineHit = mine.find((c) => normalizeName(c.fullName) === normName)
    if (mineHit) {
      results.push({
        name: rawName,
        degree: '1st',
        contact: mineHit,
        reason: `${rawName} is already in your network.`,
      })
      continue
    }

    const poolHit = pooled.find((c) => normalizeName(c.fullName) === normName)
    if (poolHit) {
      results.push({
        name: rawName,
        degree: '2nd',
        contact: poolHit,
        reason: `${rawName} is in ${poolHit.owner}'s pooled network — ask for an intro.`,
      })
      continue
    }

    const company = guestCompany(input)
    if (!company) continue // bare name, no name hit: not inferable, skip

    const normCompany = normalizeCompany(company)
    if (!normCompany) continue

    const mutuals = mine.filter((c) => normalizeCompany(c.company) === normCompany)
    if (mutuals.length === 0) continue // no overlap either: skip

    const mutualNames = mutuals.map((m) => m.fullName).join(', ')
    results.push({
      name: rawName,
      degree: 'warm',
      contact: mutuals[0],
      reason: `${rawName} works at ${company}, same as ${mutualNames} in your network — a warm path in.`,
    })
  }

  return results
}
