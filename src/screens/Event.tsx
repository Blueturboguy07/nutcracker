import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'

import Badge, { type BadgeTone } from '../components/Badge'
import Card from '../components/Card'
import Countdown from '../components/Countdown'
import Modal from '../components/Modal'
import { useAgentSettings } from '../components/useAgentSettings'
import { db } from '../lib/db'
import { loadGuestPasteRaw, saveActiveEventId, saveGuestPasteRaw } from '../lib/localStore'
import { useNutcrackerStore } from '../lib/store'
import type { Bridge, LumaEvent, MetEntry } from '../lib/types'
import { runTask } from '../modules/agent/tasks'
import { type GuestInput, bridges, coffeeRadar } from '../modules/graph'
import { fetchEvent, parseEventHtmlPaste, parseGuestPaste } from '../modules/luma'

const DEGREE_TONE: Record<Bridge['degree'], BadgeTone> = {
  '1st': 'accent',
  '2nd': 'accent2',
  warm: 'muted',
}

const DEGREE_WEIGHT: Record<Bridge['degree'], number> = { '1st': 3, '2nd': 2, warm: 0.5 }

/**
 * Separators people actually paste between a guest's name and their company
 * on Luma's guest modal ("Jane Doe — Founder at Acme"). Split on these first
 * so the *name* handed to `parseGuestPaste` stays matchable, and keep the
 * tail as a company signal — that tail is the only way a `warm`
 * company-overlap bridge can ever be produced from a pasted list.
 */
const NAME_COMPANY_SEPARATOR = /\s+(?:—|–|\||·|@|-)\s+/

interface SplitGuestLine {
  name: string
  company?: string
}

function splitGuestLines(raw: string): SplitGuestLine[] {
  const lines: SplitGuestLine[] = []
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed) continue

    const parts = trimmed.split(NAME_COMPANY_SEPARATOR)
    const name = parts[0]?.trim() ?? ''
    const company = parts.slice(1).join(' ').trim()

    if (parts.length >= 2 && name && company) lines.push({ name, company })
    else lines.push({ name: trimmed })
  }
  return lines
}

/** The paste with any "— Company" tails removed, ready for `parseGuestPaste`. */
function namesOnly(raw: string): string {
  return splitGuestLines(raw)
    .map((line) => line.name)
    .join('\n')
}

function linkedinHref(path: string): string {
  if (!path) return ''
  return path.startsWith('http') ? path : `https://www.linkedin.com${path}`
}

function PersonCard({ name, avatarUrl, linkedin, bridge }: { name: string; avatarUrl?: string; linkedin?: string; bridge?: Bridge }) {
  const href = linkedinHref(linkedin ?? '')
  return (
    <Card className="flex items-center gap-3 p-4">
      {avatarUrl ? (
        <img src={avatarUrl} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
      ) : (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface2 font-heading text-sm text-muted">
          {name.trim().charAt(0).toUpperCase()}
        </div>
      )}
      <div className="min-w-0 flex-1">
        {href ? (
          <a href={href} target="_blank" rel="noreferrer" className="font-medium text-text hover:text-accent">
            {name}
          </a>
        ) : (
          <p className="truncate font-medium text-text">{name}</p>
        )}
        {bridge && (
          <Badge tone={DEGREE_TONE[bridge.degree]}>
            {bridge.degree === '1st'
              ? 'You know them'
              : bridge.degree === '2nd'
                ? `via ${bridge.contact?.owner}`
                : 'Warm path'}
          </Badge>
        )}
      </div>
    </Card>
  )
}

export default function Event() {
  const activeEventId = useNutcrackerStore((s) => s.activeEventId)
  const setActiveEventId = useNutcrackerStore((s) => s.setActiveEventId)
  const profile = useNutcrackerStore((s) => s.profile)
  const settings = useAgentSettings()

  const event = useLiveQuery(() => (activeEventId ? db.events.get(activeEventId) : undefined), [activeEventId])
  const allEvents = useLiveQuery(() => db.events.toArray(), []) ?? []
  const contacts = useLiveQuery(() => db.contacts.toArray(), []) ?? []
  const guestListRows =
    useLiveQuery(() => (activeEventId ? db.guestLists.where('eventApiId').equals(activeEventId).toArray() : []), [activeEventId]) ?? []
  const metEntries =
    useLiveQuery(() => (activeEventId ? db.metEntries.where('eventApiId').equals(activeEventId).toArray() : []), [activeEventId]) ?? []

  const mine = useMemo(() => contacts.filter((c) => c.owner === 'me'), [contacts])
  const pooled = useMemo(() => contacts.filter((c) => c.owner !== 'me'), [contacts])

  const latestGuestList = useMemo(() => {
    if (guestListRows.length === 0) return null
    return [...guestListRows].sort((a, b) => (a.pastedAt < b.pastedAt ? 1 : -1))[0]
  }, [guestListRows])

  // ---------------------------------------------------------------------
  // Guest paste (names in Dexie per the data model; the raw text alongside
  // it in localStorage, purely to recover company suffixes after a refresh)
  // ---------------------------------------------------------------------
  const [pasteText, setPasteText] = useState('')
  const [savedRaw, setSavedRaw] = useState('')
  const [parsedCount, setParsedCount] = useState<number | null>(null)

  useEffect(() => {
    const stored = activeEventId ? loadGuestPasteRaw(activeEventId) : ''
    setPasteText(stored)
    setSavedRaw(stored)
    setParsedCount(null)
  }, [activeEventId])

  const companyByName = useMemo(() => {
    const map = new Map<string, string>()
    for (const line of splitGuestLines(savedRaw)) {
      if (line.company) map.set(line.name.toLowerCase(), line.company)
    }
    return map
  }, [savedRaw])

  const roomGuests = useMemo<GuestInput[]>(() => {
    const seen = new Set<string>()
    const guests: GuestInput[] = []

    function push(name: string, company?: string) {
      const key = name.trim().toLowerCase()
      if (!key || seen.has(key)) return
      seen.add(key)
      guests.push(company ? { name, company } : name)
    }

    for (const host of event?.hosts ?? []) push(host.name)
    for (const guest of event?.featuredGuests ?? []) push(guest.name)
    for (const name of latestGuestList?.names ?? []) push(name, companyByName.get(name.trim().toLowerCase()))

    return guests
  }, [event, latestGuestList, companyByName])

  const roomBridges = useMemo(() => bridges(roomGuests, contacts), [roomGuests, contacts])
  const bridgeByName = useMemo(() => new Map(roomBridges.map((b) => [b.name, b])), [roomBridges])

  const radar = useMemo(() => coffeeRadar(mine, pooled, profile?.goal ?? ''), [mine, pooled, profile])
  const radarScoreByName = useMemo(() => {
    const map = new Map<string, number>()
    for (const item of radar) map.set(item.contact.fullName, item.score)
    return map
  }, [radar])

  const whoToMeet = useMemo(
    () =>
      [...roomBridges]
        .map((b) => ({ ...b, score: DEGREE_WEIGHT[b.degree] + (radarScoreByName.get(b.name) ?? 0) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 10),
    [roomBridges, radarScoreByName],
  )

  async function parseAndSave() {
    if (!activeEventId) return
    const names = parseGuestPaste(namesOnly(pasteText))
    setParsedCount(names.length)
    setSavedRaw(pasteText)
    saveGuestPasteRaw(activeEventId, pasteText)
    await db.guestLists.add({ eventApiId: activeEventId, names, pastedAt: new Date().toISOString() })
  }

  // ---------------------------------------------------------------------
  // Loading another Luma event (live via the proxy, or from a pasted page)
  // ---------------------------------------------------------------------
  const [eventQuery, setEventQuery] = useState('')
  const [htmlPaste, setHtmlPaste] = useState('')
  const [loadBusy, setLoadBusy] = useState(false)
  const [loadMsg, setLoadMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  async function activate(loaded: LumaEvent) {
    await db.events.put(loaded)
    setActiveEventId(loaded.apiId)
    saveActiveEventId(loaded.apiId)
  }

  async function loadLive() {
    if (!eventQuery.trim()) return
    setLoadBusy(true)
    setLoadMsg(null)
    const fetched = await fetchEvent(eventQuery)
    setLoadBusy(false)

    if (!fetched) {
      setLoadMsg({
        tone: 'error',
        text: "Couldn't load that one live — Luma's API sends no CORS headers, so the live path only works where /api/luma is served (vite dev or a Vercel deploy). Paste the event page's HTML below instead.",
      })
      return
    }

    await activate(fetched)
    setEventQuery('')
    setLoadMsg({ tone: 'ok', text: `Loaded "${fetched.name}" live from Luma.` })
  }

  async function loadFromHtml() {
    const parsed = parseEventHtmlPaste(htmlPaste)
    if (!parsed) {
      setLoadMsg({
        tone: 'error',
        text: "That paste didn't contain a Luma page's embedded event data. Open the event page, view source, and copy the whole document.",
      })
      return
    }

    await activate(parsed)
    setHtmlPaste('')
    setLoadMsg({ tone: 'ok', text: `Loaded "${parsed.name}" from the pasted page.` })
  }

  function switchEvent(apiId: string) {
    setActiveEventId(apiId)
    saveActiveEventId(apiId)
  }

  // ---------------------------------------------------------------------
  // Agent panels
  // ---------------------------------------------------------------------
  const [gamePlanOpen, setGamePlanOpen] = useState(false)
  const [gamePlanText, setGamePlanText] = useState('')
  const [gamePlanLoading, setGamePlanLoading] = useState(false)

  async function generateGamePlan() {
    if (!event) return
    setGamePlanOpen(true)
    setGamePlanText('')
    setGamePlanLoading(true)
    const result = await runTask(settings, 'eventGamePlan', {
      event,
      bridges: roomBridges,
      goal: profile?.goal ?? '',
      guestNames: latestGuestList?.names ?? [],
    })
    setGamePlanText(result.text)
    setGamePlanLoading(false)
  }

  const [followUpFor, setFollowUpFor] = useState<MetEntry | null>(null)
  const [followUpText, setFollowUpText] = useState('')
  const [followUpLoading, setFollowUpLoading] = useState(false)

  async function draftFollowUp(met: MetEntry) {
    if (!event) return
    setFollowUpFor(met)
    setFollowUpText('')
    setFollowUpLoading(true)
    const result = await runTask(settings, 'followUpDraft', { metEntry: met, event })
    setFollowUpText(result.text)
    setFollowUpLoading(false)
  }

  // Ticks so the screen flips into post-event mode the moment the event ends,
  // without needing a refresh — tonight's demo runs straight through `endAt`.
  const [nowTs, setNowTs] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNowTs(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  const isPostEvent = event ? nowTs > new Date(event.endAt).getTime() : false

  const [metName, setMetName] = useState('')
  const [metNote, setMetNote] = useState('')

  async function logMet() {
    if (!activeEventId || !metName.trim()) return
    await db.metEntries.add({ eventApiId: activeEventId, guestName: metName.trim(), note: metNote.trim(), createdAt: new Date().toISOString() })
    setMetName('')
    setMetNote('')
  }

  const eventSourceCard = (
    <Card className="flex flex-col gap-3">
      <h2 className="font-heading text-lg font-semibold">Load another Luma event</h2>
      <p className="text-sm text-muted">
        The featured event above is baked in and works offline. To work a different room, fetch it live (needs
        <code className="mx-1">/api/luma</code>, i.e. <code>vite dev</code> or a Vercel deploy) or paste the event
        page&apos;s HTML — both end up in the same local database.
      </p>

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-1 flex-col gap-1 text-sm">
          <span className="text-muted">Luma URL or slug</span>
          <input
            value={eventQuery}
            onChange={(e) => setEventQuery(e.target.value)}
            placeholder="lu.ma/ai-startup-pitch"
            className="rounded-xl border border-border bg-bg px-3 py-2 text-text"
          />
        </label>
        <button
          type="button"
          disabled={loadBusy || !eventQuery.trim()}
          onClick={() => void loadLive()}
          className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-bg hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {loadBusy ? 'Fetching…' : 'Fetch live'}
        </button>
      </div>

      <details className="text-sm">
        <summary className="cursor-pointer text-muted hover:text-text">Paste the event page instead</summary>
        <textarea
          value={htmlPaste}
          onChange={(e) => setHtmlPaste(e.target.value)}
          rows={4}
          placeholder="Paste the full HTML of the Luma event page…"
          className="mt-2 w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm text-text"
        />
        <button
          type="button"
          disabled={!htmlPaste.trim()}
          onClick={() => void loadFromHtml()}
          className="mt-2 rounded-xl bg-surface2 px-4 py-2 text-sm font-medium text-text hover:bg-border disabled:cursor-not-allowed disabled:opacity-40"
        >
          Parse pasted page
        </button>
      </details>

      {loadMsg && <p className={`text-sm ${loadMsg.tone === 'ok' ? 'text-accent' : 'text-pop'}`}>{loadMsg.text}</p>}

      {allEvents.length > 1 && (
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">Showing</span>
          <select
            value={activeEventId ?? ''}
            onChange={(e) => switchEvent(e.target.value)}
            className="rounded-xl border border-border bg-bg px-3 py-2 text-text"
          >
            {allEvents.map((e) => (
              <option key={e.apiId} value={e.apiId}>
                {e.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </Card>
  )

  if (!event) {
    return (
      <div className="flex flex-col gap-6">
        <h1 className="font-heading text-2xl font-semibold">Event</h1>
        <p className="text-sm text-muted">No event loaded yet.</p>
        {eventSourceCard}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <p className="text-xs uppercase tracking-wide text-muted">{isPostEvent ? 'Post-event' : 'Featured event'}</p>
        <h1 className="font-heading text-2xl font-semibold">{event.name}</h1>
        <p className="mt-1 text-sm text-muted">
          {event.venue}
          {event.venue && event.city ? ' · ' : ''}
          {event.city}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-4 text-sm">
          <span className="font-medium text-accent">
            <Countdown startAt={event.startAt} endAt={event.endAt} />
          </span>
          <span className="text-muted">{event.guestCount} guests</span>
          <div className="flex flex-wrap gap-2">
            {event.ticketTypes.map((t) => (
              <Badge key={t.name}>
                {t.numGuests} {t.name}
              </Badge>
            ))}
          </div>
        </div>
      </Card>

      {event.hosts.length > 0 && (
        <div>
          <h2 className="mb-3 font-heading text-lg font-semibold">Hosts</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
            {event.hosts.map((h) => (
              <PersonCard key={h.name} name={h.name} avatarUrl={h.avatarUrl} linkedin={h.linkedin} bridge={bridgeByName.get(h.name)} />
            ))}
          </div>
        </div>
      )}

      {event.featuredGuests.length > 0 && (
        <div>
          <h2 className="mb-3 font-heading text-lg font-semibold">Featured guests</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
            {event.featuredGuests.map((g) => (
              <PersonCard key={g.name} name={g.name} avatarUrl={g.avatarUrl} bridge={bridgeByName.get(g.name)} />
            ))}
          </div>
        </div>
      )}

      <Card className="flex flex-col gap-3">
        <h2 className="font-heading text-lg font-semibold">Guest list</h2>
        <p className="text-sm text-muted">
          Copy names from the Luma guest modal and paste them here to unlock bridge matches for the whole room. One
          name per line; a <code>Name — Company</code> line also unlocks warm company-overlap paths.
        </p>
        <textarea
          value={pasteText}
          onChange={(e) => setPasteText(e.target.value)}
          rows={5}
          placeholder={'Jane Doe\nJohn Smith — Acme\n...'}
          className="rounded-xl border border-border bg-bg px-3 py-2 text-sm text-text"
        />
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void parseAndSave()}
            className="self-start rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-bg hover:opacity-90"
          >
            Parse guest list
          </button>
          {parsedCount !== null && <span className="text-sm text-accent">Parsed {parsedCount} names.</span>}
          {latestGuestList && parsedCount === null && <span className="text-sm text-muted">{latestGuestList.names.length} names saved.</span>}
        </div>
      </Card>

      <Card className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="font-heading text-lg font-semibold">Who to meet</h2>
          <button
            type="button"
            onClick={() => void generateGamePlan()}
            className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-bg hover:opacity-90"
          >
            Game Plan
          </button>
        </div>
        {whoToMeet.length === 0 ? (
          <p className="text-sm text-muted">
            {latestGuestList
              ? `None of the ${latestGuestList.names.length} pasted names match your contacts or pools yet — import a friend's pool on the Network screen to open up 2nd-degree paths into this room.`
              : 'Paste the guest list above to generate a ranked who-to-meet list.'}
          </p>
        ) : (
          <ol className="flex flex-col gap-2">
            {whoToMeet.map((b, i) => (
              <li key={`${b.name}-${i}`} className="flex items-center justify-between gap-3 rounded-xl border border-border/60 px-3 py-2">
                <div>
                  <p className="text-sm font-medium text-text">
                    {i + 1}. {b.name}
                  </p>
                  <p className="text-xs text-muted">{b.reason}</p>
                </div>
                <Badge tone={DEGREE_TONE[b.degree]}>{b.degree}</Badge>
              </li>
            ))}
          </ol>
        )}
      </Card>

      {isPostEvent && (
        <Card className="flex flex-col gap-4">
          <h2 className="font-heading text-lg font-semibold">Who did you meet?</h2>
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">Name</span>
              <input value={metName} onChange={(e) => setMetName(e.target.value)} className="w-56 rounded-xl border border-border bg-bg px-3 py-2 text-text" />
            </label>
            <label className="flex flex-1 flex-col gap-1 text-sm">
              <span className="text-muted">Note</span>
              <input
                value={metNote}
                onChange={(e) => setMetNote(e.target.value)}
                placeholder="What you talked about"
                className="rounded-xl border border-border bg-bg px-3 py-2 text-text"
              />
            </label>
            <button type="button" onClick={() => void logMet()} className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-bg hover:opacity-90">
              Log
            </button>
          </div>

          <div className="flex flex-col gap-2">
            {metEntries.length === 0 && <p className="text-sm text-muted">No one logged yet.</p>}
            {metEntries.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-3 rounded-xl border border-border/60 px-3 py-2">
                <div>
                  <p className="text-sm font-medium text-text">{m.guestName}</p>
                  {m.note && <p className="text-xs text-muted">{m.note}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => void draftFollowUp(m)}
                  className="rounded-xl bg-surface2 px-3 py-1.5 text-xs font-medium text-text hover:bg-border"
                >
                  Draft follow-up
                </button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {eventSourceCard}

      <Modal open={gamePlanOpen} title="Game plan" onClose={() => setGamePlanOpen(false)}>
        {gamePlanLoading ? (
          <p className="text-sm text-muted">Building your game plan…</p>
        ) : (
          <pre className="whitespace-pre-wrap font-body text-sm text-text">{gamePlanText}</pre>
        )}
      </Modal>

      <Modal open={followUpFor !== null} title={followUpFor ? `Follow-up for ${followUpFor.guestName}` : ''} onClose={() => setFollowUpFor(null)}>
        {followUpLoading ? (
          <p className="text-sm text-muted">Drafting…</p>
        ) : (
          <pre className="whitespace-pre-wrap font-body text-sm text-text">{followUpText}</pre>
        )}
      </Modal>
    </div>
  )
}
