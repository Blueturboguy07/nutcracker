// Nutcracker guest-list paste parser — src/modules/luma/parseGuestPaste.ts
//
// Luma's guest-list API requires being signed in (401 for us, see PLAN.md),
// so the full guest list only ever comes from the user copy-pasting out of
// the Luma guest modal. That copy is messy: names may be newline- or
// comma-separated, mixed with RSVP-status section headers ("Going",
// "Invited"), "+379 more" overflow chrome, list numbering, emoji, and
// duplicates. This parser is deliberately lenient rather than strict — it
// is better to occasionally let a stray token through than to silently
// drop a real name.

/**
 * RSVP-status / list-chrome lines Luma's guest modal shows as section
 * headers — bare ("Invited") or with a trailing count in whatever
 * separator Luma used that day ("Going · 6", "Going (6)", "Going: 6").
 */
const CHROME_LINE_PATTERN =
  /^(going|invited|maybe|declined|waitlist(?:ed)?|approved|pending|attending|checked[- ]?in|guests?|guest list|hosts?)\s*[·\-:]?\s*\(?\d*\)?$/i

/** "+379 more", "379 more", "12 others", bare "+42" — Luma's overflow-count chrome. */
const OVERFLOW_COUNT_PATTERN = /^\+?\d+\s*(more|others?)?$/i

/** A line that is just a number (guest-count header, stray list index). */
const BARE_NUMBER_PATTERN = /^\d+[.)]?$/

/** Leading ordered-list numbering, e.g. "1. " or "12) ". */
const LIST_PREFIX_PATTERN = /^\d+[.)]\s*/

function stripEmoji(text: string): string {
  return text
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/\p{Emoji_Modifier}/gu, '')
    .replace(/\p{Regional_Indicator}/gu, '')
    .replace(/[\u{200D}\u{FE0F}]/gu, '')
    .replace(/\s+/g, ' ')
}

export function parseGuestPaste(text: string): string[] {
  if (!text) return []

  // Names may be one-per-line, comma-separated, or a mix of both, so split
  // on newlines first, then split whatever's left on commas.
  const tokens = text.split(/\r?\n/).flatMap((line) => line.split(','))

  const seen = new Set<string>()
  const names: string[] = []

  for (const token of tokens) {
    let name = stripEmoji(token).trim()
    if (!name) continue

    name = name.replace(LIST_PREFIX_PATTERN, '').trim()
    if (!name) continue

    if (CHROME_LINE_PATTERN.test(name)) continue
    if (OVERFLOW_COUNT_PATTERN.test(name)) continue
    if (BARE_NUMBER_PATTERN.test(name)) continue

    const key = name.toLowerCase()
    if (seen.has(key)) continue

    seen.add(key)
    names.push(name)
  }

  return names
}
