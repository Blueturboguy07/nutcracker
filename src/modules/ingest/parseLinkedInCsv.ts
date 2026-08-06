// Nutcracker ingest — src/modules/ingest/parseLinkedInCsv.ts
// Parses LinkedIn's "Connections.csv" export.
//
// Real LinkedIn exports look like:
//
//   Notes:
//   "When exporting your connection data, you may notice that some of the
//   past connections are missing. Learn more here: https://...
//   "
//
//   First Name,Last Name,URL,Email Address,Company,Position,Connected On
//   Jane,Doe,https://www.linkedin.com/in/janedoe,jane@x.com,"Acme, Inc.",Engineer,05 Aug 2026
//
// i.e. an optional "Notes:" preamble paragraph (itself a quoted, possibly
// multi-line, possibly comma-containing field) followed by a blank line,
// THEN the real header row. Some exports (and every fixture that isn't
// LinkedIn's own) skip the preamble and start directly with the header.
// This parser locates the header row wherever it is, maps columns by name
// (not position, since LinkedIn has reordered these before), and is
// tolerant of missing emails, missing URLs, and quoted commas in company
// names — Papa Parse's tokenizer handles the CSV-quoting correctly so we
// never split on a comma that's inside quotes.

import Papa from 'papaparse'
import type { ParsedContactRow, ParseResult } from '../../lib/types'
import { parseConnectedOnDate } from './dates'

type LinkedInField = keyof Pick<
  ParsedContactRow,
  'firstName' | 'lastName' | 'linkedinUrl' | 'email' | 'company' | 'position' | 'connectedOn'
>

/** Header cell (lowercased, trimmed) -> canonical field. Covers observed export variants. */
const HEADER_ALIASES: Record<string, LinkedInField> = {
  'first name': 'firstName',
  'last name': 'lastName',
  url: 'linkedinUrl',
  'email address': 'email',
  'e-mail address': 'email',
  email: 'email',
  company: 'company',
  position: 'position',
  'connected on': 'connectedOn',
}

function normalizeCell(cell: string | undefined | null): string {
  return (cell ?? '').trim()
}

function normalizeHeader(cell: string): string {
  return normalizeCell(cell).toLowerCase()
}

function isBlankRow(cells: string[] | undefined): boolean {
  return !cells || cells.length === 0 || cells.every((cell) => normalizeCell(cell) === '')
}

/** The header row is whichever row has both a "First Name" and "Last Name" column — wherever it lands. */
function isLinkedInHeaderRow(cells: string[]): boolean {
  const normalized = cells.map(normalizeHeader)
  return normalized.includes('first name') && normalized.includes('last name')
}

export function parseLinkedInCsv(text: string): ParseResult {
  const errors: string[] = []

  const parsed = Papa.parse<string[]>(text, { skipEmptyLines: false })
  for (const err of parsed.errors) {
    errors.push(`CSV parse warning (row ${err.row ?? '?'}): ${err.message}`)
  }

  const allRows = parsed.data
  const headerRowIndex = allRows.findIndex(isLinkedInHeaderRow)

  if (headerRowIndex === -1) {
    errors.push('Could not find a "First Name,Last Name,..." header row in this file — is it a LinkedIn Connections.csv export?')
    return { rows: [], errors, skipped: 0 }
  }

  const fieldByColumn: (LinkedInField | undefined)[] = allRows[headerRowIndex].map(
    (cell) => HEADER_ALIASES[normalizeHeader(cell)],
  )

  const rows: ParsedContactRow[] = []
  let skipped = 0

  for (let i = headerRowIndex + 1; i < allRows.length; i++) {
    const cells = allRows[i]
    if (isBlankRow(cells)) {
      skipped++
      continue
    }

    const values: Partial<Record<LinkedInField, string>> = {}
    fieldByColumn.forEach((field, columnIndex) => {
      if (field) values[field] = normalizeCell(cells[columnIndex])
    })

    const firstName = values.firstName ?? ''
    const lastName = values.lastName ?? ''
    const fullName = `${firstName} ${lastName}`.trim()
    const linkedinUrl = values.linkedinUrl ?? ''
    const email = values.email ?? ''
    const company = values.company ?? ''

    // A row with no name, no identifying URL, no email, and no company is
    // noise (e.g. a stray trailing row) rather than a real connection.
    if (!fullName && !linkedinUrl && !email && !company) {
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
      connectedOn: parseConnectedOnDate(values.connectedOn ?? ''),
      source: 'linkedin',
    })
  }

  return { rows, errors, skipped }
}
