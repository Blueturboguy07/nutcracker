// Nutcracker graph module — normalize.ts
// Pure string/identity helpers shared by secondDegree/bridges/coffeeRadar.
// No React, no Dexie: arrays and strings in, values out.

import type { Contact } from '../../lib/types'

/** Titles/prefixes stripped during name normalization (case-insensitive, matched as whole tokens). */
const HONORIFIC_PREFIXES = new Set([
  'mr', 'mrs', 'ms', 'mx', 'miss', 'dr', 'prof', 'professor', 'sir', 'dame', 'rev', 'fr', 'capt', 'coach',
])

/** Suffixes/credentials stripped during name normalization (case-insensitive, matched as whole tokens). */
const HONORIFIC_SUFFIXES = new Set([
  'jr', 'sr', 'ii', 'iii', 'iv', 'v', 'phd', 'md', 'esq', 'mba', 'cfa', 'cpa', 'jd',
])

/** Legal-entity suffixes stripped during company normalization (long forms included). */
const COMPANY_SUFFIX_RE = /\b(inc|incorporated|llc|ltd|limited|corp|corporation)\b\.?/gi

/**
 * Normalizes a person's display name for identity matching: lowercases,
 * strips accents/diacritics, drops emoji/symbols/digits, drops a trailing
 * credential list after a comma ("John Doe, MBA"), drops honorific
 * prefixes/suffixes ("Dr.", "Jr."), and drops bare middle initials
 * (single-letter tokens). Collapses whitespace.
 *
 * "Dr. Jane Q. Public, MBA 👍" and "jane public" both normalize to "jane public".
 */
export function normalizeName(rawName: string | undefined | null): string {
  if (!rawName) return ''

  // A credential list only ever trails a comma in real contact data, so the
  // first comma segment is the authoritative name.
  const beforeComma = rawName.split(',')[0] ?? rawName

  const stripped = beforeComma
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '') // combining diacritical marks
    .replace(/\(.*?\)/g, ' ') // parenthetical asides, e.g. "(She/Her)"
    .replace(/[^a-zA-Z\s'-]/g, ' ') // emoji, punctuation, digits — everything not name-shaped

  const tokens = stripped
    .toLowerCase()
    .split(/\s+/)
    .map((token) => token.replace(/^['-]+|['-]+$/g, ''))
    .filter(Boolean)

  const cleaned = tokens.filter((token, idx) => {
    // A "middle" initial is, by definition, interior — not the first or last
    // token. Dropping single-letter tokens unconditionally would also eat a
    // genuine (if unusual) single-letter first or last name.
    const isInterior = idx > 0 && idx < tokens.length - 1
    if (isInterior && token.length === 1) return false
    if (HONORIFIC_PREFIXES.has(token) || HONORIFIC_SUFFIXES.has(token)) return false
    return true
  })

  return cleaned.join(' ').trim()
}

/**
 * Normalizes a company/org name for identity + overlap matching: lowercases,
 * strips accents, strips Inc/LLC/Ltd/Corp (and their long forms) as legal
 * suffixes, strips remaining punctuation, collapses whitespace.
 */
export function normalizeCompany(rawCompany: string | undefined | null): string {
  if (!rawCompany) return ''

  let company = rawCompany
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[.,]/g, '') // so "Inc." / "Corp," match the bare-word suffix regex below

  company = company.replace(COMPANY_SUFFIX_RE, ' ')
  company = company.replace(/[^a-z0-9\s]/g, ' ') // remaining punctuation (&, /, -, ...)
  company = company.replace(/\s+/g, ' ').trim()

  return company
}

/**
 * Normalizes a LinkedIn profile URL for identity matching: scheme, `www.`,
 * trailing slash, and query/hash are all ignored so the same profile always
 * collapses to the same key regardless of how it was copied/exported.
 */
export function normalizeLinkedinUrl(rawUrl: string | undefined | null): string {
  if (!rawUrl) return ''

  let url = rawUrl.trim().toLowerCase()
  url = url.replace(/^https?:\/\//, '')
  url = url.replace(/^www\./, '')
  url = url.split(/[?#]/)[0] ?? url
  url = url.replace(/\/+$/, '')

  return url
}

/** Lookup index over a "mine" contact list for fast identity checks against pooled contacts. */
export interface MineIdentityIndex {
  byLinkedin: Set<string>
  byNameCompany: Set<string>
}

/** Builds the lookup index consumed by `isKnownContact`. */
export function buildMineIdentityIndex(mine: Contact[]): MineIdentityIndex {
  const byLinkedin = new Set<string>()
  const byNameCompany = new Set<string>()

  for (const contact of mine) {
    const linkedin = normalizeLinkedinUrl(contact.linkedinUrl)
    if (linkedin) byLinkedin.add(linkedin)

    const name = normalizeName(contact.fullName)
    const company = normalizeCompany(contact.company)
    // Both name AND company are required for this signal (mirrors the
    // identical guard in importContacts.ts's findMatch). LinkedIn CSV
    // exports frequently have a blank Company field, and without this
    // guard two different real people who merely share a full name (and
    // both happen to have no company on file) would collide on the same
    // `name|` key and be treated as the same identity.
    if (name && company) byNameCompany.add(`${name}|${company}`)
  }

  return { byLinkedin, byNameCompany }
}

/**
 * True when `contact` matches an existing "mine" identity by normalized
 * LinkedIn URL OR by normalized full name + company — either signal alone
 * is sufficient, since a pooled export and the user's own export may not
 * both carry a LinkedIn URL for the same real person.
 */
export function isKnownContact(contact: Contact, index: MineIdentityIndex): boolean {
  const linkedin = normalizeLinkedinUrl(contact.linkedinUrl)
  if (linkedin && index.byLinkedin.has(linkedin)) return true

  const name = normalizeName(contact.fullName)
  const company = normalizeCompany(contact.company)
  // See the identical guard in buildMineIdentityIndex: a blank company is
  // not a usable identity signal, only a genuine name+company pair is.
  if (!name || !company) return false

  return index.byNameCompany.has(`${name}|${company}`)
}

/**
 * A stable identity key for a single contact, preferring normalized
 * LinkedIn URL (strongest signal), then normalized full name + company.
 * Used to dedupe the same real person appearing across multiple pools.
 *
 * A bare name is deliberately NOT treated as a fallback identity signal:
 * LinkedIn exports frequently have a blank Company field, and two different
 * real people can easily share a full name. Falling back to name-only would
 * silently merge those two different people into one candidate (mixing
 * their `via`/pool-owner provenance) whenever neither has a LinkedIn URL or
 * company on file. When name+company isn't available, the key is scoped to
 * this contact's owner so a genuine duplicate row from the SAME owner still
 * collapses correctly, while two different same-name people from two
 * different pools never collide.
 */
export function contactIdentityKey(contact: Contact): string {
  const linkedin = normalizeLinkedinUrl(contact.linkedinUrl)
  if (linkedin) return `li:${linkedin}`

  const name = normalizeName(contact.fullName)
  const company = normalizeCompany(contact.company)
  if (name && company) return `nc:${name}|${company}`

  return `raw:${name}|${contact.owner}`
}
