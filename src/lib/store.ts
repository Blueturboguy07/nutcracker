// Nutcracker app-level UI state — src/lib/store.ts
// Zustand store for state that many screens need but that doesn't belong in
// IndexedDB (loading/hydration flags) or is a cheap cache of a DB row
// (profile). The source of truth for persisted data is always Dexie
// (see db.ts) — this store just mirrors it for convenient reactive reads.

import { create } from 'zustand'
import type { Profile } from './types'

interface NutcrackerStore {
  /** Cached copy of the single `profile` row, or null before hydration/if unset. */
  profile: Profile | null
  /** True once the initial profile read from Dexie has completed. */
  profileLoaded: boolean
  /** True once the initial settings read from Dexie has completed. */
  settingsLoaded: boolean
  /** apiId of the event currently shown on the Event screen (defaults to the featured event). */
  activeEventId: string | null

  setProfile: (profile: Profile | null) => void
  setProfileLoaded: (loaded: boolean) => void
  setSettingsLoaded: (loaded: boolean) => void
  setActiveEventId: (eventApiId: string | null) => void
}

export const useNutcrackerStore = create<NutcrackerStore>((set) => ({
  profile: null,
  profileLoaded: false,
  settingsLoaded: false,
  activeEventId: null,

  setProfile: (profile) => set({ profile }),
  setProfileLoaded: (profileLoaded) => set({ profileLoaded }),
  setSettingsLoaded: (settingsLoaded) => set({ settingsLoaded }),
  setActiveEventId: (activeEventId) => set({ activeEventId }),
}))
