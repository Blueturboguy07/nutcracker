import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import Card from '../components/Card'
import Countdown from '../components/Countdown'
import Modal from '../components/Modal'
import StatTile from '../components/StatTile'
import { useAgentSettings } from '../components/useAgentSettings'
import { db } from '../lib/db'
import { FEATURED_EVENT_ID } from '../lib/seed'
import { useNutcrackerStore } from '../lib/store'
import type { Profile, RadarItem } from '../lib/types'
import { runTask } from '../modules/agent/tasks'
import { coffeeRadar, secondDegree } from '../modules/graph'

const EMPTY_PROFILE: Profile = { name: '', headline: '', about: '', goal: '', city: '', links: [] }

/**
 * Module-scoped (not a ref) so it survives this screen unmounting: the
 * first-run bounce to onboarding must happen at most once per page load.
 * Onboard always writes a profile row now, even on "skip", so this is a
 * second line of defence against re-entering that redirect.
 */
let autoOnboardSent = false

export default function Dashboard() {
  const navigate = useNavigate()
  const profile = useNutcrackerStore((s) => s.profile)
  const profileLoaded = useNutcrackerStore((s) => s.profileLoaded)
  const activeEventId = useNutcrackerStore((s) => s.activeEventId)
  const settings = useAgentSettings()

  useEffect(() => {
    if (profileLoaded && !profile && !autoOnboardSent) {
      autoOnboardSent = true
      navigate('/onboard')
    }
  }, [profileLoaded, profile, navigate])

  const contacts = useLiveQuery(() => db.contacts.toArray(), []) ?? []
  const pools = useLiveQuery(() => db.pools.toArray(), []) ?? []
  const event = useLiveQuery(() => db.events.get(activeEventId ?? FEATURED_EVENT_ID), [activeEventId])

  const mine = useMemo(() => contacts.filter((c) => c.owner === 'me'), [contacts])
  const pooled = useMemo(() => contacts.filter((c) => c.owner !== 'me'), [contacts])

  const secondDeg = useMemo(() => secondDegree(mine, pooled), [mine, pooled])
  const radar = useMemo(() => coffeeRadar(mine, pooled, profile?.goal ?? ''), [mine, pooled, profile])
  const top3 = radar.slice(0, 3)

  const [draftItem, setDraftItem] = useState<RadarItem | null>(null)
  const [draftText, setDraftText] = useState('')
  const [draftLoading, setDraftLoading] = useState(false)

  async function draftFor(item: RadarItem) {
    setDraftItem(item)
    setDraftText('')
    setDraftLoading(true)
    const result = await runTask(settings, 'coffeeChatPlan', { radarItem: item })
    setDraftText(result.text)
    setDraftLoading(false)
  }

  const [diagOpen, setDiagOpen] = useState(false)
  const [diagText, setDiagText] = useState('')
  const [diagLoading, setDiagLoading] = useState(false)

  async function runDiagnosis() {
    setDiagOpen(true)
    setDiagText('')
    setDiagLoading(true)
    const result = await runTask(settings, 'profileDiagnosis', { profile: profile ?? EMPTY_PROFILE })
    setDiagText(result.text)
    setDiagLoading(false)
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-heading text-2xl font-semibold">Dashboard</h1>
        <button
          type="button"
          onClick={() => void runDiagnosis()}
          className="rounded-xl bg-surface2 px-4 py-2 text-sm font-medium text-text hover:bg-border"
        >
          Diagnose my profile
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatTile label="Contacts" value={mine.length} />
        <StatTile label="Pools" value={pools.length} />
        <StatTile label="2nd-degree reach" value={secondDeg.length} />
      </div>

      {event && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-wide text-muted">Featured event</p>
              <h2 className="font-heading text-xl font-semibold">{event.name}</h2>
              <p className="text-sm text-muted">{event.venue}</p>
            </div>
            <div className="text-right">
              <p className="font-heading text-lg font-semibold text-accent">
                <Countdown startAt={event.startAt} endAt={event.endAt} />
              </p>
              <button type="button" onClick={() => navigate('/event')} className="mt-2 text-sm text-accent2 hover:underline">
                Open event →
              </button>
            </div>
          </div>
        </Card>
      )}

      <div>
        <h2 className="mb-3 font-heading text-lg font-semibold">Coffee Chat Radar</h2>
        {top3.length === 0 ? (
          <Card>
            <p className="text-sm text-muted">Import contacts and set a goal to populate your radar.</p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {top3.map((item, i) => (
              <Card key={`${item.contact.id ?? item.contact.fullName}-${i}`} className="flex flex-col gap-3" data-testid="radar-card">
                <div>
                  <p className="text-xs uppercase tracking-wide text-muted">{item.kind === 'dormant' ? 'Dormant tie' : '2nd degree'}</p>
                  <h3 className="font-heading text-base font-semibold">{item.contact.fullName}</h3>
                  {item.contact.company && (
                    <p className="text-sm text-muted">
                      {item.contact.position ? `${item.contact.position} at ` : ''}
                      {item.contact.company}
                    </p>
                  )}
                </div>
                <p className="flex-1 text-sm text-text">{item.reason}</p>
                <button
                  type="button"
                  onClick={() => void draftFor(item)}
                  className="rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-bg hover:opacity-90"
                >
                  Draft it
                </button>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Modal open={draftItem !== null} title={draftItem ? `Draft for ${draftItem.contact.fullName}` : ''} onClose={() => setDraftItem(null)}>
        {draftLoading ? (
          <p className="text-sm text-muted">Drafting…</p>
        ) : (
          <pre className="whitespace-pre-wrap font-body text-sm text-text">{draftText}</pre>
        )}
      </Modal>

      <Modal open={diagOpen} title="Profile diagnosis" onClose={() => setDiagOpen(false)}>
        {diagLoading ? (
          <p className="text-sm text-muted">Diagnosing…</p>
        ) : (
          <pre className="whitespace-pre-wrap font-body text-sm text-text">{diagText}</pre>
        )}
      </Modal>
    </div>
  )
}
