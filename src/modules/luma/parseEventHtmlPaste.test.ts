import { describe, expect, it } from 'vitest'
import { parseEventHtmlPaste } from './parseEventHtmlPaste'
import { buildNextDataHtml, NEXT_DATA_EVENT_DATA } from './fixtures'

describe('parseEventHtmlPaste', () => {
  it('extracts and maps the event from a minimal page with an embedded __NEXT_DATA__ script', () => {
    const html = buildNextDataHtml(NEXT_DATA_EVENT_DATA)
    const event = parseEventHtmlPaste(html)

    expect(event).not.toBeNull()
    if (!event) return

    expect(event.apiId).toBe('evt-test001')
    expect(event.name).toBe('Founders & Friends Mixer')
    expect(event.slug).toBe('founders-mixer')
    expect(event.venue).toBe('1 Market St, San Francisco')
    expect(event.city).toBe('San Francisco, CA')
    expect(event.guestCount).toBe(57)
    expect(event.hosts).toHaveLength(1)
    expect(event.hosts[0].name).toBe('Priya Shah')
    expect(event.featuredGuests).toHaveLength(2)
    expect(event.ticketTypes).toEqual([
      { name: 'General', numGuests: 50 },
      { name: 'VIP', numGuests: 7 },
    ])
    // raw carries the extracted `data` object, not the whole __NEXT_DATA__ blob.
    expect(event.raw).toEqual(NEXT_DATA_EVENT_DATA)
  })

  it('finds __NEXT_DATA__ even without a surrounding <html>/<body> (raw script-tag paste)', () => {
    const bareScript = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
      props: { pageProps: { initialData: { data: NEXT_DATA_EVENT_DATA } } },
    })}</script>`

    const event = parseEventHtmlPaste(bareScript)
    expect(event?.apiId).toBe('evt-test001')
  })

  it('returns null when there is no __NEXT_DATA__ script at all', () => {
    expect(parseEventHtmlPaste('<html><body><h1>Some other page</h1></body></html>')).toBeNull()
  })

  it('returns null for empty/blank input', () => {
    expect(parseEventHtmlPaste('')).toBeNull()
    expect(parseEventHtmlPaste('   ')).toBeNull()
  })

  it('returns null when the script contains unparsable JSON', () => {
    const html = '<script id="__NEXT_DATA__" type="application/json">{not valid json</script>'
    expect(parseEventHtmlPaste(html)).toBeNull()
  })

  it('returns null when the JSON has no props.pageProps.initialData.data', () => {
    const html = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: {} } })}</script>`
    expect(parseEventHtmlPaste(html)).toBeNull()
  })

  it('returns null when the mapped data does not look like a real event', () => {
    const html = buildNextDataHtml({ event: { name: 'No api_id or start_at' } })
    expect(parseEventHtmlPaste(html)).toBeNull()
  })
})
