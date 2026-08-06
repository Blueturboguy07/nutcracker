// Nutcracker graph module — shared test fixtures. Not a test file itself
// (vitest's default include pattern only picks up `*.test.ts`/`*.spec.ts`).

import type { Contact } from '../../lib/types'

let counter = 0

/** A fully-populated Contact with sane defaults; override anything per-test. */
export function makeContact(overrides: Partial<Contact> = {}): Contact {
  counter += 1
  return {
    id: counter,
    fullName: `Test Person ${counter}`,
    firstName: 'Test',
    lastName: `Person ${counter}`,
    company: 'Acme Inc',
    position: 'Engineer',
    linkedinUrl: '',
    email: '',
    connectedOn: '2025-01-01T00:00:00.000Z',
    owner: 'me',
    source: 'linkedin',
    tags: [],
    notes: '',
    createdAt: '2025-01-01T00:00:00.000Z',
    ...overrides,
  }
}

/** ISO string N days before "now" (real `Date.now()`, not a frozen clock — coffeeRadar has no `now` param). */
export function daysAgo(n: number): string {
  return new Date(Date.now() - n * 24 * 60 * 60 * 1000).toISOString()
}
