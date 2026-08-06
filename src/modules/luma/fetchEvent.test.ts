import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchEvent } from './fetchEvent'
import featuredEventSnapshot from '../../../seed/featured-event.json'

describe('fetchEvent', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('extracts the slug from a full URL, calls /api/luma?slug=, and maps the response', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => featuredEventSnapshot,
    })
    vi.stubGlobal('fetch', fetchMock)

    const event = await fetchEvent('https://luma.com/ai-startup-pitch?ref=x')

    expect(fetchMock).toHaveBeenCalledWith('/api/luma?slug=ai-startup-pitch')
    expect(event).not.toBeNull()
    expect(event?.apiId).toBe('evt-3eXBFN9K6eBgvIb')
  })

  it('accepts a bare slug directly', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => featuredEventSnapshot })
    vi.stubGlobal('fetch', fetchMock)

    await fetchEvent('ai-startup-pitch')

    expect(fetchMock).toHaveBeenCalledWith('/api/luma?slug=ai-startup-pitch')
  })

  it('returns null without making a network call when no slug can be extracted', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const event = await fetchEvent('https://luma.com/')

    expect(event).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('returns null on a non-ok response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }))
    expect(await fetchEvent('some-slug')).toBeNull()
  })

  it('returns null when fetch rejects (network error)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')))
    expect(await fetchEvent('some-slug')).toBeNull()
  })

  it('returns null when response.json() throws (malformed JSON)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => {
          throw new Error('bad json')
        },
      }),
    )
    expect(await fetchEvent('some-slug')).toBeNull()
  })

  it('returns null when the response JSON does not map to a real event', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ nope: true }) }))
    expect(await fetchEvent('some-slug')).toBeNull()
  })
})
