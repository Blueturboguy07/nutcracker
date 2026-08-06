// Nutcracker Luma test fixtures — src/modules/luma/fixtures.ts
// Shared between mapLumaEvent.test.ts and parseEventHtmlPaste.test.ts.
// Not a *.test.ts file itself, so vitest won't try to run it as a suite.

/**
 * A minimal event document shaped like `props.pageProps.initialData.data`
 * from a Luma event page's `__NEXT_DATA__` — the backend's raw snake_case
 * REST shape, with the event core nested under `data.event` (as opposed to
 * the flat, already-camelCase shape `api.lu.ma/url?url=` returns — see
 * `seed/featured-event.json` for that one).
 */
export const NEXT_DATA_EVENT_DATA = {
  event: {
    api_id: 'evt-test001',
    name: 'Founders & Friends Mixer',
    start_at: '2026-09-01T01:00:00.000Z',
    end_at: '2026-09-01T04:00:00.000Z',
    timezone: 'America/Los_Angeles',
    url: 'https://lu.ma/founders-mixer',
    geo_address_info: {
      city: 'San Francisco',
      city_state: 'San Francisco, CA',
      address: '1 Market St',
      full_address: '1 Market St, San Francisco, CA 94105, USA',
      short_address: '1 Market St, San Francisco',
    },
  },
  hosts: [
    {
      name: 'Priya Shah',
      bio: 'Building in AI',
      avatar_url: 'https://images.lumacdn.com/avatars/aa/priya.png',
      linkedin: '/in/priyashah',
    },
  ],
  featured_guests: [
    { name: 'Marcus Lee', avatar_url: 'https://images.lumacdn.com/avatars/bb/marcus.png' },
    { name: 'Devon Ortiz', avatar_url: 'https://images.lumacdn.com/avatars/cc/devon.png' },
  ],
  guest_count: 57,
  ticket_types: [
    { name: 'General', num_guests: 50 },
    { name: 'VIP', num_guests: 7 },
  ],
}

/** Wraps a `props.pageProps.initialData.data` payload in a minimal Luma-page-shaped HTML doc. */
export function buildNextDataHtml(data: unknown): string {
  const nextData = {
    props: {
      pageProps: {
        initialData: { data },
      },
    },
  }
  return [
    '<!doctype html>',
    '<html>',
    '<head><title>Founders &amp; Friends Mixer · Luma</title></head>',
    '<body>',
    '<div id="__next"><main>event page chrome, not parsed</main></div>',
    `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(nextData)}</script>`,
    '</body>',
    '</html>',
  ].join('\n')
}

/** A realistic multi-section paste out of Luma's guest-list modal. */
export const GUEST_MODAL_PASTE = `Going · 6
Jane Doe
John Smith 🎉
Priya Shah
Priya Shah
+379 more

Invited
Alex Kim
Robin Lee
384
Guest List
`

export const NUMBERED_LIST_PASTE = `1. Jane Doe
2. John Smith
3) Priya Shah
`

export const COMMA_SEPARATED_PASTE = 'Jane Doe, John Smith, priya shah, +12 others'
