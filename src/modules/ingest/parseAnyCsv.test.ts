import { describe, expect, it } from 'vitest'

import { detectCsvSource, parseContactsCsv } from './parseAnyCsv'

const LINKEDIN_CSV = [
  'Notes:',
  '"When exporting your connection data, you may notice that some of the past connections are missing."',
  '',
  'First Name,Last Name,URL,Email Address,Company,Position,Connected On',
  'Jane,Doe,https://www.linkedin.com/in/janedoe,jane@acme.com,"Acme, Inc.",Engineer,05 Aug 2026',
].join('\n')

const GOOGLE_CSV = [
  'Name,Given Name,Family Name,E-mail 1 - Value,Organization 1 - Name,Organization 1 - Title',
  'Bob Builder,Bob,Builder,bob@globex.com,Globex,VP Engineering',
].join('\n')

describe('detectCsvSource', () => {
  it('detects a LinkedIn export even under its "Notes:" preamble', () => {
    expect(detectCsvSource(LINKEDIN_CSV)).toBe('linkedin')
  })

  it('detects a Google Contacts export by its Given/Family Name columns', () => {
    expect(detectCsvSource(GOOGLE_CSV)).toBe('google')
  })

  it('falls back to the LinkedIn parser for anything unrecognizable', () => {
    expect(detectCsvSource('something,else\n1,2')).toBe('linkedin')
  })
})

describe('parseContactsCsv', () => {
  it('routes a LinkedIn export to the LinkedIn parser and keeps quoted commas intact', () => {
    const result = parseContactsCsv(LINKEDIN_CSV)
    expect(result.detectedSource).toBe('linkedin')
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0].fullName).toBe('Jane Doe')
    expect(result.rows[0].company).toBe('Acme, Inc.')
  })

  it('routes a Google export to the Google parser', () => {
    const result = parseContactsCsv(GOOGLE_CSV)
    expect(result.detectedSource).toBe('google')
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0].fullName).toBe('Bob Builder')
    expect(result.rows[0].company).toBe('Globex')
    expect(result.rows[0].source).toBe('google')
  })
})
