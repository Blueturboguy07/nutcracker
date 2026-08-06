import { describe, expect, it } from 'vitest'
import { parseGuestPaste } from './parseGuestPaste'
import { COMMA_SEPARATED_PASTE, GUEST_MODAL_PASTE, NUMBERED_LIST_PASTE } from './fixtures'

describe('parseGuestPaste', () => {
  it('parses a realistic multi-section Luma guest-modal paste', () => {
    expect(parseGuestPaste(GUEST_MODAL_PASTE)).toEqual(['Jane Doe', 'John Smith', 'Priya Shah', 'Alex Kim', 'Robin Lee'])
  })

  it('strips ordered-list numbering', () => {
    expect(parseGuestPaste(NUMBERED_LIST_PASTE)).toEqual(['Jane Doe', 'John Smith', 'Priya Shah'])
  })

  it('handles a comma-separated single line', () => {
    expect(parseGuestPaste(COMMA_SEPARATED_PASTE)).toEqual(['Jane Doe', 'John Smith', 'priya shah'])
  })

  it('strips "+N more" / "N others" overflow chrome', () => {
    expect(parseGuestPaste('Jane Doe\n+379 more')).toEqual(['Jane Doe'])
    expect(parseGuestPaste('Jane Doe\n12 others')).toEqual(['Jane Doe'])
    expect(parseGuestPaste('Jane Doe\n+42')).toEqual(['Jane Doe'])
  })

  it('strips RSVP-status section headers, with or without a trailing count', () => {
    expect(parseGuestPaste('Going\nJane Doe\nInvited\nJohn Smith')).toEqual(['Jane Doe', 'John Smith'])
    expect(parseGuestPaste('Going · 6\nJane Doe')).toEqual(['Jane Doe'])
    expect(parseGuestPaste('Going (6)\nJane Doe')).toEqual(['Jane Doe'])
  })

  it('strips bare-number lines (guest counts, stray list indices)', () => {
    expect(parseGuestPaste('Jane Doe\n384\nJohn Smith')).toEqual(['Jane Doe', 'John Smith'])
  })

  it('strips emoji from names', () => {
    expect(parseGuestPaste('Jane Doe 🎉\n🚀 John Smith')).toEqual(['Jane Doe', 'John Smith'])
  })

  it('dedupes case-insensitively, keeping the first-seen casing', () => {
    expect(parseGuestPaste('Jane Doe\njane doe\nJANE DOE')).toEqual(['Jane Doe'])
  })

  it('handles newline-separated input', () => {
    expect(parseGuestPaste('Jane Doe\nJohn Smith\nPriya Shah')).toEqual(['Jane Doe', 'John Smith', 'Priya Shah'])
  })

  it('drops blank lines and whitespace-only tokens', () => {
    expect(parseGuestPaste('Jane Doe\n\n   \nJohn Smith')).toEqual(['Jane Doe', 'John Smith'])
  })

  it('returns an empty array for empty/blank input', () => {
    expect(parseGuestPaste('')).toEqual([])
    expect(parseGuestPaste('   \n  \n ')).toEqual([])
  })
})
