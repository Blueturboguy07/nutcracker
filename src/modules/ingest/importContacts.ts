// Nutcracker ingest — src/modules/ingest/importContacts.ts
// Writes parsed CSV rows into the `contacts` table with dedupe + merge.
//
// Match priority (first hit wins): linkedinUrl > email > fullName+company.
// Merging keeps the richest record — for each field, whichever side has a
// non-empty value wins, and if both are non-empty the longer (more
// descriptive) string wins, except for the identifying fields
// (linkedinUrl/email) where the EXISTING value always wins once set, to
// avoid a lower-quality re-import quietly swapping out an identifier.
//
// Pool imports (`owner !== 'me'`) never touch a row already owned `'me'` —
// that row is left completely alone and the incoming CSV row is counted as
// `skipped`. An import with `owner === 'me'` is allowed to "claim" a row
// that was previously only known via a pool (the user turns out to already
// know that person), which elevates its owner to `'me'`.

import { db } from '../../lib/db'
import type { Contact, ImportSummary, ParsedContactRow } from '../../lib/types'

function isBlank(value: string | undefined | null): boolean {
  return !value || value.trim() === ''
}

function isBlankRow(row: ParsedContactRow): boolean {
  return isBlank(row.fullName) && isBlank(row.linkedinUrl) && isBlank(row.email) && isBlank(row.company)
}

/** Non-empty value wins; if both are non-empty, the longer (more descriptive) one wins. Ties keep `existing`. */
function richer(existing: string, incoming: string): string {
  if (isBlank(existing)) return incoming
  if (isBlank(incoming)) return existing
  return incoming.length > existing.length ? incoming : existing
}

/** For identifiers: once set, the existing value is trusted and never swapped by a merge. */
function fillGap(existing: string, incoming: string): string {
  return isBlank(existing) ? incoming : existing
}

/** Earlier date wins (closer to the true original "connected on" date); either side may be blank. */
function earliestDate(existing: string, incoming: string): string {
  if (isBlank(existing)) return incoming
  if (isBlank(incoming)) return existing
  return existing <= incoming ? existing : incoming
}

/** Finds an existing contact matching `row`, trying linkedinUrl, then email, then fullName+company. */
async function findMatch(row: ParsedContactRow): Promise<Contact | undefined> {
  if (!isBlank(row.linkedinUrl)) {
    const byUrl = await db.contacts.where('linkedinUrl').equals(row.linkedinUrl).first()
    if (byUrl) return byUrl
  }
  if (!isBlank(row.email)) {
    const byEmail = await db.contacts.where('email').equals(row.email).first()
    if (byEmail) return byEmail
  }
  if (!isBlank(row.fullName) && !isBlank(row.company)) {
    const name = row.fullName.trim().toLowerCase()
    const company = row.company.trim().toLowerCase()
    const byNameCompany = await db.contacts
      .filter((c) => c.fullName.trim().toLowerCase() === name && c.company.trim().toLowerCase() === company)
      .first()
    if (byNameCompany) return byNameCompany
  }
  return undefined
}

function buildNewContact(row: ParsedContactRow, owner: string): Omit<Contact, 'id'> {
  return {
    fullName: row.fullName,
    firstName: row.firstName,
    lastName: row.lastName,
    company: row.company,
    position: row.position,
    linkedinUrl: row.linkedinUrl,
    email: row.email,
    connectedOn: row.connectedOn,
    owner,
    source: row.source,
    tags: [],
    notes: '',
    createdAt: new Date().toISOString(),
  }
}

/** Merges an incoming parsed row into an existing contact, keeping the richest data on each field. */
function mergeContact(existing: Contact, incoming: ParsedContactRow, owner: string): Contact {
  return {
    ...existing,
    fullName: richer(existing.fullName, incoming.fullName),
    firstName: richer(existing.firstName, incoming.firstName),
    lastName: richer(existing.lastName, incoming.lastName),
    company: richer(existing.company, incoming.company),
    position: richer(existing.position, incoming.position),
    linkedinUrl: fillGap(existing.linkedinUrl, incoming.linkedinUrl),
    email: fillGap(existing.email, incoming.email),
    connectedOn: earliestDate(existing.connectedOn, incoming.connectedOn),
    // Reaching this function means the "pool would overwrite a 'me' row"
    // guard already let this merge through — see importContacts below.
    owner,
    // source/tags/notes/lastTouch/createdAt are identity/user-authored
    // metadata, not CSV-parseable fields — left untouched from `existing`.
  }
}

/**
 * Imports parsed rows into Dexie for the given `owner` ('me' or a pool
 * owner's display name), deduping against existing contacts.
 */
export async function importContacts(rows: ParsedContactRow[], owner: string): Promise<ImportSummary> {
  let imported = 0
  let updated = 0
  let skipped = 0

  for (const row of rows) {
    if (isBlankRow(row)) {
      skipped++
      continue
    }

    const match = await findMatch(row)

    if (!match) {
      await db.contacts.add(buildNewContact(row, owner))
      imported++
      continue
    }

    // Pool imports never overwrite a row the user has confirmed is their own.
    if (owner !== 'me' && match.owner === 'me') {
      skipped++
      continue
    }

    const merged = mergeContact(match, row, owner)
    // `.put` (full-record replace by primary key) rather than `.update`
    // (`UpdateSpec` partial) — `merged` is already a complete `Contact`
    // including its `id`, and `Contact.tags: string[]` doesn't satisfy
    // Dexie's dotted-path `UpdateSpec` typing.
    await db.contacts.put(merged)
    updated++
  }

  return { imported, updated, skipped, total: rows.length }
}
