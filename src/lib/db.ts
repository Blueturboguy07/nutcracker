// Nutcracker local database — src/lib/db.ts
// Dexie wrapper around IndexedDB. Everything the user owns lives here, in
// the browser, forever. No network calls happen from this file.

import Dexie, { type EntityTable } from 'dexie'
import type { Profile, Contact, Pool, LumaEvent, GuestList, MetEntry, AgentSettings } from './types'

export class NutcrackerDB extends Dexie {
  profile!: EntityTable<Profile, 'id'>
  contacts!: EntityTable<Contact, 'id'>
  pools!: EntityTable<Pool, 'id'>
  events!: EntityTable<LumaEvent, 'apiId'>
  guestLists!: EntityTable<GuestList, 'id'>
  metEntries!: EntityTable<MetEntry, 'id'>
  settings!: EntityTable<AgentSettings, 'id'>

  constructor() {
    super('nutcracker-db')

    this.version(1).stores({
      profile: '++id',
      contacts: '++id, fullName, company, linkedinUrl, email, owner, source, connectedOn, lastTouch, createdAt',
      pools: '++id, ownerName, importedAt',
      events: '&apiId, slug, startAt, endAt',
      guestLists: '++id, eventApiId, pastedAt',
      metEntries: '++id, eventApiId, guestName, createdAt',
      settings: '++id',
    })
  }
}

export const db = new NutcrackerDB()

/** The single profile row's fixed id, so callers can always `db.profile.put({ id: PROFILE_ID, ... })`. */
export const PROFILE_ID = 1

/** The single settings row's fixed id, so callers can always `db.settings.put({ id: SETTINGS_ID, ... })`. */
export const SETTINGS_ID = 1

export async function getProfile(): Promise<Profile | undefined> {
  return db.profile.get(PROFILE_ID)
}

export async function saveProfile(profile: Omit<Profile, 'id'>): Promise<void> {
  await db.profile.put({ ...profile, id: PROFILE_ID })
}

export async function getSettings(): Promise<AgentSettings | undefined> {
  return db.settings.get(SETTINGS_ID)
}

export async function saveSettings(settings: Omit<AgentSettings, 'id'>): Promise<void> {
  await db.settings.put({ ...settings, id: SETTINGS_ID })
}

/** Wipes every table — used by Settings' "erase all" action. */
export async function eraseAll(): Promise<void> {
  await db.transaction(
    'rw',
    [db.profile, db.contacts, db.pools, db.events, db.guestLists, db.metEntries, db.settings],
    async () => {
      await Promise.all([
        db.profile.clear(),
        db.contacts.clear(),
        db.pools.clear(),
        db.events.clear(),
        db.guestLists.clear(),
        db.metEntries.clear(),
        db.settings.clear(),
      ])
    },
  )
}

/** Dumps every table for Settings' "export all" action. */
export async function exportAll(): Promise<Record<string, unknown[]>> {
  const [profile, contacts, pools, events, guestLists, metEntries, settings] = await Promise.all([
    db.profile.toArray(),
    db.contacts.toArray(),
    db.pools.toArray(),
    db.events.toArray(),
    db.guestLists.toArray(),
    db.metEntries.toArray(),
    db.settings.toArray(),
  ])
  return { profile, contacts, pools, events, guestLists, metEntries, settings }
}
