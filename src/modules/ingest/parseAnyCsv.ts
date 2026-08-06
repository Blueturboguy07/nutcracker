// Nutcracker ingest — src/modules/ingest/parseAnyCsv.ts
//
// Format sniffing on top of the two contract parsers. PLAN.md ships both a
// LinkedIn and a Google Contacts parser, but asking a user "which export is
// this?" before they can drop a file is a step nobody should have to take —
// the header row already says which one it is. Detection is header-only and
// never throws; anything that isn't recognizably a Google export is handed
// to the LinkedIn parser, which itself tolerates a missing header row.

import type { ParseResult } from '../../lib/types'
import { parseGoogleCsv } from './parseGoogleCsv'
import { parseLinkedInCsv } from './parseLinkedInCsv'

export type CsvSource = 'linkedin' | 'google'

export interface DetectedParseResult extends ParseResult {
  /** Which contract parser actually produced `rows`. */
  detectedSource: CsvSource
}

/** Google Contacts-only header markers. LinkedIn's export has none of these. */
const GOOGLE_HEADER_MARKERS: RegExp[] = [
  /(^|,|")\s*given name\s*("|,|$)/i,
  /(^|,|")\s*family name\s*("|,|$)/i,
  /organization\s*\d+\s*-\s*name/i,
  /e-?mail\s*\d+\s*-\s*value/i,
]

/** LinkedIn's own header row, which wins outright if present. */
const LINKEDIN_HEADER_MARKER = /(^|,|")\s*first name\s*("|,|$)/i

/**
 * Sniffs which export a CSV came from by looking at its first few lines
 * (LinkedIn buries its header under a "Notes:" preamble, so we can't just
 * read line 1).
 */
export function detectCsvSource(text: string): CsvSource {
  const head = text.slice(0, 8000)
  if (LINKEDIN_HEADER_MARKER.test(head)) return 'linkedin'
  if (GOOGLE_HEADER_MARKERS.some((marker) => marker.test(head))) return 'google'
  return 'linkedin'
}

/** Parses a contacts CSV with whichever contract parser matches its header. */
export function parseContactsCsv(text: string): DetectedParseResult {
  const detectedSource = detectCsvSource(text)
  const result = detectedSource === 'google' ? parseGoogleCsv(text) : parseLinkedInCsv(text)
  return { ...result, detectedSource }
}
