import { useLiveQuery } from 'dexie-react-hooks'

import { SETTINGS_ID, db } from '../lib/db'
import type { AgentSettings } from '../lib/types'

/**
 * The persisted `AgentSettings` row, live. Backed by `useLiveQuery` rather
 * than a one-shot read so that saving a key on the Settings screen takes
 * effect on already-mounted screens immediately — without it, a user who
 * added a key would keep getting heuristic drafts from any screen that
 * happened to be mounted before the save.
 *
 * Returns null while loading and when no settings row exists yet; `runTask`
 * treats both as "no provider configured" and uses the heuristic path.
 */
export function useAgentSettings(): AgentSettings | null {
  return useLiveQuery(() => db.settings.get(SETTINGS_ID), []) ?? null
}
