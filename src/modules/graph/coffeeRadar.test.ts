import { describe, expect, it } from 'vitest'
import { coffeeRadar } from './coffeeRadar'
import { daysAgo, makeContact } from './fixtures'

describe('coffeeRadar', () => {
  it('includes a dormant strong tie (untouched > 90 days, still strong)', () => {
    const strong = makeContact({
      fullName: 'Dormant Founder',
      position: 'Founder & CEO',
      connectedOn: daysAgo(400),
      lastTouch: daysAgo(100),
      owner: 'me',
    })

    const result = coffeeRadar([strong], [], '')

    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ kind: 'dormant', contact: strong })
    expect(result[0].score).toBeGreaterThan(0)
    expect(result[0].reason).toContain('Dormant Founder')
  })

  it('excludes a recently-touched tie (not dormant)', () => {
    const recent = makeContact({
      fullName: 'Fresh Contact',
      position: 'Founder & CEO',
      connectedOn: daysAgo(400),
      lastTouch: daysAgo(5),
      owner: 'me',
    })
    expect(coffeeRadar([recent], [], '')).toHaveLength(0)
  })

  it('excludes a weak, long-untouched tie (dormant threshold not met)', () => {
    const weak = makeContact({
      fullName: 'Weak Old Contact',
      position: '',
      tags: [],
      connectedOn: daysAgo(1000),
      lastTouch: daysAgo(1000),
      owner: 'me',
    })
    expect(coffeeRadar([weak], [], '')).toHaveLength(0)
  })

  it('ranks dormant ties by strength score, descending', () => {
    const founder = makeContact({
      fullName: 'Dormant Founder',
      position: 'Founder & CEO',
      connectedOn: daysAgo(400),
      lastTouch: daysAgo(100),
      owner: 'me',
    })
    const junior = makeContact({
      fullName: 'Dormant Engineer',
      position: 'Software Engineer',
      connectedOn: daysAgo(400),
      lastTouch: daysAgo(100),
      owner: 'me',
    })

    const result = coffeeRadar([founder, junior], [], '')

    expect(result.map((r) => r.contact.fullName)).toEqual(['Dormant Founder', 'Dormant Engineer'])
  })

  it('includes a 2nd-degree candidate whose position+company overlaps the goal', () => {
    const pooled = makeContact({
      fullName: 'Fintech Person',
      position: 'Fintech Investor',
      company: 'Acme Capital',
      owner: 'Alice',
    })

    const result = coffeeRadar([], [pooled], 'looking for a fintech investor')

    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ kind: 'second-degree' })
    expect(result[0].contact.fullName).toBe('Fintech Person')
    expect(result[0].score).toBeGreaterThan(0)
    expect(result[0].via?.length ?? 0).toBeGreaterThan(0)
  })

  it('ranks 2nd-degree candidates by goal keyword overlap, descending', () => {
    const strongMatch = makeContact({
      fullName: 'Strong Match',
      position: 'Fintech Investor',
      company: 'Acme Capital',
      owner: 'Alice',
    })
    const weakMatch = makeContact({
      fullName: 'Weak Match',
      position: 'Software Engineer',
      company: 'Globex',
      owner: 'Alice',
    })

    const result = coffeeRadar([], [strongMatch, weakMatch], 'raising from a fintech investor')

    expect(result.map((r) => r.contact.fullName)).toEqual(['Strong Match', 'Weak Match'])
    expect(result[0].score).toBeGreaterThan(result[1].score)
  })

  it('still returns 2nd-degree candidates (score 0, stable order) when the goal is empty', () => {
    const pooled = [
      makeContact({ fullName: 'Person A', owner: 'Alice' }),
      makeContact({ fullName: 'Person B', owner: 'Alice' }),
    ]
    const result = coffeeRadar([], pooled, '')
    expect(result).toHaveLength(2)
    expect(result.every((r) => r.score === 0)).toBe(true)
  })

  it('does not surface a 2nd-degree candidate that is already in mine', () => {
    const known = makeContact({ fullName: 'Already Known', linkedinUrl: 'linkedin.com/in/known', owner: 'me' })
    const pooled = makeContact({ fullName: 'Already Known', linkedinUrl: 'linkedin.com/in/known', owner: 'Alice' })
    expect(coffeeRadar([known], [pooled], 'anything')).toHaveLength(0)
  })

  it('unions dormant ties and 2nd-degree candidates, sorted by score overall', () => {
    const dormant = makeContact({
      fullName: 'Dormant Founder',
      position: 'Founder & CEO',
      connectedOn: daysAgo(400),
      lastTouch: daysAgo(100),
      owner: 'me',
    })
    const strongSecondDegree = makeContact({
      fullName: 'Fintech Match',
      position: 'Fintech Investor Fintech',
      company: 'Fintech Capital',
      owner: 'Alice',
    })

    const result = coffeeRadar([dormant], [strongSecondDegree], 'fintech fintech fintech investor')

    expect(result.length).toBe(2)
    for (let i = 0; i < result.length - 1; i++) {
      expect(result[i].score).toBeGreaterThanOrEqual(result[i + 1].score)
    }
    const kinds = new Set(result.map((r) => r.kind))
    expect(kinds).toEqual(new Set(['dormant', 'second-degree']))
  })

  it('caps dormant and 2nd-degree contributions independently (does not let one starve the other)', () => {
    const dormantTies = Array.from({ length: 8 }, (_, i) =>
      makeContact({
        fullName: `Dormant ${i}`,
        position: 'Founder & CEO',
        connectedOn: daysAgo(400),
        lastTouch: daysAgo(100 + i),
        owner: 'me',
      }),
    )
    const secondDegreeCandidates = Array.from({ length: 8 }, (_, i) =>
      makeContact({ fullName: `Pooled ${i}`, owner: 'Alice', linkedinUrl: `linkedin.com/in/pooled${i}` }),
    )

    const result = coffeeRadar(dormantTies, secondDegreeCandidates, '')

    const dormantCount = result.filter((r) => r.kind === 'dormant').length
    const secondDegreeCount = result.filter((r) => r.kind === 'second-degree').length
    // 8 eligible candidates on each side, each side capped at 5 independently.
    expect(dormantCount).toBe(5)
    expect(secondDegreeCount).toBe(5)
    expect(result.length).toBe(10)
  })

  it('returns an empty array for no contacts at all', () => {
    expect(coffeeRadar([], [], 'anything')).toEqual([])
  })
})
