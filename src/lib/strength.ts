// Nutcracker relationship-strength scoring — src/lib/strength.ts
// Pure functions, no I/O. `strengthScore` combines recency, seniority, and
// tags into a single number used by Coffee Radar and the People list.

import type { Contact } from './types'

const DAY_MS = 24 * 60 * 60 * 1000

/** Below this many days since last contact, recency is considered "fresh". */
const RECENCY_FULL_DAYS = 30
/** Beyond this many days since last contact, recency bottoms out. */
const RECENCY_FLOOR_DAYS = 365

const SENIORITY_KEYWORDS: Array<{ pattern: RegExp; boost: number }> = [
  { pattern: /\b(founder|co-?founder|ceo|owner)\b/i, boost: 1.5 },
  { pattern: /\b(cto|cfo|coo|cmo|chief|president|partner|gp|general partner)\b/i, boost: 1.4 },
  { pattern: /\b(vp|vice president|head of)\b/i, boost: 1.3 },
  { pattern: /\b(director|principal|lead)\b/i, boost: 1.2 },
  { pattern: /\b(senior|sr\.?)\b/i, boost: 1.1 },
]

const PRIORITY_TAGS = new Set(['priority', 'mentor', 'investor', 'close'])

/**
 * How "warm" a contact is right now based on how recently they connected
 * and/or were last touched, on a 0.1–1.0 scale. Fresher = higher.
 */
export function recencyFactor(connectedOn: string, lastTouch?: string | null, now: Date = new Date()): number {
  const reference = lastTouch || connectedOn
  if (!reference) return 0.5

  const referenceDate = new Date(reference)
  if (Number.isNaN(referenceDate.getTime())) return 0.5

  const daysSince = Math.max(0, (now.getTime() - referenceDate.getTime()) / DAY_MS)

  if (daysSince <= RECENCY_FULL_DAYS) return 1
  if (daysSince >= RECENCY_FLOOR_DAYS) return 0.1

  const span = RECENCY_FLOOR_DAYS - RECENCY_FULL_DAYS
  const progress = (daysSince - RECENCY_FULL_DAYS) / span
  return 1 - progress * 0.9
}

/** Seniority in the given position/title gives a small multiplicative boost. */
export function seniorityBoost(position: string): number {
  if (!position) return 1
  const hit = SENIORITY_KEYWORDS.find(({ pattern }) => pattern.test(position))
  return hit ? hit.boost : 1
}

/** Tags like "priority"/"mentor"/"investor" give a small multiplicative boost. */
export function tagBoost(tags: string[]): number {
  if (!tags || tags.length === 0) return 1
  const hasPriority = tags.some((tag) => PRIORITY_TAGS.has(tag.toLowerCase()))
  return hasPriority ? 1.25 : 1
}

/** Combined strength score for a contact. Higher = stronger/more valuable tie. */
export function strengthScore(contact: Pick<Contact, 'connectedOn' | 'lastTouch' | 'position' | 'tags'>): number {
  return (
    recencyFactor(contact.connectedOn, contact.lastTouch) *
    seniorityBoost(contact.position) *
    tagBoost(contact.tags)
  )
}

/** A strength score at/above this line counts as a "strong" tie for dormancy purposes. */
export const DORMANT_STRENGTH_THRESHOLD = 0.55
/** A tie is only "dormant" if untouched for at least this many days. */
export const DORMANT_DAYS = 90

/**
 * A contact is dormant when nobody has logged a touch in over DORMANT_DAYS
 * days AND the strength score is still at/above the threshold. Because
 * `strengthScore` itself decays with time-since-touch, this naturally
 * selects ties that have gone quiet-but-not-ice-cold — recently-strong
 * relationships worth reviving, not people written off long ago.
 */
export function isDormant(
  contact: Pick<Contact, 'connectedOn' | 'lastTouch' | 'position' | 'tags'>,
  now: Date = new Date(),
): boolean {
  const reference = contact.lastTouch || contact.connectedOn
  if (!reference) return false
  const referenceDate = new Date(reference)
  if (Number.isNaN(referenceDate.getTime())) return false

  const daysSince = (now.getTime() - referenceDate.getTime()) / DAY_MS
  if (daysSince <= DORMANT_DAYS) return false

  return strengthScore(contact) >= DORMANT_STRENGTH_THRESHOLD
}
