import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseLinkedInCsv } from './parseLinkedInCsv'

// NOTE: deliberately not `new URL('./__fixtures__/x', import.meta.url)` —
// Vite statically rewrites that exact pattern into a bundled-asset root URL
// (e.g. `/src/modules/.../x`), which breaks a plain Node `fs` read under
// Vitest. `process.cwd()` is the repo root when `vitest run` executes.
function fixture(name: string): string {
  return readFileSync(join(process.cwd(), 'src/modules/ingest/__fixtures__', name), 'utf-8')
}

describe('parseLinkedInCsv', () => {
  it('parses a real export shape: Notes: preamble + blank line + header', () => {
    const result = parseLinkedInCsv(fixture('mine.csv'))

    expect(result.errors).toEqual([])
    // 1: the file's own trailing newline produces one final blank CSV row.
    expect(result.skipped).toBe(1)
    expect(result.rows).toHaveLength(4)

    const jane = result.rows.find((r) => r.fullName === 'Jane Doe')
    expect(jane).toBeDefined()
    expect(jane).toMatchObject({
      firstName: 'Jane',
      lastName: 'Doe',
      linkedinUrl: 'https://www.linkedin.com/in/janedoe',
      email: 'jane@example.com',
      position: 'Senior Software Engineer',
      source: 'linkedin',
    })
  })

  it('preserves quoted commas inside company names instead of splitting on them', () => {
    const result = parseLinkedInCsv(fixture('mine.csv'))

    const jane = result.rows.find((r) => r.fullName === 'Jane Doe')
    const priya = result.rows.find((r) => r.fullName === 'Priya Shah')

    expect(jane?.company).toBe('Acme, Inc.')
    expect(priya?.company).toBe('Shah & Co, LLC')
  })

  it('handles a missing email without dropping the row', () => {
    const result = parseLinkedInCsv(fixture('mine.csv'))
    const priya = result.rows.find((r) => r.fullName === 'Priya Shah')

    expect(priya).toBeDefined()
    expect(priya?.email).toBe('')
    expect(priya?.linkedinUrl).toBe('https://www.linkedin.com/in/priyashah')
  })

  it('converts LinkedIn\'s "DD Mon YYYY" Connected On format to ISO dates', () => {
    const result = parseLinkedInCsv(fixture('mine.csv'))
    const byName = Object.fromEntries(result.rows.map((r) => [r.fullName, r.connectedOn]))

    expect(byName['Jane Doe']).toBe('2026-08-05')
    expect(byName['Alex Nguyen']).toBe('2025-01-12')
    expect(byName['Priya Shah']).toBe('2024-03-03')
    expect(byName['Sam Lee']).toBe('2026-07-22')
  })

  it('parses a file with no Notes: preamble at all — header is the first row', () => {
    const result = parseLinkedInCsv(fixture('friend-pool.csv'))

    expect(result.errors).toEqual([])
    expect(result.rows).toHaveLength(4)
    expect(result.rows.map((r) => r.fullName)).toEqual(
      expect.arrayContaining(['Jane Doe', 'Alex Nguyen', 'Priya Shah', 'Maria Garcia']),
    )
  })

  it('handles rows with a blank URL and/or blank email without throwing', () => {
    const result = parseLinkedInCsv(fixture('friend-pool.csv'))
    const alex = result.rows.find((r) => r.fullName === 'Alex Nguyen')
    const priya = result.rows.find((r) => r.fullName === 'Priya Shah')

    expect(alex?.linkedinUrl).toBe('')
    expect(priya?.linkedinUrl).toBe('')
    expect(priya?.email).toBe('')
  })

  it('reports an error and returns no rows when no header row can be found', () => {
    const result = parseLinkedInCsv('just,some,random,csv\nwith,no,linkedin,header\n')

    expect(result.rows).toEqual([])
    expect(result.errors.length).toBeGreaterThan(0)
  })

  it('skips fully blank rows and counts them', () => {
    const csv = [
      'First Name,Last Name,URL,Email Address,Company,Position,Connected On',
      'Jane,Doe,https://www.linkedin.com/in/janedoe,jane@example.com,Acme,Engineer,05 Aug 2026',
      ',,,,,,',
      '',
      'Sam,Lee,https://www.linkedin.com/in/samlee,sam@lee.io,Lee Ventures,Partner,22 Jul 2026',
    ].join('\n')

    const result = parseLinkedInCsv(csv)

    expect(result.rows).toHaveLength(2)
    expect(result.skipped).toBe(2)
  })

  it('handles an empty string input gracefully', () => {
    const result = parseLinkedInCsv('')
    expect(result.rows).toEqual([])
    expect(result.errors.length).toBeGreaterThan(0)
  })
})
