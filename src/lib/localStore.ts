// Nutcracker browser-local (non-Dexie) state — src/lib/localStore.ts
//
// PLAN.md's data model defines exactly seven Dexie tables and no more, so the
// handful of things that need to survive a refresh but aren't part of that
// model live in localStorage instead of being smuggled into a table:
//
//   - digest history (there is no `digests` table)
//   - the currently selected event (so loading a second Luma event survives
//     a refresh instead of snapping back to the featured one)
//   - the raw guest-list paste per event (the `guestLists` table stores the
//     parsed `names: string[]`; the raw text is what lets us recover an
//     optional "Name — Company" suffix and produce `warm` company-overlap
//     bridges)
//
// Everything here is best-effort: private-mode/quota failures degrade to
// "this just doesn't persist", never to a thrown error. `clearLocalStore()`
// is called by Settings' erase-all so "erase everything" really does.

const DIGEST_KEY = 'nutcracker-digest-history'
const ACTIVE_EVENT_KEY = 'nutcracker-active-event'
const GUEST_PASTE_PREFIX = 'nutcracker-guest-paste:'

const MAX_DIGEST_ENTRIES = 20

export interface DigestEntry {
  id: string
  createdAt: string
  text: string
  usedLLM: boolean
}

function readString(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeString(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // localStorage unavailable (private mode, quota) — value just won't persist.
  }
}

// ---------------------------------------------------------------------------
// Digest history
// ---------------------------------------------------------------------------

export function loadDigestHistory(): DigestEntry[] {
  const raw = readString(DIGEST_KEY)
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as DigestEntry[]) : []
  } catch {
    return []
  }
}

export function saveDigestEntry(entry: DigestEntry): DigestEntry[] {
  const history = [entry, ...loadDigestHistory()].slice(0, MAX_DIGEST_ENTRIES)
  writeString(DIGEST_KEY, JSON.stringify(history))
  return history
}

// ---------------------------------------------------------------------------
// Active event
// ---------------------------------------------------------------------------

export function loadActiveEventId(): string | null {
  const value = readString(ACTIVE_EVENT_KEY)
  return value && value.trim() ? value : null
}

export function saveActiveEventId(eventApiId: string): void {
  writeString(ACTIVE_EVENT_KEY, eventApiId)
}

// ---------------------------------------------------------------------------
// Raw guest paste (per event)
// ---------------------------------------------------------------------------

export function loadGuestPasteRaw(eventApiId: string): string {
  return readString(GUEST_PASTE_PREFIX + eventApiId) ?? ''
}

export function saveGuestPasteRaw(eventApiId: string, raw: string): void {
  writeString(GUEST_PASTE_PREFIX + eventApiId, raw)
}

// ---------------------------------------------------------------------------
// Erase
// ---------------------------------------------------------------------------

/** Wipes every Nutcracker key from localStorage — the localStorage half of "erase all data". */
export function clearLocalStore(): void {
  try {
    const doomed: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key && key.startsWith('nutcracker-')) doomed.push(key)
    }
    for (const key of doomed) localStorage.removeItem(key)
  } catch {
    // Nothing persisted in the first place.
  }
}
