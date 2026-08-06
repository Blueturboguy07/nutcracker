import { describe, expect, it } from 'vitest'
import { secondDegree } from './secondDegree'
import { makeContact } from './fixtures'

describe('secondDegree', () => {
  it('surfaces a pooled contact not present in mine', () => {
    const mine = [makeContact({ fullName: 'My Friend', owner: 'me' })]
    const pooled = [makeContact({ fullName: 'New Person', owner: 'Alice' })]

    const result = secondDegree(mine, pooled)

    expect(result).toHaveLength(1)
    expect(result[0].contact.fullName).toBe('New Person')
  })

  it('names the pool owner as a Contact-like via hop', () => {
    const pooled = [makeContact({ fullName: 'New Person', owner: 'Alice', linkedinUrl: '' })]
    const result = secondDegree([], pooled)

    expect(result[0].via).toHaveLength(1)
    expect(result[0].via[0].fullName).toBe('Alice')
    expect(result[0].reason).toContain('Alice')
  })

  it('excludes a pooled contact already in mine, matched by normalized linkedinUrl', () => {
    const mine = [makeContact({ fullName: 'Known Person', linkedinUrl: 'https://www.linkedin.com/in/known/', owner: 'me' })]
    const pooled = [makeContact({ fullName: 'Known Person', linkedinUrl: 'linkedin.com/in/known', owner: 'Alice' })]

    expect(secondDegree(mine, pooled)).toHaveLength(0)
  })

  it('excludes a pooled contact already in mine, matched by normalized fullName+company (no linkedinUrl)', () => {
    const mine = [makeContact({ fullName: 'Dr. Jane Q. Public', company: 'Acme, Inc.', linkedinUrl: '', owner: 'me' })]
    const pooled = [makeContact({ fullName: 'jane public', company: 'Acme LLC', linkedinUrl: '', owner: 'Alice' })]

    expect(secondDegree(mine, pooled)).toHaveLength(0)
  })

  it('includes shared-company mutuals from mine in via, alongside the pool owner', () => {
    const mutual = makeContact({ fullName: 'Mutual Friend', company: 'Acme Inc', owner: 'me' })
    const mine = [mutual]
    const pooled = [makeContact({ fullName: 'New Person', company: 'Acme, Inc.', owner: 'Alice' })]

    const result = secondDegree(mine, pooled)

    expect(result).toHaveLength(1)
    const viaNames = result[0].via.map((v) => v.fullName)
    expect(viaNames).toContain('Alice')
    expect(viaNames).toContain('Mutual Friend')
    expect(result[0].reason).toContain('Mutual Friend')
  })

  it('has no shared-company mutuals in via when nobody in mine shares the company', () => {
    const mine = [makeContact({ fullName: 'Unrelated', company: 'Globex', owner: 'me' })]
    const pooled = [makeContact({ fullName: 'New Person', company: 'Acme Inc', owner: 'Alice' })]

    const result = secondDegree(mine, pooled)
    expect(result[0].via.map((v) => v.fullName)).toEqual(['Alice'])
  })

  it('merges the same real person appearing in two different pools into one candidate', () => {
    const pooled = [
      makeContact({ fullName: 'Shared Person', linkedinUrl: 'https://linkedin.com/in/shared', owner: 'Alice' }),
      makeContact({ fullName: 'Shared Person', linkedinUrl: 'linkedin.com/in/shared/', owner: 'Carol' }),
    ]

    const result = secondDegree([], pooled)

    expect(result).toHaveLength(1)
    const viaNames = result[0].via.map((v) => v.fullName).sort()
    expect(viaNames).toEqual(['Alice', 'Carol'])
    expect(result[0].reason).toMatch(/Alice/)
    expect(result[0].reason).toMatch(/Carol/)
  })

  it('deduplicates identical pooled rows from the same owner into one candidate', () => {
    const pooled = [
      makeContact({ fullName: 'Same Person', linkedinUrl: 'linkedin.com/in/same', owner: 'Alice' }),
      makeContact({ fullName: 'Same Person', linkedinUrl: 'linkedin.com/in/same', owner: 'Alice' }),
    ]
    expect(secondDegree([], pooled)).toHaveLength(1)
  })

  it('skips pooled rows with no usable name', () => {
    const pooled = [makeContact({ fullName: '', owner: 'Alice' })]
    expect(secondDegree([], pooled)).toHaveLength(0)
  })

  it('surfaces a pooled contact with a blank company that shares a name with a "mine" contact who also has a blank company (not a false already-known exclusion)', () => {
    const mine = [makeContact({ fullName: 'John Smith', company: '', linkedinUrl: '', owner: 'me' })]
    const pooled = [makeContact({ fullName: 'John Smith', company: '', linkedinUrl: '', owner: 'Alice' })]

    const result = secondDegree(mine, pooled)

    expect(result).toHaveLength(1)
    expect(result[0].contact.owner).toBe('Alice')
  })

  it('treats two different real people (different name+company, no linkedinUrl) as two candidates', () => {
    const pooled = [
      makeContact({ fullName: 'Person A', company: 'Foo', linkedinUrl: '', owner: 'Alice' }),
      makeContact({ fullName: 'Person B', company: 'Bar', linkedinUrl: '', owner: 'Alice' }),
    ]
    expect(secondDegree([], pooled)).toHaveLength(2)
  })

  it('returns an empty array when pooled is empty', () => {
    expect(secondDegree([makeContact()], [])).toEqual([])
  })

  it('preserves first-encounter order from the pooled array', () => {
    const pooled = [
      makeContact({ fullName: 'First Person', linkedinUrl: 'linkedin.com/in/first', owner: 'Alice' }),
      makeContact({ fullName: 'Second Person', linkedinUrl: 'linkedin.com/in/second', owner: 'Alice' }),
    ]
    const result = secondDegree([], pooled)
    expect(result.map((c) => c.contact.fullName)).toEqual(['First Person', 'Second Person'])
  })
})
