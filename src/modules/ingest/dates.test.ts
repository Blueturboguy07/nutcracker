import { describe, expect, it } from 'vitest'
import { parseConnectedOnDate } from './dates'

describe('parseConnectedOnDate', () => {
  it('parses LinkedIn\'s "DD Mon YYYY" format', () => {
    expect(parseConnectedOnDate('05 Aug 2026')).toBe('2026-08-05')
    expect(parseConnectedOnDate('1 Jan 2025')).toBe('2025-01-01')
  })

  it('passes through an already-ISO date', () => {
    expect(parseConnectedOnDate('2026-08-05')).toBe('2026-08-05')
    expect(parseConnectedOnDate('2026-08-05T10:00:00.000Z')).toBe('2026-08-05')
  })

  it('returns "" for empty/unparseable input, never throws', () => {
    expect(parseConnectedOnDate('')).toBe('')
    expect(parseConnectedOnDate('   ')).toBe('')
    expect(parseConnectedOnDate('not a date at all !!')).toBe('')
  })

  it('falls back to the LOCAL calendar date for other unambiguous formats, not a UTC-shifted one', () => {
    // Regression for the timezone bug: `new Date('August 5, 2026')` parses
    // as local midnight; reading it back with `.toISOString()` instead of
    // local getters shifts the date backward by one day for any user in a
    // UTC+ timezone. Whatever the test runner's local timezone is, the
    // fallback must agree with what `new Date(...)` itself considers the
    // local calendar date — never a UTC-converted one.
    const raw = 'August 5, 2026'
    const expected = new Date(raw)
    const yyyy = expected.getFullYear()
    const mm = String(expected.getMonth() + 1).padStart(2, '0')
    const dd = String(expected.getDate()).padStart(2, '0')
    expect(parseConnectedOnDate(raw)).toBe(`${yyyy}-${mm}-${dd}`)
  })
})
