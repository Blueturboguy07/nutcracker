import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseGoogleCsv } from './parseGoogleCsv'

// See parseLinkedInCsv.test.ts for why this isn't `new URL(x, import.meta.url)`.
function fixture(name: string): string {
  return readFileSync(join(process.cwd(), 'src/modules/ingest/__fixtures__', name), 'utf-8')
}

describe('parseGoogleCsv', () => {
  it('parses a Google Contacts export, mapping Given/Family Name and Organization columns', () => {
    const result = parseGoogleCsv(fixture('google-contacts.csv'))

    expect(result.rows).toHaveLength(3)
    // 2: the intentional blank line between Taylor and Morgan, plus the
    // file's own trailing newline producing one final blank CSV row.
    expect(result.skipped).toBe(2)

    const jordan = result.rows.find((r) => r.fullName === 'Jordan Kim')
    expect(jordan).toMatchObject({
      firstName: 'Jordan',
      lastName: 'Kim',
      email: 'jordan.kim@example.com',
      company: 'Kim, Analytics & Co',
      position: 'Data Lead',
      linkedinUrl: 'https://www.linkedin.com/in/jordankim',
      connectedOn: '',
      source: 'google',
    })
  })

  it('preserves quoted commas inside an organization name', () => {
    const result = parseGoogleCsv(fixture('google-contacts.csv'))
    const jordan = result.rows.find((r) => r.fullName === 'Jordan Kim')
    expect(jordan?.company).toBe('Kim, Analytics & Co')
  })

  it('handles a missing email and missing website without dropping the row', () => {
    const result = parseGoogleCsv(fixture('google-contacts.csv'))
    const taylor = result.rows.find((r) => r.fullName === 'Taylor Brooks')

    expect(taylor).toBeDefined()
    expect(taylor?.email).toBe('')
    expect(taylor?.linkedinUrl).toBe('')
    expect(taylor?.company).toBe('Brooks Studio')
  })

  it('only picks up a Website value as linkedinUrl when it actually points at linkedin.com', () => {
    const result = parseGoogleCsv(fixture('google-contacts.csv'))
    const morgan = result.rows.find((r) => r.fullName === 'Morgan Diaz')

    expect(morgan).toBeDefined()
    expect(morgan?.linkedinUrl).toBe('') // https://example.com/morgan is not a LinkedIn URL
    expect(morgan?.company).toBe('')
    expect(morgan?.position).toBe('')
  })

  it('falls back to a plain "Name" column when Given Name/Family Name are absent', () => {
    const csv = ['Name,E-mail 1 - Value', 'Riley Chen,riley@chen.dev'].join('\n')
    const result = parseGoogleCsv(csv)

    expect(result.rows).toHaveLength(1)
    expect(result.rows[0]).toMatchObject({
      fullName: 'Riley Chen',
      firstName: '',
      lastName: '',
      email: 'riley@chen.dev',
    })
  })

  it('only uses the first matching column when a field is repeated (e.g. Organization 1 vs 2)', () => {
    const csv = [
      'Given Name,Family Name,Organization 1 - Name,Organization 1 - Title,Organization 2 - Name,Organization 2 - Title',
      'Sam,Rivera,First Co,First Title,Second Co,Second Title',
    ].join('\n')
    const result = parseGoogleCsv(csv)

    expect(result.rows).toHaveLength(1)
    expect(result.rows[0].company).toBe('First Co')
    expect(result.rows[0].position).toBe('First Title')
  })

  it('skips fully blank rows and counts them', () => {
    const csv = [
      'Given Name,Family Name,E-mail 1 - Value',
      'Sam,Rivera,sam@rivera.dev',
      ',,',
      '',
    ].join('\n')
    const result = parseGoogleCsv(csv)

    expect(result.rows).toHaveLength(1)
    expect(result.skipped).toBe(2)
  })

  it('reports an error and returns no rows for an empty file', () => {
    const result = parseGoogleCsv('')
    expect(result.rows).toEqual([])
    expect(result.errors.length).toBeGreaterThan(0)
  })
})
