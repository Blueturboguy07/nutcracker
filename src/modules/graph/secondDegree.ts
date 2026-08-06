// Nutcracker graph module — secondDegree.ts
// Contacts present in a pooled graph but not in the user's own, each with a
// named intro path. Pure, no React/Dexie.

import type { Contact, SecondDegreeCandidate } from '../../lib/types'
import {
  buildMineIdentityIndex,
  contactIdentityKey,
  isKnownContact,
  normalizeCompany,
  normalizeName,
} from './normalize'

/** The synthetic "Contact-like" via-hop representing a pool owner (an intro path step, not a real row). */
function poolOwnerAsContact(ownerName: string): Contact {
  const parts = ownerName.trim().split(/\s+/).filter(Boolean)
  const [firstName, ...rest] = parts.length > 0 ? parts : [ownerName]

  return {
    fullName: ownerName,
    firstName: firstName ?? ownerName,
    lastName: rest.join(' '),
    company: '',
    position: '',
    linkedinUrl: '',
    email: '',
    connectedOn: '',
    owner: ownerName,
    source: 'manual',
    tags: ['pool-owner'],
    notes: '',
    createdAt: new Date(0).toISOString(),
  }
}

/** My own contacts whose normalized company matches the candidate's — the "you both know X" mutuals. */
function findSharedCompanyMutuals(candidate: Contact, mine: Contact[]): Contact[] {
  const company = normalizeCompany(candidate.company)
  if (!company) return []
  return mine.filter((c) => normalizeCompany(c.company) === company)
}

function buildReason(candidate: Contact, ownerNames: string[], mutuals: Contact[]): string {
  const owners = ownerNames.length > 0 ? ownerNames.join(' and ') : 'a pooled'
  const base = `${candidate.fullName} is in ${owners}'s network`

  if (mutuals.length === 0) return `${base}.`

  const mutualNames = mutuals.map((m) => m.fullName).join(', ')
  const company = candidate.company || 'the same company'
  return `${base}, and shares ${company} with ${mutualNames} in your network.`
}

interface Accumulator {
  contact: Contact
  ownerNames: Set<string>
  mutuals: Map<string, Contact>
}

/**
 * Contacts present in `pooled` but not in `mine` (deduped by normalized
 * linkedinUrl, else normalized fullName+company — see `normalize.ts`).
 * Each candidate carries a named intro path in `via`: the pool owner(s) who
 * have this person, represented as a Contact-like `{fullName: owner, ...}`,
 * plus any of the user's own contacts that share a normalized company with
 * the candidate. The same real person appearing across multiple pools is
 * merged into a single candidate with a combined `via`.
 */
export function secondDegree(mine: Contact[], pooled: Contact[]): SecondDegreeCandidate[] {
  const mineIndex = buildMineIdentityIndex(mine)
  const byIdentity = new Map<string, Accumulator>()
  const order: string[] = []

  for (const candidate of pooled) {
    if (!normalizeName(candidate.fullName)) continue // no identity to key on
    if (isKnownContact(candidate, mineIndex)) continue // already in my own graph

    const key = contactIdentityKey(candidate)
    const mutuals = findSharedCompanyMutuals(candidate, mine)

    let acc = byIdentity.get(key)
    if (!acc) {
      acc = { contact: candidate, ownerNames: new Set(), mutuals: new Map() }
      byIdentity.set(key, acc)
      order.push(key)
    }

    if (candidate.owner) acc.ownerNames.add(candidate.owner)
    for (const mutual of mutuals) {
      acc.mutuals.set(contactIdentityKey(mutual), mutual)
    }
  }

  return order.map((key) => {
    // Safe: every key in `order` was just set on `byIdentity` above.
    const acc = byIdentity.get(key) as Accumulator
    const ownerNames = Array.from(acc.ownerNames)
    const mutuals = Array.from(acc.mutuals.values())
    const via = [...ownerNames.map(poolOwnerAsContact), ...mutuals]

    return {
      contact: acc.contact,
      via,
      reason: buildReason(acc.contact, ownerNames, mutuals),
    }
  })
}
