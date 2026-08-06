import { afterEach, describe, expect, it, vi } from 'vitest'
import handler from './luma'

async function readJson(res: Response): Promise<unknown> {
  return res.json()
}

describe('api/luma handler', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('rejects non-GET methods with 405', async () => {
    const res = await handler(new Request('https://nutcracker.example/api/luma?slug=foo', { method: 'POST' }))
    expect(res.status).toBe(405)
  })

  it('rejects a missing slug with 400', async () => {
    const res = await handler(new Request('https://nutcracker.example/api/luma'))
    expect(res.status).toBe(400)
  })

  it('rejects a slug with characters outside [a-z0-9-] with 400', async () => {
    const res = await handler(new Request('https://nutcracker.example/api/luma?slug=foo%2Fbar'))
    expect(res.status).toBe(400)
  })

  it('accepts an allowlisted slug, fetches Luma, and passes the JSON through with a 5-minute cache header', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ apiId: 'evt-123', name: 'Test Event' }),
    })
    vi.stubGlobal('fetch', fetchMock)

    const res = await handler(new Request('https://nutcracker.example/api/luma?slug=ai-startup-pitch'))

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.lu.ma/url?url=ai-startup-pitch',
      expect.objectContaining({ signal: expect.anything() }),
    )
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toContain('s-maxage=300')
    expect(await readJson(res)).toEqual({ apiId: 'evt-123', name: 'Test Event' })
  })

  it('returns 502 when the Luma upstream responds non-ok', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }))
    const res = await handler(new Request('https://nutcracker.example/api/luma?slug=some-event'))
    expect(res.status).toBe(502)
  })

  it('returns 504 when the upstream fetch rejects', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')))
    const res = await handler(new Request('https://nutcracker.example/api/luma?slug=some-event'))
    expect(res.status).toBe(504)
  })

  it('returns 502 (not 504) when the upstream responds 200 with malformed JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => {
          throw new SyntaxError('Unexpected token in JSON')
        },
      }),
    )
    const res = await handler(new Request('https://nutcracker.example/api/luma?slug=some-event'))
    expect(res.status).toBe(502)
    const body = (await readJson(res)) as { error: string }
    expect(body.error).toMatch(/malformed/i)
  })
})
