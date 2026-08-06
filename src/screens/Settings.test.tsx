// Component test: Settings persists provider/key/model to Dexie and reloads
// them on remount (simulating a page refresh).

import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'

import { db, getSettings } from '../lib/db'
import Settings from './Settings'

describe('Settings — persistence', () => {
  beforeEach(async () => {
    await db.settings.clear()
  })

  it('persists the provider, key, and model to Dexie and reloads them on remount', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<Settings />)

    const providerSelect = screen.getByLabelText(/provider/i)
    await user.selectOptions(providerSelect, 'openai')

    const apiKeyInput = await screen.findByPlaceholderText('sk-...')
    await user.type(apiKeyInput, 'sk-test-123')

    const modelInput = screen.getByPlaceholderText('claude-sonnet-5')
    await user.type(modelInput, 'gpt-4o')

    await user.click(screen.getByRole('button', { name: /^save$/i }))

    await waitFor(async () => {
      const saved = await getSettings()
      expect(saved?.provider).toBe('openai')
      expect(saved?.apiKey).toBe('sk-test-123')
      expect(saved?.model).toBe('gpt-4o')
    })

    unmount()
    render(<Settings />)

    const reloadedApiKeyInput = await screen.findByDisplayValue('sk-test-123')
    expect(reloadedApiKeyInput).toBeInTheDocument()
  })
})
