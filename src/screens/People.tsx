import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'

import Badge from '../components/Badge'
import Card from '../components/Card'
import Drawer from '../components/Drawer'
import Modal from '../components/Modal'
import { useAgentSettings } from '../components/useAgentSettings'
import { db } from '../lib/db'
import { strengthScore } from '../lib/strength'
import type { Contact } from '../lib/types'
import { runTask } from '../modules/agent/tasks'

type SortKey = 'fullName' | 'company' | 'position' | 'connectedOn' | 'lastTouch' | 'strength'

function fmtDate(iso?: string): string {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString()
}

export default function People() {
  const settings = useAgentSettings()
  const contacts = useLiveQuery(() => db.contacts.where('owner').equals('me').toArray(), []) ?? []

  const [query, setQuery] = useState('')
  const [sortKey, setSortKey] = useState<SortKey>('fullName')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [selected, setSelected] = useState<Contact | null>(null)
  const [notesDraft, setNotesDraft] = useState('')
  const [tagsDraft, setTagsDraft] = useState('')
  const [draftOpen, setDraftOpen] = useState(false)
  const [draftText, setDraftText] = useState('')
  const [draftLoading, setDraftLoading] = useState(false)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    let rows = contacts
    if (q) {
      rows = rows.filter(
        (c) => c.fullName.toLowerCase().includes(q) || c.company.toLowerCase().includes(q) || c.position.toLowerCase().includes(q),
      )
    }
    return [...rows].sort((a, b) => {
      let av: string | number
      let bv: string | number
      if (sortKey === 'strength') {
        av = strengthScore(a)
        bv = strengthScore(b)
      } else {
        av = a[sortKey] || ''
        bv = b[sortKey] || ''
      }
      if (av < bv) return sortDir === 'asc' ? -1 : 1
      if (av > bv) return sortDir === 'asc' ? 1 : -1
      return 0
    })
  }, [contacts, query, sortKey, sortDir])

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  function openContact(c: Contact) {
    setSelected(c)
    setNotesDraft(c.notes)
    setTagsDraft(c.tags.join(', '))
  }

  /**
   * Full-record `put` rather than `update`: `Contact.tags: string[]` doesn't
   * satisfy Dexie's dotted-path `UpdateSpec` typing, and `selected` is
   * always a complete row straight out of the live query.
   */
  async function persist(patch: Partial<Contact>) {
    if (!selected?.id) return
    const next: Contact = { ...selected, ...patch }
    await db.contacts.put(next)
    setSelected(next)
  }

  async function saveDetails() {
    const tags = tagsDraft
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean)
    await persist({ notes: notesDraft, tags })
  }

  async function logTouch() {
    await persist({ lastTouch: new Date().toISOString() })
  }

  async function draftFollowUp() {
    if (!selected) return
    setDraftOpen(true)
    setDraftText('')
    setDraftLoading(true)
    // A People contact came from a CSV import, not from a room — so this
    // goes out with `event: null` and `followUpDraft` writes a reconnect
    // message instead of claiming you met at an event you may never have
    // attended. Event-scoped follow-ups live on the Event screen.
    const result = await runTask(settings, 'followUpDraft', {
      metEntry: {
        eventApiId: '',
        guestName: selected.fullName,
        note: selected.notes,
        createdAt: new Date().toISOString(),
      },
      event: null,
    })
    setDraftText(result.text)
    setDraftLoading(false)
  }

  const columns: Array<{ key: SortKey; label: string }> = [
    { key: 'fullName', label: 'Name' },
    { key: 'company', label: 'Company' },
    { key: 'position', label: 'Position' },
    { key: 'connectedOn', label: 'Connected' },
    { key: 'lastTouch', label: 'Last touch' },
    { key: 'strength', label: 'Strength' },
  ]

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-heading text-2xl font-semibold">People</h1>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name, company, position…"
          className="w-72 rounded-xl border border-border bg-surface px-3 py-2 text-sm text-text"
        />
      </div>

      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead>
            <tr className="border-b border-border text-xs uppercase tracking-wide text-muted">
              {columns.map((col) => (
                <th key={col.key} className="cursor-pointer select-none px-4 py-3" onClick={() => toggleSort(col.key)}>
                  {col.label}
                  {sortKey === col.key ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={columns.length} className="px-4 py-8 text-center text-muted">
                  No contacts yet — import your LinkedIn export from Onboarding or Network.
                </td>
              </tr>
            )}
            {filtered.map((c) => (
              <tr key={c.id} onClick={() => openContact(c)} className="cursor-pointer border-b border-border/60 hover:bg-surface2">
                <td className="px-4 py-3 font-medium text-text">{c.fullName}</td>
                <td className="px-4 py-3 text-muted">{c.company || '—'}</td>
                <td className="px-4 py-3 text-muted">{c.position || '—'}</td>
                <td className="px-4 py-3 text-muted">{fmtDate(c.connectedOn)}</td>
                <td className="px-4 py-3 text-muted">{fmtDate(c.lastTouch)}</td>
                <td className="px-4 py-3 text-muted">{strengthScore(c).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Drawer open={selected !== null} title={selected?.fullName ?? ''} onClose={() => setSelected(null)}>
        {selected && (
          <div className="flex flex-col gap-4">
            <div className="text-sm text-muted">
              <p>
                {selected.position}
                {selected.position && selected.company ? ' at ' : ''}
                {selected.company}
              </p>
              {selected.email && <p>{selected.email}</p>}
              {selected.linkedinUrl && (
                <a href={selected.linkedinUrl} target="_blank" rel="noreferrer" className="text-accent2 hover:underline">
                  {selected.linkedinUrl}
                </a>
              )}
              <p>
                Connected {fmtDate(selected.connectedOn)} · Last touch {fmtDate(selected.lastTouch)}
              </p>
            </div>

            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">Notes</span>
              <textarea
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                rows={4}
                className="rounded-xl border border-border bg-bg px-3 py-2 text-text"
              />
            </label>

            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">Tags (comma separated)</span>
              <input
                value={tagsDraft}
                onChange={(e) => setTagsDraft(e.target.value)}
                placeholder="priority, mentor, investor, close"
                className="rounded-xl border border-border bg-bg px-3 py-2 text-text"
              />
              <span className="text-xs text-muted">
                priority · mentor · investor · close raise this contact&apos;s strength score and their odds of
                surfacing on the Coffee Radar.
              </span>
            </label>

            <button
              type="button"
              onClick={() => void saveDetails()}
              className="self-start rounded-xl bg-surface2 px-3 py-1.5 text-xs font-medium text-text hover:bg-border"
            >
              Save notes &amp; tags
            </button>

            {selected.tags.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {selected.tags.map((tag) => (
                  <Badge key={tag} tone="accent2">
                    {tag}
                  </Badge>
                ))}
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void logTouch()}
                className="rounded-xl bg-surface2 px-3 py-2 text-sm font-medium text-text hover:bg-border"
              >
                Log touch
              </button>
              <button
                type="button"
                onClick={() => void draftFollowUp()}
                className="rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-bg hover:opacity-90"
              >
                Draft follow-up
              </button>
            </div>
          </div>
        )}
      </Drawer>

      <Modal open={draftOpen} title="Follow-up draft" onClose={() => setDraftOpen(false)}>
        {draftLoading ? (
          <p className="text-sm text-muted">Drafting…</p>
        ) : (
          <pre className="whitespace-pre-wrap font-body text-sm text-text">{draftText}</pre>
        )}
      </Modal>
    </div>
  )
}
