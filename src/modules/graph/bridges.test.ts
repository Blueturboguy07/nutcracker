import { describe, expect, it } from 'vitest'
import { bridges } from './bridges'
import { makeContact } from './fixtures'
import type { Contact } from '../../lib/types'

describe('bridges', () => {
  it('matches an exact-normalized-name hit in mine as 1st degree', () => {
    const mine = makeContact({ fullName: 'Jane Doe', owner: 'me' })
    const result = bridges(['Jane Doe'], [mine])

    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ name: 'Jane Doe', degree: '1st', contact: mine })
    expect(result[0].reason).toMatch(/already in your network/i)
  })

  it('matches case/accent/honorific variations as the same person', () => {
    const mine = makeContact({ fullName: 'José García', owner: 'me' })
    const result = bridges(['Dr. Jose Garcia'], [mine])

    expect(result).toHaveLength(1)
    expect(result[0].degree).toBe('1st')
    expect(result[0].contact).toBe(mine)
  })

  it('matches an exact-normalized-name hit in a pool as 2nd degree, naming the pool owner', () => {
    const pooled = makeContact({ fullName: 'Bob Builder', owner: 'Alice' })
    const result = bridges(['Bob Builder'], [pooled])

    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ name: 'Bob Builder', degree: '2nd', contact: pooled })
    expect(result[0].reason).toContain('Alice')
  })

  it('prefers mine over pooled when both would match by name', () => {
    const mineHit = makeContact({ fullName: 'Bob Builder', owner: 'me' })
    const poolHit = makeContact({ fullName: 'Bob Builder', owner: 'Alice' })
    const result = bridges(['Bob Builder'], [poolHit, mineHit])

    expect(result).toHaveLength(1)
    expect(result[0].degree).toBe('1st')
    expect(result[0].contact).toBe(mineHit)
  })

  it('skips a bare name with no match at all (no bridge emitted)', () => {
    const mine = makeContact({ fullName: 'Jane Doe', owner: 'me' })
    const result = bridges(['A Total Stranger'], [mine])
    expect(result).toHaveLength(0)
  })

  it('does not infer company overlap from a bare string guest, even if a mine contact shares a company', () => {
    const mine = makeContact({ fullName: 'Jane Doe', company: 'Acme Inc', owner: 'me' })
    // Bare string carries no company signal at all.
    const result = bridges(['Unrelated Guest'], [mine])
    expect(result).toHaveLength(0)
  })

  it('matches an enriched guest by company overlap with mine as a warm bridge when no name hits', () => {
    const mine = makeContact({ fullName: 'Jane Doe', company: 'Acme, Inc.', owner: 'me' })
    const result = bridges([{ name: 'New Person', company: 'Acme LLC' }], [mine])

    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ name: 'New Person', degree: 'warm', contact: mine })
    expect(result[0].reason).toContain('Jane Doe')
  })

  it('lists multiple company-overlap mutuals in the reason, using the first as `contact`', () => {
    const mineA = makeContact({ fullName: 'Jane Doe', company: 'Acme Inc', owner: 'me' })
    const mineB = makeContact({ fullName: 'John Roe', company: 'Acme Inc', owner: 'me' })
    const result = bridges([{ name: 'New Person', company: 'Acme Inc' }], [mineA, mineB])

    expect(result).toHaveLength(1)
    expect(result[0].contact).toBe(mineA)
    expect(result[0].reason).toContain('Jane Doe')
    expect(result[0].reason).toContain('John Roe')
  })

  it('skips an enriched guest whose company does not overlap with anything in mine', () => {
    const mine = makeContact({ fullName: 'Jane Doe', company: 'Acme Inc', owner: 'me' })
    const result = bridges([{ name: 'New Person', company: 'Totally Different Co' }], [mine])
    expect(result).toHaveLength(0)
  })

  it('name match takes priority over a company field on an enriched guest', () => {
    const mine = makeContact({ fullName: 'Jane Doe', company: 'Acme Inc', owner: 'me' })
    const result = bridges([{ name: 'Jane Doe', company: 'Some Other Co' }], [mine])

    expect(result).toHaveLength(1)
    expect(result[0].degree).toBe('1st')
  })

  it('processes a mix of plain strings and enriched guests, preserving encounter order among matches', () => {
    const mine = makeContact({ fullName: 'Jane Doe', company: 'Acme Inc', owner: 'me' })
    const pooled = makeContact({ fullName: 'Bob Builder', owner: 'Alice' })
    const result = bridges(
      ['Jane Doe', 'A Total Stranger', { name: 'Warm Guest', company: 'Acme Inc' }, 'Bob Builder'],
      [mine, pooled],
    )

    expect(result.map((b) => b.name)).toEqual(['Jane Doe', 'Warm Guest', 'Bob Builder'])
    expect(result.map((b) => b.degree)).toEqual(['1st', 'warm', '2nd'])
  })

  it('returns an empty array for an empty guest list', () => {
    expect(bridges([], [makeContact()])).toEqual([])
  })

  it('ignores contacts with no usable name when matching', () => {
    const blank = makeContact({ fullName: '', owner: 'me' })
    const result = bridges([''], [blank])
    expect(result).toHaveLength(0)
  })

  it('only considers owner:"me" rows for 1st degree and non-"me" rows for 2nd degree', () => {
    const all: Contact[] = [
      makeContact({ fullName: 'Person One', owner: 'me' }),
      makeContact({ fullName: 'Person Two', owner: 'Alice' }),
    ]
    const result = bridges(['Person One', 'Person Two'], all)
    const degrees = Object.fromEntries(result.map((b) => [b.name, b.degree]))
    expect(degrees['Person One']).toBe('1st')
    expect(degrees['Person Two']).toBe('2nd')
  })
})
