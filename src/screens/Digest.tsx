import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'

import Card from '../components/Card'
import { useAgentSettings } from '../components/useAgentSettings'
import { db } from '../lib/db'
import { type DigestEntry, loadDigestHistory, saveDigestEntry } from '../lib/localStore'
import { useNutcrackerStore } from '../lib/store'
import { runTask } from '../modules/agent/tasks'
import { coffeeRadar } from '../modules/graph'

export default function Digest() {
  const profile = useNutcrackerStore((s) => s.profile)
  const settings = useAgentSettings()
  const contacts = useLiveQuery(() => db.contacts.toArray(), []) ?? []

  const mine = useMemo(() => contacts.filter((c) => c.owner === 'me'), [contacts])
  const pooled = useMemo(() => contacts.filter((c) => c.owner !== 'me'), [contacts])
  const radar = useMemo(() => coffeeRadar(mine, pooled, profile?.goal ?? ''), [mine, pooled, profile])

  const [history, setHistory] = useState<DigestEntry[]>([])
  useEffect(() => setHistory(loadDigestHistory()), [])

  const [current, setCurrent] = useState<DigestEntry | null>(null)
  const [loading, setLoading] = useState(false)

  async function generate() {
    setLoading(true)
    const result = await runTask(settings, 'weeklyDigest', { contacts, radar })
    const entry: DigestEntry = {
      id: `${Date.now()}`,
      createdAt: new Date().toISOString(),
      text: result.text,
      usedLLM: result.usedLLM,
    }
    setCurrent(entry)
    setHistory(saveDigestEntry(entry))
    setLoading(false)
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="font-heading text-2xl font-semibold">Digest</h1>
        <button
          type="button"
          onClick={() => void generate()}
          className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-bg hover:opacity-90"
        >
          Generate weekly digest
        </button>
      </div>

      {(loading || current) && (
        <Card>
          {loading ? (
            <p className="text-sm text-muted">Generating…</p>
          ) : (
            <>
              <p className="mb-2 text-xs uppercase tracking-wide text-muted">{current?.usedLLM ? 'AI-generated' : 'Local heuristic'}</p>
              <pre className="whitespace-pre-wrap font-body text-sm text-text">{current?.text}</pre>
            </>
          )}
        </Card>
      )}

      <div>
        <h2 className="mb-3 font-heading text-lg font-semibold">History</h2>
        {history.length === 0 ? (
          <Card>
            <p className="text-sm text-muted">No digests generated yet.</p>
          </Card>
        ) : (
          <div className="flex flex-col gap-3">
            {history.map((entry) => (
              <Card key={entry.id}>
                <p className="mb-1 text-xs text-muted">
                  {new Date(entry.createdAt).toLocaleString()} · {entry.usedLLM ? 'AI-generated' : 'Local heuristic'}
                </p>
                <pre className="whitespace-pre-wrap font-body text-sm text-text">{entry.text}</pre>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
