// Nutcracker shared types — src/lib/types.ts
// This file is LAW per PLAN.md's "Module contracts" section. All modules
// (ingest, graph, agent, luma, screens) import from here. Do not fork
// copies of these shapes elsewhere.

// ---------------------------------------------------------------------------
// Dexie table row types (see PLAN.md "Data model" — Dexie `nutcracker-db` v1)
// ---------------------------------------------------------------------------

/** `profile` table — single row, the local user's own profile. */
export interface Profile {
  id?: number
  name: string
  headline: string
  about: string
  /** Freetext networking goal, e.g. "raise seed for an AI dev-tools startup". */
  goal: string
  city: string
  /** Freeform list of profile links (LinkedIn, personal site, X, etc). */
  links: string[]
}

export type ContactSource = 'linkedin' | 'google' | 'manual'

/** `contacts` table — every contact, whether the user's own or pooled. */
export interface Contact {
  id?: number
  fullName: string
  firstName: string
  lastName: string
  company: string
  position: string
  linkedinUrl: string
  email: string
  /** ISO date string, may be '' if unknown. */
  connectedOn: string
  /** `'me'` for the local user's own graph, otherwise the pool owner's display name. */
  owner: string
  source: ContactSource
  tags: string[]
  notes: string
  /** ISO date string of the last logged touch, if any. */
  lastTouch?: string
  /** ISO date string. */
  createdAt: string
}

/** `pools` table — bookkeeping for each imported friend/teammate graph. */
export interface Pool {
  id?: number
  ownerName: string
  /** ISO date string. */
  importedAt: string
  contactCount: number
}

export interface LumaHost {
  name: string
  bio: string
  avatarUrl: string
  linkedin: string
}

export interface LumaGuest {
  name: string
  avatarUrl: string
}

export interface LumaTicketType {
  name: string
  numGuests: number
}

/** `events` table — primary key `apiId`. */
export interface LumaEvent {
  apiId: string
  slug: string
  name: string
  /** ISO date string. */
  startAt: string
  /** ISO date string. */
  endAt: string
  timezone: string
  venue: string
  city: string
  hosts: LumaHost[]
  featuredGuests: LumaGuest[]
  guestCount: number
  ticketTypes: LumaTicketType[]
  /** Full untouched snapshot from Luma (or the seed file) for anything not modeled above. */
  raw: unknown
  /** ISO date string of when this snapshot was fetched/seeded. */
  fetchedAt: string
}

/** `guestLists` table — one row per pasted guest-list snapshot for an event. */
export interface GuestList {
  id?: number
  eventApiId: string
  names: string[]
  /** ISO date string. */
  pastedAt: string
}

/** `metEntries` table — post-event mode: who you actually met. */
export interface MetEntry {
  id?: number
  eventApiId: string
  guestName: string
  note: string
  /** ISO date string. */
  createdAt: string
}

export type AgentProvider = 'anthropic' | 'anthropic-oauth' | 'openai' | 'none'

/** `settings` table — single row, BYO-key agent configuration. */
export interface AgentSettings {
  id?: number
  provider: AgentProvider
  apiKey: string
  model: string
}

// ---------------------------------------------------------------------------
// src/modules/ingest contract types
// ---------------------------------------------------------------------------

/** A parsed CSV row, not yet assigned an owner/id/createdAt (importContacts does that). */
export type ParsedContactRow = Pick<
  Contact,
  'fullName' | 'firstName' | 'lastName' | 'company' | 'position' | 'linkedinUrl' | 'email' | 'connectedOn' | 'source'
>

export interface ParseResult {
  rows: ParsedContactRow[]
  /** Human-readable problems encountered (bad rows, missing header, etc). Non-fatal. */
  errors: string[]
  /** Count of rows skipped outright (e.g. fully blank rows). */
  skipped: number
}

export interface ImportSummary {
  /** New contacts created. */
  imported: number
  /** Existing contacts that were merged/enriched. */
  updated: number
  /** Rows skipped (e.g. pool row would have overwritten an `owner:'me'` row). */
  skipped: number
  /** Total rows processed (imported + updated + skipped). */
  total: number
}

// ---------------------------------------------------------------------------
// src/modules/graph contract types
// ---------------------------------------------------------------------------

export interface SecondDegreeCandidate {
  contact: Contact
  /** The pooled contact(s) that connect `mine` to `contact` (the intro path). */
  via: Contact[]
  reason: string
}

export type BridgeDegree = '1st' | '2nd' | 'warm'

export interface Bridge {
  /** The guest/host name as it appeared in the pasted list or event data. */
  name: string
  degree: BridgeDegree
  /** The matched contact, if any (own graph or pooled). */
  contact?: Contact
  reason: string
}

export type RadarKind = 'dormant' | 'second-degree'

export interface RadarItem {
  kind: RadarKind
  contact: Contact
  /** Populated for `second-degree` items — the intro path. */
  via?: Contact[]
  score: number
  reason: string
}

// ---------------------------------------------------------------------------
// src/modules/agent contract types
// ---------------------------------------------------------------------------

export interface AgentPrompt {
  system: string
  user: string
}

/**
 * A task definition: given a typed context, produce the LLM prompt to send
 * AND a deterministic heuristic fallback (zero-cost directive — every agent
 * feature must degrade to real, useful output with no key configured).
 */
export type AgentTask<TContext = unknown> = (context: TContext) => {
  llmPrompt: AgentPrompt
  heuristicFallback: () => string
}

export interface TaskResult {
  text: string
  usedLLM: boolean
}
