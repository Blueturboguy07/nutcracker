import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import '../lib/publik-report.js'
import App from '../App'

describe('Report a Bug', () => {
  it('is mounted by the app shell, as a web app', () => {
    const mount = vi.spyOn(PublikReport, 'mount').mockReturnValue(() => {})
    render(<App />)
    expect(mount).toHaveBeenCalledWith(expect.objectContaining({ app: 'Nutcracker', platform: 'web' }))
  })
})
