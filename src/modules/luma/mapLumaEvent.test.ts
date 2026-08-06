import { describe, expect, it } from 'vitest'
import { extractSlug, mapLumaData } from './mapLumaEvent'
import { NEXT_DATA_EVENT_DATA } from './fixtures'
import featuredEventSnapshot from '../../../seed/featured-event.json'

describe('extractSlug', () => {
  it('extracts the slug from a full luma.com URL', () => {
    expect(extractSlug('https://luma.com/ai-startup-pitch')).toBe('ai-startup-pitch')
  })

  it('extracts the slug from a full lu.ma URL', () => {
    expect(extractSlug('https://lu.ma/ai-startup-pitch')).toBe('ai-startup-pitch')
  })

  it('strips query strings', () => {
    expect(extractSlug('https://lu.ma/ai-startup-pitch?utm_source=x&ref=y')).toBe('ai-startup-pitch')
  })

  it('strips hash fragments', () => {
    expect(extractSlug('https://luma.com/ai-startup-pitch#guests')).toBe('ai-startup-pitch')
  })

  it('strips a trailing slash', () => {
    expect(extractSlug('https://luma.com/ai-startup-pitch/')).toBe('ai-startup-pitch')
  })

  it('works without a protocol', () => {
    expect(extractSlug('lu.ma/ai-startup-pitch')).toBe('ai-startup-pitch')
  })

  it('passes a bare slug straight through', () => {
    expect(extractSlug('ai-startup-pitch')).toBe('ai-startup-pitch')
  })

  it('trims whitespace around a bare slug', () => {
    expect(extractSlug('  ai-startup-pitch  ')).toBe('ai-startup-pitch')
  })

  it('returns empty string for a host with no slug', () => {
    expect(extractSlug('https://luma.com/')).toBe('')
  })

  it('returns empty string for empty input', () => {
    expect(extractSlug('')).toBe('')
    expect(extractSlug('   ')).toBe('')
  })
})

describe('mapLumaData', () => {
  it('returns null for a document missing apiId/name/startAt', () => {
    expect(mapLumaData({})).toBeNull()
    expect(mapLumaData({ apiId: 'evt-x' })).toBeNull()
    expect(mapLumaData({ apiId: 'evt-x', name: 'Some Event' })).toBeNull()
  })

  it('returns null for non-object input', () => {
    expect(mapLumaData(null)).toBeNull()
    expect(mapLumaData(undefined)).toBeNull()
    expect(mapLumaData('not an object')).toBeNull()
  })

  it('maps the flat, already-camelCase api.lu.ma/url shape (see seed/featured-event.json)', () => {
    const event = mapLumaData(featuredEventSnapshot)
    expect(event).not.toBeNull()
    if (!event) return

    expect(event.apiId).toBe('evt-3eXBFN9K6eBgvIb')
    expect(event.slug).toBe('ai-startup-pitch')
    expect(event.name).toBe('AI Startup Pitch Night with Early Stage Investors')
    expect(event.startAt).toBe('2026-08-06T00:00:00.000Z')
    expect(event.endAt).toBe('2026-08-06T03:30:00.000Z')
    expect(event.timezone).toBe('America/Los_Angeles')
    // Falls back through short_address -> address -> full_address.
    expect(event.venue).toBe('525 Market St, Courtyard Entrance, 525 Market St, San Francisco')
    // Falls back through city_state -> city.
    expect(event.city).toBe('San Francisco, CA')
    expect(event.guestCount).toBe(384)

    expect(event.ticketTypes).toEqual([
      { name: 'Standard', numGuests: 356 },
      { name: 'Investor', numGuests: 28 },
    ])

    expect(event.hosts).toHaveLength(5)
    expect(event.hosts[0]).toEqual({
      name: 'Walnut AI',
      bio: '',
      avatarUrl: 'https://images.lumacdn.com/avatars/0n/e87e4b24-7cd8-4e2b-928d-287206fd71bc.png',
      linkedin: '/company/iwalnut-ai',
    })

    expect(event.featuredGuests).toHaveLength(10)
    expect(event.featuredGuests[0]).toEqual({
      name: 'Harini Narendra',
      avatarUrl: 'https://images.lumacdn.com/uploads/db/daaa8d88-5521-4cd3-9639-12bf710b3f73.jpg',
    })

    expect(event.raw).toBe(featuredEventSnapshot)
    expect(new Date(event.fetchedAt).toString()).not.toBe('Invalid Date')
  })

  it('maps the nested snake_case __NEXT_DATA__ shape (event.api_id, hosts, featured_guests, guest_count, ticket_types, geo_address_info, start_at/end_at)', () => {
    const event = mapLumaData(NEXT_DATA_EVENT_DATA)
    expect(event).not.toBeNull()
    if (!event) return

    expect(event.apiId).toBe('evt-test001')
    expect(event.name).toBe('Founders & Friends Mixer')
    expect(event.startAt).toBe('2026-09-01T01:00:00.000Z')
    expect(event.endAt).toBe('2026-09-01T04:00:00.000Z')
    expect(event.timezone).toBe('America/Los_Angeles')
    expect(event.slug).toBe('founders-mixer')
    expect(event.venue).toBe('1 Market St, San Francisco')
    expect(event.city).toBe('San Francisco, CA')
    expect(event.guestCount).toBe(57)

    expect(event.ticketTypes).toEqual([
      { name: 'General', numGuests: 50 },
      { name: 'VIP', numGuests: 7 },
    ])

    expect(event.hosts).toEqual([
      {
        name: 'Priya Shah',
        bio: 'Building in AI',
        avatarUrl: 'https://images.lumacdn.com/avatars/aa/priya.png',
        linkedin: '/in/priyashah',
      },
    ])

    expect(event.featuredGuests).toEqual([
      { name: 'Marcus Lee', avatarUrl: 'https://images.lumacdn.com/avatars/bb/marcus.png' },
      { name: 'Devon Ortiz', avatarUrl: 'https://images.lumacdn.com/avatars/cc/devon.png' },
    ])
  })

  it('defaults hosts/featuredGuests/ticketTypes/guestCount when absent, rather than throwing', () => {
    const event = mapLumaData({ apiId: 'evt-minimal', name: 'Minimal Event', startAt: '2026-01-01T00:00:00.000Z' })
    expect(event).not.toBeNull()
    if (!event) return

    expect(event.endAt).toBe('')
    expect(event.timezone).toBe('')
    expect(event.venue).toBe('')
    expect(event.city).toBe('')
    expect(event.hosts).toEqual([])
    expect(event.featuredGuests).toEqual([])
    expect(event.ticketTypes).toEqual([])
    expect(event.guestCount).toBe(0)
  })

  it('falls back to the provided slug when the document carries no url/slug', () => {
    const event = mapLumaData(
      { apiId: 'evt-noslug', name: 'No Slug Event', startAt: '2026-01-01T00:00:00.000Z' },
      'fallback-slug',
    )
    expect(event?.slug).toBe('fallback-slug')
  })
})
