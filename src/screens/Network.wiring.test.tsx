// Wiring test: the pool-import click path, end to end.
//
// file input -> parseContactsCsv -> importContacts(rows, ownerName) ->
// Dexie contacts + pools -> secondDegree() -> a rendered 2nd-degree card
// carrying a NAMED intro path. This is the plan's headline multiplayer
// substitute, so it gets exercised through the DOM rather than trusted.

import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'

import { db } from '../lib/db'
import Network from './Network'

const FRIEND_CSV = [
  'First Name,Last Name,URL,Email Address,Company,Position,Connected On',
  'Bob,Builder,https://www.linkedin.com/in/bobbuilder,bob@globex.com,Globex,VP Engineering,01 Jan 2025',
].join('\n')

describe('Network — pool import wiring', () => {
  beforeEach(async () => {
    await db.contacts.clear()
    await db.pools.clear()

    await db.contacts.add({
      fullName: 'Alice Anderson',
      firstName: 'Alice',
      lastName: 'Anderson',
      company: 'Acme, Inc.',
      position: 'Engineer',
      linkedinUrl: 'https://www.linkedin.com/in/alicea',
      email: 'alice@acme.com',
      connectedOn: '2025-01-01T00:00:00.000Z',
      owner: 'me',
      source: 'linkedin',
      tags: [],
      notes: '',
      createdAt: '2025-01-01T00:00:00.000Z',
    })
  })

  it("imports a friend's CSV as a pool and surfaces a 2nd-degree candidate with a named intro path", async () => {
    const user = userEvent.setup()
    const { container } = render(<Network />)

    await user.type(screen.getByPlaceholderText(/priya shah/i), 'Priya')

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement
    await user.upload(fileInput, new File([FRIEND_CSV], 'connections.csv', { type: 'text/csv' }))

    // The parser ran and reported which export it recognized.
    await screen.findByText(/detected a linkedin export — parsed 1 rows/i)

    await user.click(screen.getByRole('button', { name: /import pool/i }))

    // Import summary comes back from the real ImportSummary, not a stub.
    await screen.findByText(/imported 1, updated 0, skipped 0 from priya's network/i)

    // Pool bookkeeping row exists...
    await waitFor(async () => {
      const pool = await db.pools.where('ownerName').equals('Priya').first()
      expect(pool?.contactCount).toBe(1)
    })

    // ...and the 2nd-degree explorer names the intro path.
    const candidate = await screen.findByText('Bob Builder')
    expect(candidate).toBeInTheDocument()
    expect(screen.getByText(/via priya/i)).toBeInTheDocument()

    // The pooled row never masquerades as one of the user's own contacts.
    const mine = await db.contacts.where('owner').equals('me').toArray()
    expect(mine.map((c) => c.fullName)).toEqual(['Alice Anderson'])
  })
})
