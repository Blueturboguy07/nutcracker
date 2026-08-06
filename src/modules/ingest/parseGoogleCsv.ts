// Nutcracker ingest — src/modules/ingest/parseGoogleCsv.ts
// Parses a Google Contacts "Export as CSV" file. Google's real export has a
// large, fairly stable column set (Name, Given Name, Family Name, ...,
// "E-mail 1 - Value", ..., "Organization 1 - Name", "Organization 1 -
// Title", ..., "Website 1 - Value", ...) — most of which we don't care
// about. Columns are matched by name (case-insensitively, tolerant of the
// "N -" numbering Google uses for repeatable fields), not position, and we
// only ever take the FIRST matching column for a given field so a contact
// with multiple emails/orgs doesn't clobber itself.

import Papa from 'papaparse'
import type { ParsedContactRow, ParseResult } from '../../lib/types'

type GoogleField = 'firstName' | 'lastName' | 'fullNameFallback' | 'email' | 'company' | 'position' | 'linkedinUrl'

function normalizeCell(cell: string | undefined | null): string {
  return (cell ?? '').trim()
}

function normalizeHeader(cell: string): string {
  return normalizeCell(cell).toLowerCase()
}

function isBlankRow(cells: string[] | undefined): boolean {
  return !cells || cells.length === 0 || cells.every((cell) => normalizeCell(cell) === '')
}

/** Maps one normalized Google Contacts header cell to a canonical field, or undefined if we don't use it. */
function mapGoogleHeader(header: string): GoogleField | undefined {
  if (header === 'given name') return 'firstName'
  if (header === 'family name') return 'lastName'
  if (header === 'name') return 'fullNameFallback'
  if (header.includes('e-mail') && header.includes('value')) return 'email'
  if (header.includes('organization') && header.includes('name')) return 'company'
  if (header.includes('organization') && header.includes('title')) return 'position'
  // Google doesn't have a dedicated LinkedIn field, but people sometimes put
  // their LinkedIn URL in a "Website" field — opportunistically pick it up.
  if (header.includes('website') && header.includes('value')) return 'linkedinUrl'
  return undefined
}

/** Only the first column mapped to each singleton field counts (e.g. "Organization 1" wins over "Organization 2"). */
function resolveHeaderFields(headerCells: string[]): (GoogleField | undefined)[] {
  const claimed = new Set<GoogleField>()
  return headerCells.map((cell) => {
    const field = mapGoogleHeader(normalizeHeader(cell))
    if (!field || claimed.has(field)) return undefined
    claimed.add(field)
    return field
  })
}

export function parseGoogleCsv(text: string): ParseResult {
  const errors: string[] = []

  const parsed = Papa.parse<string[]>(text, { skipEmptyLines: false })
  for (const err of parsed.errors) {
    errors.push(`CSV parse warning (row ${err.row ?? '?'}): ${err.message}`)
  }

  const allRows = parsed.data
  if (allRows.length === 0 || isBlankRow(allRows[0])) {
    errors.push('Empty file — expected a Google Contacts CSV header row.')
    return { rows: [], errors, skipped: 0 }
  }

  const fieldByColumn = resolveHeaderFields(allRows[0])

  const rows: ParsedContactRow[] = []
  let skipped = 0

  for (let i = 1; i < allRows.length; i++) {
    const cells = allRows[i]
    if (isBlankRow(cells)) {
      skipped++
      continue
    }

    const values: Partial<Record<GoogleField, string>> = {}
    fieldByColumn.forEach((field, columnIndex) => {
      if (field) values[field] = normalizeCell(cells[columnIndex])
    })

    const firstName = values.firstName ?? ''
    const lastName = values.lastName ?? ''
    const fullName = `${firstName} ${lastName}`.trim() || values.fullNameFallback || ''
    const company = values.company ?? ''
    const email = values.email ?? ''
    const rawWebsite = values.linkedinUrl ?? ''
    const linkedinUrl = rawWebsite.includes('linkedin.com') ? rawWebsite : ''

    if (!fullName && !email && !company && !linkedinUrl) {
      skipped++
      continue
    }

    rows.push({
      fullName,
      firstName,
      lastName,
      company,
      position: values.position ?? '',
      linkedinUrl,
      email,
      // Google Contacts exports carry no "date connected" concept.
      connectedOn: '',
      source: 'google',
    })
  }

  return { rows, errors, skipped }
}
