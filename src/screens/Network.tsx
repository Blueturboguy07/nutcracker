import { useLiveQuery } from 'dexie-react-hooks'
import { type ChangeEvent, useMemo, useState } from 'react'

import Card from '../components/Card'
import Modal from '../components/Modal'
import { useAgentSettings } from '../components/useAgentSettings'
import { db } from '../lib/db'
import type { RadarItem, SecondDegreeCandidate } from '../lib/types'
import { runTask } from '../modules/agent/tasks'
import { secondDegree } from '../modules/graph'
import { type DetectedParseResult, importContacts, parseContactsCsv } from '../modules/ingest'

const SOURCE_LABEL: Record<DetectedParseResult['detectedSource'], string> = {
  linkedin: 'LinkedIn export',
  google: 'Google Contacts export',
}

export default function Network() {
  const settings = useAgentSettings()

  const contacts = useLiveQuery(() => db.contacts.toArray(), []) ?? []
  const pools = useLiveQuery(() => db.pools.orderBy('importedAt').reverse().toArray(), []) ?? []

  const mine = useMemo(() => contacts.filter((c) => c.owner === 'me'), [contacts])
  const pooled = useMemo(() => contacts.filter((c) => c.owner !== 'me'), [contacts])
  const candidates = useMemo(() => secondDegree(mine, pooled), [mine, pooled])

  const [ownerName, setOwnerName] = useState('')
  const [fileName, setFileName] = useState('')
  const [csvResult, setCsvResult] = useState<DetectedParseResult | null>(null)
  const [importMsg, setImportMsg] = useState<string | null>(null)

  const [draftCandidate, setDraftCandidate] = useState<SecondDegreeCandidate | null>(null)
  const [draftText, setDraftText] = useState('')
  const [draftLoading, setDraftLoading] = useState(false)

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setFileName(file.name)
    const text = await file.text()
    setCsvResult(parseContactsCsv(text))
    setImportMsg(null)
  }

  async function doImport() {
    if (!csvResult || !ownerName.trim()) return
    const trimmedOwner = ownerName.trim()
    const summary = await importContacts(csvResult.rows, trimmedOwner)
    const existingPool = await db.pools.where('ownerName').equals(trimmedOwner).first()
    const count = await db.contacts.where('owner').equals(trimmedOwner).count()
    if (existingPool?.id) {
      await db.pools.update(existingPool.id, { importedAt: new Date().toISOString(), contactCount: count })
    } else {
      await db.pools.add({ ownerName: trimmedOwner, importedAt: new Date().toISOString(), contactCount: count })
    }
    setImportMsg(`Imported ${summary.imported}, updated ${summary.updated}, skipped ${summary.skipped} from ${trimmedOwner}'s network.`)
    setCsvResult(null)
    setFileName('')
    setOwnerName('')
  }

  async function draftIntro(cand: SecondDegreeCandidate) {
    setDraftCandidate(cand)
    setDraftText('')
    setDraftLoading(true)
    // coffeeChatPlan's contract wants a RadarItem (see tasks.ts) — a
    // SecondDegreeCandidate carries the same contact/via/reason shape, so we
    // wrap it as a synthetic (unscored) second-degree radar item.
    const radarItem: RadarItem = { kind: 'second-degree', contact: cand.contact, via: cand.via, score: 0, reason: cand.reason }
    const result = await runTask(settings, 'coffeeChatPlan', { radarItem })
    setDraftText(result.text)
    setDraftLoading(false)
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-heading text-2xl font-semibold">Network</h1>

      <Card className="flex flex-col gap-4">
        <h2 className="font-heading text-lg font-semibold">Import a friend&apos;s pool</h2>
        <p className="text-sm text-muted">
          Ask a friend or teammate to export their LinkedIn <code>Connections.csv</code> and import it here, tagged
          with their name — it never overwrites your own contacts, only extends your 2nd-degree reach.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">Owner name</span>
            <input
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              placeholder="e.g. Priya Shah"
              className="w-56 rounded-xl border border-border bg-bg px-3 py-2 text-text"
            />
          </label>
          <label className="cursor-pointer rounded-xl bg-surface2 px-4 py-2 text-sm font-medium text-text hover:bg-border">
            {fileName || 'Choose CSV'}
            <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => void onFile(e)} />
          </label>
          <button
            type="button"
            disabled={!csvResult || !ownerName.trim()}
            onClick={() => void doImport()}
            className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-bg hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Import pool
          </button>
        </div>
        {csvResult && (
          <p className="text-xs text-muted">
            Detected a {SOURCE_LABEL[csvResult.detectedSource]} — parsed {csvResult.rows.length} rows
            {csvResult.skipped ? `, skipped ${csvResult.skipped}` : ''}.
          </p>
        )}
        {importMsg && <p className="text-xs text-accent">{importMsg}</p>}
      </Card>

      <div>
        <h2 className="mb-3 font-heading text-lg font-semibold">Pools</h2>
        {pools.length === 0 ? (
          <Card>
            <p className="text-sm text-muted">No pools imported yet.</p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {pools.map((p) => (
              <Card key={p.id} className="flex flex-col gap-1">
                <p className="font-heading text-base font-semibold">{p.ownerName}</p>
                <p className="text-sm text-muted">{p.contactCount} contacts</p>
                <p className="text-xs text-muted">Imported {new Date(p.importedAt).toLocaleDateString()}</p>
              </Card>
            ))}
          </div>
        )}
      </div>

      <div>
        <h2 className="mb-3 font-heading text-lg font-semibold">2nd-degree explorer</h2>
        {candidates.length === 0 ? (
          <Card>
            <p className="text-sm text-muted">Import a pool above to discover 2nd-degree candidates with named intro paths.</p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {candidates.map((cand, i) => (
              <Card key={`${cand.contact.id ?? cand.contact.fullName}-${i}`} className="flex flex-col gap-2">
                <p className="font-heading text-base font-semibold">{cand.contact.fullName}</p>
                {cand.contact.company && (
                  <p className="text-sm text-muted">
                    {cand.contact.position ? `${cand.contact.position} at ` : ''}
                    {cand.contact.company}
                  </p>
                )}
                <p className="text-sm text-text">
                  {cand.via.length > 0 ? `via ${cand.via.map((v) => v.fullName).join(', ')}` : cand.reason}
                </p>
                <p className="text-xs text-muted">{cand.reason}</p>
                <button
                  type="button"
                  onClick={() => void draftIntro(cand)}
                  className="mt-1 self-start rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-bg hover:opacity-90"
                >
                  Draft intro request
                </button>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Modal
        open={draftCandidate !== null}
        title={draftCandidate ? `Intro path to ${draftCandidate.contact.fullName}` : ''}
        onClose={() => setDraftCandidate(null)}
      >
        {draftLoading ? (
          <p className="text-sm text-muted">Drafting…</p>
        ) : (
          <pre className="whitespace-pre-wrap font-body text-sm text-text">{draftText}</pre>
        )}
      </Modal>
    </div>
  )
}
