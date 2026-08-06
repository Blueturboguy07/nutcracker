// Component test: Coffee Chat Radar renders a card and "Draft it" produces a
// TaskResult draft (heuristic path, no AI key configured).

import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'

import { db } from '../lib/db'
import { useNutcrackerStore } from '../lib/store'
import Dashboard from './Dashboard'

function daysAgo(n: number): string {
  return new Date(Date.now() - n * 24 * 60 * 60 * 1000).toISOString()
}

describe('Dashboard — Coffee Chat Radar', () => {
  beforeEach(async () => {
    await db.contacts.clear()
    await db.pools.clear()
    await db.settings.clear()
    await db.events.clear()

    await db.contacts.add({
      fullName: 'Dormant Founder',
      firstName: 'Dormant',
      lastName: 'Founder',
      company: 'Acme',
      position: 'Founder',
      linkedinUrl: '',
      email: '',
      connectedOn: daysAgo(400),
      owner: 'me',
      source: 'linkedin',
      tags: ['priority'],
      notes: '',
      lastTouch: daysAgo(200),
      createdAt: daysAgo(400),
    })

    useNutcrackerStore.setState({
      profile: { name: 'Test User', headline: '', about: '', goal: '', city: '', links: [] },
      profileLoaded: true,
      settingsLoaded: true,
      activeEventId: null,
    })
  })

  it('renders a radar card for a dormant tie and shows a heuristic draft when "Draft it" is clicked', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>,
    )

    const card = await screen.findByTestId('radar-card')
    expect(within(card).getByText('Dormant Founder')).toBeInTheDocument()

    const draftButton = within(card).getByRole('button', { name: /draft it/i })
    await user.click(draftButton)

    await waitFor(() => {
      expect(screen.getByText(/why dormant founder/i)).toBeInTheDocument()
    })
  })
})
