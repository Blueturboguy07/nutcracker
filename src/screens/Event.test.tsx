// Component test: pasting a guest list into the Event screen parses it and
// shows the parsed count (Event's "guest paste flow").

import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'

import { db } from '../lib/db'
import { useNutcrackerStore } from '../lib/store'
import Event from './Event'

const EVENT_ID = 'evt-test-1'

describe('Event — guest paste flow', () => {
  beforeEach(async () => {
    await db.events.clear()
    await db.guestLists.clear()
    await db.metEntries.clear()
    await db.contacts.clear()

    await db.events.put({
      apiId: EVENT_ID,
      slug: 'test-event',
      name: 'Test Mixer',
      startAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      endAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
      timezone: 'America/Los_Angeles',
      venue: 'Test Venue',
      city: 'Testville',
      hosts: [],
      featuredGuests: [],
      guestCount: 10,
      ticketTypes: [],
      raw: {},
      fetchedAt: new Date().toISOString(),
    })

    useNutcrackerStore.setState({
      profile: { name: 'Test User', headline: '', about: '', goal: '', city: '', links: [] },
      profileLoaded: true,
      settingsLoaded: true,
      activeEventId: EVENT_ID,
    })
  })

  it('parses a pasted guest list (deduping) and shows the parsed count', async () => {
    const user = userEvent.setup()
    render(<Event />)

    await screen.findByText('Test Mixer')

    const textarea = screen.getByPlaceholderText(/jane doe/i)
    await user.type(textarea, 'Alice Example{enter}Bob Example{enter}Alice Example')

    await user.click(screen.getByRole('button', { name: /parse guest list/i }))

    await waitFor(() => {
      expect(screen.getByText(/parsed 2 names\./i)).toBeInTheDocument()
    })
  })
})
