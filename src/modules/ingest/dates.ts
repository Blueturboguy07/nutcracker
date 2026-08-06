// Nutcracker ingest — src/modules/ingest/dates.ts
// Shared date parsing for CSV imports. Pure, no I/O.

const MONTH_ABBR: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
}

/**
 * Parses LinkedIn's "Connected On" date format, e.g. "05 Aug 2026", into an
 * ISO `YYYY-MM-DD` string. Falls back to `Date.parse` for other reasonably
 * unambiguous formats, and returns '' for anything it can't make sense of
 * (never throws — a bad date should never fail an import).
 */
export function parseConnectedOnDate(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''

  const linkedInMatch = /^(\d{1,2})\s+([A-Za-z]{3,})\s+(\d{4})$/.exec(trimmed)
  if (linkedInMatch) {
    const [, day, monthName, year] = linkedInMatch
    const month = MONTH_ABBR[monthName.slice(0, 3).toLowerCase()]
    if (month) {
      return `${year}-${month}-${day.padStart(2, '0')}`
    }
  }

  // Already ISO (YYYY-MM-DD or full timestamp) — pass through the date part.
  const isoMatch = /^\d{4}-\d{2}-\d{2}/.exec(trimmed)
  if (isoMatch) return isoMatch[0]

  const parsed = new Date(trimmed)
  if (!Number.isNaN(parsed.getTime())) {
    // Deliberately reads the LOCAL calendar date, not `.toISOString()`. A
    // date-only string with no explicit timezone (e.g. "August 5, 2026") is
    // parsed by `Date` as local midnight; converting that to UTC via
    // `.toISOString()` shifts the calendar date backward by one day for
    // every user in a UTC+ timezone (e.g. Asia/Kolkata), which is a silent
    // correctness bug for a "Connected On" date. Reading the local
    // year/month/day back out avoids the UTC round-trip entirely.
    const year = parsed.getFullYear()
    const month = String(parsed.getMonth() + 1).padStart(2, '0')
    const day = String(parsed.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }

  return ''
}
