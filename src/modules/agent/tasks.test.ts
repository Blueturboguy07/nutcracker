// src/modules/agent/tasks.test.ts
// Every task's heuristicFallback must produce real, useful, deterministic
// output (zero-cost directive) — these tests assert on content, not just
// "is a non-empty string." runTask's provider-none / call-failure fallback
// path is asserted separately with a mocked global.fetch.

import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentSettings, Bridge, Contact, LumaEvent, MetEntry, Profile, RadarItem } from '../../lib/types'
import {
  coffeeChatPlan,
  eventGamePlan,
  followUpDraft,
  profileDiagnosis,
  runTask,
  weeklyDigest,
} from './tasks'

function contact(overrides: Partial<Contact> = {}): Contact {
  return {
    id: 1,
    fullName: 'Jane Doe',
    firstName: 'Jane',
    lastName: 'Doe',
    company: 'Acme',
    position: 'Founder',
    linkedinUrl: 'https://linkedin.com/in/janedoe',
    email: 'jane@acme.com',
    connectedOn: '2024-01-01T00:00:00.000Z',
    owner: 'me',
    source: 'linkedin',
    tags: [],
    notes: '',
    createdAt: '2024-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function radarItem(overrides: Partial<RadarItem> = {}): RadarItem {
  return {
    kind: 'dormant',
    contact: contact(),
    score: 0.8,
    reason: 'Strong tie, no touch in 120 days.',
    ...overrides,
  }
}

function profile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: 1,
    name: '',
    headline: '',
    about: '',
    goal: '',
    city: '',
    links: [],
    ...overrides,
  }
}

function lumaEvent(overrides: Partial<LumaEvent> = {}): LumaEvent {
  return {
    apiId: 'evt-abc',
    slug: 'ai-startup-pitch',
    name: 'AI Startup Pitch Night',
    startAt: '2026-08-06T00:00:00.000Z',
    endAt: '2026-08-06T03:30:00.000Z',
    timezone: 'America/Los_Angeles',
    venue: 'AWS Builder Loft',
    city: 'San Francisco',
    hosts: [{ name: 'Walnut AI', bio: '', avatarUrl: '', linkedin: '' }],
    featuredGuests: [],
    guestCount: 384,
    ticketTypes: [
      { name: 'Standard', numGuests: 356 },
      { name: 'Investor', numGuests: 28 },
    ],
    raw: {},
    fetchedAt: '2026-08-05T00:00:00.000Z',
    ...overrides,
  }
}

function bridge(overrides: Partial<Bridge> = {}): Bridge {
  return {
    name: 'Alex Investor',
    degree: '2nd',
    reason: 'In Bob\'s pool, matched by name.',
    ...overrides,
  }
}

function metEntry(overrides: Partial<MetEntry> = {}): MetEntry {
  return {
    id: 1,
    eventApiId: 'evt-abc',
    guestName: 'Sam Rivera',
    note: '',
    createdAt: '2026-08-06T01:00:00.000Z',
    ...overrides,
  }
}

function settings(overrides: Partial<AgentSettings> = {}): AgentSettings {
  return { id: 1, provider: 'none', apiKey: '', model: '', ...overrides }
}

// ---------------------------------------------------------------------------
// weeklyDigest
// ---------------------------------------------------------------------------

describe('weeklyDigest heuristic', () => {
  it('tells the user to import contacts when there are none', () => {
    const text = weeklyDigest({ contacts: [], radar: [] }).heuristicFallback()
    expect(text).toMatch(/import your linkedin/i)
  })

  it('surfaces dormant ties and 2nd-degree candidates with reasons and intro paths', () => {
    const mutual = contact({ id: 2, fullName: 'Bob Mutual' })
    const contacts = [contact(), contact({ id: 3, owner: 'Bob Mutual' })]
    const radar = [
      radarItem({ kind: 'dormant', reason: 'No touch in 120 days.' }),
      radarItem({
        kind: 'second-degree',
        contact: contact({ id: 4, fullName: 'Nadia Founder' }),
        via: [mutual],
        reason: 'Matches your fundraising goal.',
      }),
    ]
    const text = weeklyDigest({ contacts, radar }).heuristicFallback()
    expect(text).toContain('Jane Doe')
    expect(text).toContain('No touch in 120 days.')
    expect(text).toContain('Nadia Founder')
    expect(text).toContain('Bob Mutual')
    expect(text).toMatch(/1 contact of your own, plus 1 pooled/)
  })
})

// ---------------------------------------------------------------------------
// profileDiagnosis
// ---------------------------------------------------------------------------

describe('profileDiagnosis heuristic', () => {
  it('flags every missing field on an empty profile', () => {
    const text = profileDiagnosis({ profile: profile() }).heuristicFallback()
    expect(text).toMatch(/headline/i)
    expect(text).toMatch(/about/i)
    expect(text).toMatch(/goal/i)
    expect(text).toMatch(/city/i)
    expect(text).toMatch(/link/i)
  })

  it('calls out a vague goal specifically', () => {
    const text = profileDiagnosis({ profile: profile({ goal: 'network' }) }).heuristicFallback()
    expect(text).toMatch(/too vague/i)
  })

  it('praises a specific, filled-out profile instead of flagging it', () => {
    const filled = profile({
      name: 'Jane Doe',
      headline: 'Founder building AI dev tools',
      about: 'I build developer tools and I am currently raising a seed round for my AI startup.',
      goal: 'raise a seed round for an AI dev-tools startup',
      city: 'San Francisco',
      links: ['https://linkedin.com/in/janedoe'],
    })
    const text = profileDiagnosis({ profile: filled }).heuristicFallback()
    expect(text).toMatch(/working well/i)
    expect(text).toContain('raise a seed round for an AI dev-tools startup')
  })
})

// ---------------------------------------------------------------------------
// coffeeChatPlan
// ---------------------------------------------------------------------------

describe('coffeeChatPlan heuristic', () => {
  it('produces why-them, icebreaker, and a coffee invite draft with no intro section when there is no mutual', () => {
    const text = coffeeChatPlan({ radarItem: radarItem() }).heuristicFallback()
    expect(text).toMatch(/why jane doe/i)
    expect(text).toMatch(/icebreaker:/i)
    expect(text).toMatch(/coffee invite draft:/i)
    expect(text).not.toMatch(/intro request draft/i)
  })

  it('adds an intro-request draft addressed to the mutual when `via` is present', () => {
    const mutual = contact({ id: 9, fullName: 'Priya Mutual', firstName: 'Priya' })
    const item = radarItem({
      kind: 'second-degree',
      contact: contact({ fullName: 'Nadia Founder', firstName: 'Nadia' }),
      via: [mutual],
      reason: 'Matches your fundraising goal.',
    })
    const text = coffeeChatPlan({ radarItem: item }).heuristicFallback()
    expect(text).toMatch(/intro request draft \(to priya mutual\):/i)
    expect(text).toContain('Priya')
    expect(text).toContain('Nadia Founder')
  })
})

// ---------------------------------------------------------------------------
// eventGamePlan
// ---------------------------------------------------------------------------

describe('eventGamePlan heuristic', () => {
  it('falls back to featured guests when there are no bridges', () => {
    const event = lumaEvent({ featuredGuests: [{ name: 'Famous Founder', avatarUrl: '' }] })
    const text = eventGamePlan({ event, bridges: [], goal: '', guestNames: [] }).heuristicFallback()
    expect(text).toMatch(/famous founder/i)
  })

  it('ranks 2nd-degree bridges above warm and 1st-degree ones', () => {
    const bridges = [
      bridge({ name: 'First Degree', degree: '1st', reason: 'Already a contact.' }),
      bridge({ name: 'Warm Path', degree: 'warm', reason: 'Shared company.' }),
      bridge({ name: 'Second Degree', degree: '2nd', reason: 'Via a pooled friend.' }),
    ]
    const text = eventGamePlan({ event: lumaEvent(), bridges, goal: '', guestNames: [] }).heuristicFallback()
    const iSecond = text.indexOf('Second Degree')
    const iWarm = text.indexOf('Warm Path')
    const iFirst = text.indexOf('First Degree')
    expect(iSecond).toBeGreaterThan(-1)
    expect(iSecond).toBeLessThan(iWarm)
    expect(iWarm).toBeLessThan(iFirst)
  })

  it('tailors pitch feedback to investor tickets on a fundraising goal', () => {
    const text = eventGamePlan({
      event: lumaEvent(),
      bridges: [],
      goal: 'raise a seed round for my AI startup',
      guestNames: [],
    }).heuristicFallback()
    expect(text).toMatch(/investor tickets/i)
  })
})

// ---------------------------------------------------------------------------
// followUpDraft
// ---------------------------------------------------------------------------

describe('followUpDraft heuristic', () => {
  it('references the note when one was jotted down', () => {
    const text = followUpDraft({
      metEntry: metEntry({ note: 'their work on local-first sync engines' }),
      event: lumaEvent(),
    }).heuristicFallback()
    expect(text).toMatch(/local-first sync engines/)
    expect(text).toMatch(/Sam/)
  })

  it('still produces a usable draft with no note', () => {
    const text = followUpDraft({ metEntry: metEntry({ note: '' }), event: lumaEvent() }).heuristicFallback()
    expect(text).toMatch(/great meeting you at ai startup pitch night/i)
  })
})

// ---------------------------------------------------------------------------
// runTask
// ---------------------------------------------------------------------------

describe('runTask', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('uses the heuristic and reports usedLLM:false when provider is "none"', async () => {
    const result = await runTask(settings({ provider: 'none' }), 'profileDiagnosis', { profile: profile() })
    expect(result.usedLLM).toBe(false)
    expect(result.text).toMatch(/headline/i)
  })

  it('uses the LLM and reports usedLLM:true when the call succeeds', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => ({ content: [{ type: 'text', text: 'LLM-generated digest' }] }),
        text: async () => '',
      })),
    )
    const result = await runTask(settings({ provider: 'anthropic', apiKey: 'sk-ant-api-1' }), 'weeklyDigest', {
      contacts: [],
      radar: [],
    })
    expect(result.usedLLM).toBe(true)
    expect(result.text).toBe('LLM-generated digest')
  })

  it('falls back to the heuristic and reports usedLLM:false when the call fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 500,
        statusText: 'Server Error',
        json: async () => ({}),
        text: async () => 'boom',
      })),
    )
    const result = await runTask(settings({ provider: 'anthropic', apiKey: 'sk-ant-api-1' }), 'weeklyDigest', {
      contacts: [],
      radar: [],
    })
    expect(result.usedLLM).toBe(false)
    expect(result.text).toMatch(/import your linkedin/i)
  })

  it('falls back to the heuristic when fetch itself throws (network error)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      }),
    )
    const item = radarItem()
    const result = await runTask(settings({ provider: 'openai', apiKey: 'sk-openai-1' }), 'coffeeChatPlan', {
      radarItem: item,
    })
    expect(result.usedLLM).toBe(false)
    expect(result.text).toMatch(/why jane doe/i)
  })
})
