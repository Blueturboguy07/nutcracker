import { beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { db } from '../../lib/db'
import type { ParsedContactRow } from '../../lib/types'
import { parseLinkedInCsv } from './parseLinkedInCsv'
import { importContacts } from './importContacts'

// See parseLinkedInCsv.test.ts for why this isn't `new URL(x, import.meta.url)`.
function fixture(name: string): string {
  return readFileSync(join(process.cwd(), 'src/modules/ingest/__fixtures__', name), 'utf-8')
}

function row(overrides: Partial<ParsedContactRow>): ParsedContactRow {
  return {
    fullName: '',
    firstName: '',
    lastName: '',
    company: '',
    position: '',
    linkedinUrl: '',
    email: '',
    connectedOn: '',
    source: 'linkedin',
    ...overrides,
  }
}

beforeEach(async () => {
  await db.contacts.clear()
  await db.pools.clear()
})

describe('importContacts', () => {
  it('imports every row as new on a first import (owner "me")', async () => {
    const { rows } = parseLinkedInCsv(fixture('mine.csv'))
    const summary = await importContacts(rows, 'me')

    expect(summary).toEqual({ imported: 4, updated: 0, skipped: 0, total: 4 })

    const stored = await db.contacts.toArray()
    expect(stored).toHaveLength(4)
    expect(stored.every((c) => c.owner === 'me')).toBe(true)
  })

  describe('pool import never overwrites an owner:"me" row', () => {
    it('skips every row that matches an existing "me" contact, but still adds genuinely new pool contacts', async () => {
      const mine = parseLinkedInCsv(fixture('mine.csv')).rows
      await importContacts(mine, 'me')

      const pool = parseLinkedInCsv(fixture('friend-pool.csv')).rows
      const summary = await importContacts(pool, 'Bob Chen')

      // Jane (matched via linkedinUrl), Alex (matched via email), and Priya
      // (matched via fullName+company) all already exist as owner:"me" —
      // none of them may be touched by a pool import. Only Maria Garcia,
      // who exists nowhere in `mine.csv`, is genuinely new.
      expect(summary).toEqual({ imported: 1, updated: 0, skipped: 3, total: 4 })

      const all = await db.contacts.toArray()
      expect(all).toHaveLength(5)

      const maria = all.find((c) => c.fullName === 'Maria Garcia')
      expect(maria?.owner).toBe('Bob Chen')

      // The "me" rows must be byte-for-byte unchanged — not merged at all.
      const jane = all.find((c) => c.fullName === 'Jane Doe')
      expect(jane?.owner).toBe('me')
      expect(jane?.position).toBe('Senior Software Engineer')
      expect(jane?.email).toBe('jane@example.com')

      const alex = all.find((c) => c.fullName === 'Alex Nguyen')
      expect(alex?.owner).toBe('me')
      expect(alex?.position).toBe('Founder')

      const priya = all.find((c) => c.fullName === 'Priya Shah')
      expect(priya?.owner).toBe('me')
      expect(priya?.position).toBe('VP Product')
    })
  })

  describe('merging keeps the richest record', () => {
    it('elevates a pool contact to owner:"me" once the user imports their own CSV, filling gaps and keeping the more descriptive field on conflicts', async () => {
      const pool = parseLinkedInCsv(fixture('friend-pool.csv')).rows
      const poolSummary = await importContacts(pool, 'Bob Chen')
      expect(poolSummary).toEqual({ imported: 4, updated: 0, skipped: 0, total: 4 })

      const mine = parseLinkedInCsv(fixture('mine.csv')).rows
      const mineSummary = await importContacts(mine, 'me')

      // Jane matches via linkedinUrl, Alex via email (the pool row had no
      // URL), Priya via fullName+company (the pool row had neither URL nor
      // email) — Sam Lee is brand new to this graph.
      expect(mineSummary).toEqual({ imported: 1, updated: 3, skipped: 0, total: 4 })

      const all = await db.contacts.toArray()
      expect(all).toHaveLength(5)

      const jane = all.find((c) => c.fullName === 'Jane Doe')
      expect(jane?.owner).toBe('me') // elevated from the pool
      expect(jane?.position).toBe('Staff Software Engineer II') // longer of the two wins
      expect(jane?.email).toBe('jane.doe.alt@example.com') // existing identifier is not swapped

      const alex = all.find((c) => c.fullName === 'Alex Nguyen')
      expect(alex?.owner).toBe('me')
      expect(alex?.linkedinUrl).toBe('https://www.linkedin.com/in/alexnguyen') // gap filled in from the "me" import
      expect(alex?.position).toBe('Founder & CEO')

      const priya = all.find((c) => c.fullName === 'Priya Shah')
      expect(priya?.owner).toBe('me')
      expect(priya?.linkedinUrl).toBe('https://www.linkedin.com/in/priyashah') // gap filled in
      expect(priya?.position).toBe('VP of Product')

      const maria = all.find((c) => c.fullName === 'Maria Garcia')
      expect(maria?.owner).toBe('Bob Chen') // never touched by the "me" import — not in mine.csv

      const sam = all.find((c) => c.fullName === 'Sam Lee')
      expect(sam?.owner).toBe('me')
    })

    it('merges two different pool owners sharing a mutual contact without ever setting owner to "me"', async () => {
      const bobRow = row({
        fullName: 'Riley Chen',
        firstName: 'Riley',
        lastName: 'Chen',
        linkedinUrl: 'https://www.linkedin.com/in/rileychen',
        email: '',
        company: 'Chen Robotics',
        position: 'Engineer',
        connectedOn: '2024-01-01',
      })
      await importContacts([bobRow], 'Bob Chen')

      const carolRow = row({
        fullName: 'Riley Chen',
        firstName: 'Riley',
        lastName: 'Chen',
        linkedinUrl: 'https://www.linkedin.com/in/rileychen',
        email: 'riley@chenrobotics.com',
        company: 'Chen Robotics',
        position: 'Staff Engineer',
        connectedOn: '2023-06-15',
      })
      const summary = await importContacts([carolRow], 'Carol Diaz')

      expect(summary).toEqual({ imported: 0, updated: 1, skipped: 0, total: 1 })

      const [riley] = await db.contacts.where('linkedinUrl').equals('https://www.linkedin.com/in/rileychen').toArray()
      expect(riley.owner).toBe('Carol Diaz') // most recent pool import wins bookkeeping, never "me"
      expect(riley.email).toBe('riley@chenrobotics.com') // gap filled in
      expect(riley.position).toBe('Staff Engineer') // longer wins
      expect(riley.connectedOn).toBe('2023-06-15') // earliest date wins
    })
  })

  describe('dedupe priority: linkedinUrl > email > fullName+company', () => {
    it('matches on linkedinUrl even when email differs', async () => {
      await importContacts(
        [row({ fullName: 'Pat Kim', linkedinUrl: 'https://www.linkedin.com/in/patkim', email: 'pat@old.com' })],
        'me',
      )
      const summary = await importContacts(
        [row({ fullName: 'Pat Kim', linkedinUrl: 'https://www.linkedin.com/in/patkim', email: 'pat@new.com' })],
        'me',
      )

      expect(summary).toEqual({ imported: 0, updated: 1, skipped: 0, total: 1 })
      const all = await db.contacts.toArray()
      expect(all).toHaveLength(1)
      expect(all[0].email).toBe('pat@old.com') // existing identifier wins even on a second "me" import
    })

    it('falls back to email when no linkedinUrl is present on either side', async () => {
      await importContacts([row({ fullName: 'Drew Park', email: 'drew@park.dev', company: 'Park Co' })], 'me')
      const summary = await importContacts(
        [row({ fullName: 'Drew Park', email: 'drew@park.dev', company: 'Park & Co (renamed)' })],
        'me',
      )

      expect(summary).toEqual({ imported: 0, updated: 1, skipped: 0, total: 1 })
      const all = await db.contacts.toArray()
      expect(all).toHaveLength(1)
      expect(all[0].company).toBe('Park & Co (renamed)') // longer/more descriptive wins
    })

    it('falls back to fullName+company when neither linkedinUrl nor email is present', async () => {
      await importContacts([row({ fullName: 'Jess Wong', company: 'Wong Studio', position: 'Designer' })], 'me')
      const summary = await importContacts(
        [row({ fullName: 'Jess Wong', company: 'Wong Studio', position: 'Lead Designer' })],
        'me',
      )

      expect(summary).toEqual({ imported: 0, updated: 1, skipped: 0, total: 1 })
      const all = await db.contacts.toArray()
      expect(all).toHaveLength(1)
      expect(all[0].position).toBe('Lead Designer')
    })

    it('does not match two different people who merely share a company', async () => {
      await importContacts([row({ fullName: 'Nina Torres', company: 'Big Co' })], 'me')
      const summary = await importContacts([row({ fullName: 'Omar Torres', company: 'Big Co' })], 'me')

      expect(summary).toEqual({ imported: 1, updated: 0, skipped: 0, total: 1 })
      const all = await db.contacts.toArray()
      expect(all).toHaveLength(2)
    })
  })

  it('skips rows with no name, no linkedinUrl, no email, and no company', async () => {
    const summary = await importContacts([row({ position: 'Ghost row with nothing identifying' })], 'me')
    expect(summary).toEqual({ imported: 0, updated: 0, skipped: 1, total: 1 })
    expect(await db.contacts.count()).toBe(0)
  })

  it('returns a zeroed summary for an empty row list', async () => {
    const summary = await importContacts([], 'me')
    expect(summary).toEqual({ imported: 0, updated: 0, skipped: 0, total: 0 })
  })
})
