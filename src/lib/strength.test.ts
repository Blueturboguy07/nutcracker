import { describe, expect, it } from 'vitest'
import { DORMANT_DAYS, isDormant, recencyFactor, seniorityBoost, strengthScore, tagBoost } from './strength'

const NOW = new Date('2026-08-05T00:00:00.000Z')

function daysAgo(n: number): string {
  return new Date(NOW.getTime() - n * 24 * 60 * 60 * 1000).toISOString()
}

describe('recencyFactor', () => {
  it('is at its max for a very recent touch', () => {
    expect(recencyFactor(daysAgo(400), daysAgo(1), NOW)).toBe(1)
  })

  it('falls back to connectedOn when there is no lastTouch', () => {
    expect(recencyFactor(daysAgo(1), undefined, NOW)).toBe(1)
  })

  it('decays for a mid-range gap', () => {
    const recent = recencyFactor(daysAgo(400), daysAgo(30), NOW)
    const mid = recencyFactor(daysAgo(400), daysAgo(180), NOW)
    const old = recencyFactor(daysAgo(400), daysAgo(365), NOW)
    expect(mid).toBeLessThan(recent)
    expect(old).toBeLessThan(mid)
  })

  it('floors out at 0.1 for very old contact', () => {
    expect(recencyFactor(daysAgo(1000), daysAgo(1000), NOW)).toBeCloseTo(0.1)
  })

  it('returns a neutral default for unparseable/blank dates', () => {
    expect(recencyFactor('', undefined, NOW)).toBe(0.5)
    expect(recencyFactor('not-a-date', undefined, NOW)).toBe(0.5)
  })
})

describe('seniorityBoost', () => {
  it('boosts founder/CEO titles the most', () => {
    expect(seniorityBoost('Co-Founder & CEO')).toBeGreaterThan(seniorityBoost('Director of Sales'))
  })

  it('boosts director/lead titles moderately', () => {
    expect(seniorityBoost('Engineering Director')).toBeGreaterThan(seniorityBoost('Software Engineer'))
  })

  it('is neutral (1) for a title with no seniority keyword', () => {
    expect(seniorityBoost('Software Engineer')).toBe(1)
  })

  it('is neutral (1) for an empty title', () => {
    expect(seniorityBoost('')).toBe(1)
  })
})

describe('tagBoost', () => {
  it('boosts priority-style tags', () => {
    expect(tagBoost(['priority'])).toBeGreaterThan(tagBoost([]))
    expect(tagBoost(['Investor'])).toBeGreaterThan(1)
  })

  it('is neutral (1) for unrelated tags', () => {
    expect(tagBoost(['met-at-conference'])).toBe(1)
  })

  it('is neutral (1) for no tags', () => {
    expect(tagBoost([])).toBe(1)
  })
})

describe('strengthScore', () => {
  it('scores a senior, tagged, recent contact higher than a junior, untagged, stale one', () => {
    const strong = strengthScore({
      connectedOn: daysAgo(400),
      lastTouch: daysAgo(5),
      position: 'Founder & CEO',
      tags: ['priority'],
    })
    const weak = strengthScore({
      connectedOn: daysAgo(400),
      lastTouch: daysAgo(400),
      position: 'Software Engineer',
      tags: [],
    })
    expect(strong).toBeGreaterThan(weak)
  })
})

describe('isDormant', () => {
  it('is never dormant within the DORMANT_DAYS window, regardless of seniority', () => {
    const contact = {
      connectedOn: daysAgo(400),
      lastTouch: daysAgo(DORMANT_DAYS - 1),
      position: 'Founder & CEO',
      tags: ['priority'],
    }
    expect(isDormant(contact, NOW)).toBe(false)
  })

  it('flags a once-strong tie gone quiet just past the window as dormant', () => {
    const contact = {
      connectedOn: daysAgo(500),
      lastTouch: daysAgo(DORMANT_DAYS + 5),
      position: 'Founder & CEO',
      tags: ['priority'],
    }
    expect(isDormant(contact, NOW)).toBe(true)
  })

  it('does not flag a low-signal contact with no touch history as dormant', () => {
    const contact = {
      connectedOn: '',
      lastTouch: undefined,
      position: '',
      tags: [],
    }
    expect(isDormant(contact, NOW)).toBe(false)
  })

  it('does not flag an ice-cold, long-abandoned tie as dormant (written off, not worth reviving)', () => {
    const contact = {
      connectedOn: daysAgo(1000),
      lastTouch: daysAgo(1000),
      position: 'Software Engineer',
      tags: [],
    }
    expect(isDormant(contact, NOW)).toBe(false)
  })
})
