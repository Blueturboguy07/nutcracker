import { type ChangeEvent, type DragEvent, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import Card from '../components/Card'
import { getProfile, getSettings, saveProfile, saveSettings } from '../lib/db'
import { useNutcrackerStore } from '../lib/store'
import type { AgentProvider, Profile } from '../lib/types'
import { type DetectedParseResult, importContacts, parseContactsCsv } from '../modules/ingest'

const STEPS = ['Goal & profile', 'Import contacts', 'AI key (optional)'] as const

const SOURCE_LABEL: Record<DetectedParseResult['detectedSource'], string> = {
  linkedin: 'LinkedIn export',
  google: 'Google Contacts export',
}

export default function Onboard() {
  const navigate = useNavigate()
  const setProfile = useNutcrackerStore((s) => s.setProfile)
  const setSettingsLoaded = useNutcrackerStore((s) => s.setSettingsLoaded)

  const [step, setStep] = useState(0)
  const [name, setName] = useState('')
  const [headline, setHeadline] = useState('')
  const [goal, setGoal] = useState('')
  const [about, setAbout] = useState('')
  const [city, setCity] = useState('')
  const [links, setLinks] = useState('')

  const [fileName, setFileName] = useState('')
  const [preview, setPreview] = useState<DetectedParseResult | null>(null)
  const [importSummary, setImportSummary] = useState<string | null>(null)
  const [dragActive, setDragActive] = useState(false)

  const [provider, setProvider] = useState<AgentProvider>('none')
  const [apiKey, setApiKey] = useState('')
  const [model, setModel] = useState('')

  useEffect(() => {
    let cancelled = false
    async function load() {
      const [existingProfile, existingSettings] = await Promise.all([getProfile(), getSettings()])
      if (cancelled) return
      if (existingProfile) {
        setName(existingProfile.name)
        setHeadline(existingProfile.headline)
        setGoal(existingProfile.goal)
        setAbout(existingProfile.about)
        setCity(existingProfile.city)
        setLinks(existingProfile.links.join(', '))
      }
      if (existingSettings) {
        setProvider(existingSettings.provider)
        setApiKey(existingSettings.apiKey)
        setModel(existingSettings.model)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [])

  async function handleFile(file: File) {
    const text = await file.text()
    setFileName(file.name)
    // Sniffs LinkedIn vs Google Contacts from the header row so either
    // export can just be dropped in.
    setPreview(parseContactsCsv(text))
    setImportSummary(null)
  }

  function onFileInput(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (file) void handleFile(file)
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragActive(false)
    const file = e.dataTransfer.files?.[0]
    if (file) void handleFile(file)
  }

  async function handleImport() {
    if (!preview) return
    const summary = await importContacts(preview.rows, 'me')
    setImportSummary(`Imported ${summary.imported}, updated ${summary.updated}, skipped ${summary.skipped}.`)
  }

  function currentProfile(): Omit<Profile, 'id'> {
    return {
      name: name.trim(),
      headline: headline.trim(),
      about: about.trim(),
      goal: goal.trim(),
      city: city.trim(),
      links: links
        .split(',')
        .map((link) => link.trim())
        .filter(Boolean),
    }
  }

  /**
   * Persists the profile row. Called by every exit from this screen —
   * including "skip" — because Dashboard sends users here whenever no
   * profile row exists, so skipping without writing one would bounce them
   * straight back and trap them in a redirect loop.
   */
  async function persistProfile(): Promise<void> {
    const next = currentProfile()
    await saveProfile(next)
    setProfile(next)
  }

  async function saveStep1AndContinue() {
    await persistProfile()
    setStep(1)
  }

  async function skipOnboarding() {
    await persistProfile()
    navigate('/')
  }

  async function finish() {
    await persistProfile()
    await saveSettings({ provider, apiKey, model })
    setSettingsLoaded(true)
    navigate('/')
  }

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-8 flex items-center gap-2">
        {STEPS.map((label, i) => (
          <div key={label} className="flex flex-1 items-center gap-2">
            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
                i === step ? 'bg-accent text-bg' : i < step ? 'bg-accent2 text-bg' : 'bg-surface2 text-muted'
              }`}
            >
              {i + 1}
            </div>
            {i < STEPS.length - 1 && <div className="h-px flex-1 bg-border" />}
          </div>
        ))}
      </div>

      <h1 className="mb-1 font-heading text-2xl font-semibold">{STEPS[step]}</h1>
      <p className="mb-6 text-sm text-muted">
        Step {step + 1} of {STEPS.length}. You can skip and finish this later in Settings.
      </p>

      {step === 0 && (
        <Card className="flex flex-col gap-4">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">Your name</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded-xl border border-border bg-bg px-3 py-2 text-text"
              placeholder="Ada Lovelace"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">Headline</span>
            <input
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              className="rounded-xl border border-border bg-bg px-3 py-2 text-text"
              placeholder="Founder building AI dev tools"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">Networking goal</span>
            <textarea
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              rows={3}
              className="rounded-xl border border-border bg-bg px-3 py-2 text-text"
              placeholder="Raise a seed round for an AI dev-tools startup"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">About</span>
            <textarea
              value={about}
              onChange={(e) => setAbout(e.target.value)}
              rows={3}
              className="rounded-xl border border-border bg-bg px-3 py-2 text-text"
              placeholder="A couple of sentences of context — it makes every draft sound like you."
            />
          </label>
          <div className="flex flex-wrap gap-4">
            <label className="flex flex-1 flex-col gap-1 text-sm">
              <span className="text-muted">City</span>
              <input
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="rounded-xl border border-border bg-bg px-3 py-2 text-text"
                placeholder="San Francisco"
              />
            </label>
            <label className="flex flex-1 flex-col gap-1 text-sm">
              <span className="text-muted">Links (comma separated)</span>
              <input
                value={links}
                onChange={(e) => setLinks(e.target.value)}
                className="rounded-xl border border-border bg-bg px-3 py-2 text-text"
                placeholder="linkedin.com/in/you, yoursite.com"
              />
            </label>
          </div>
          <div className="flex justify-between pt-2">
            <button type="button" onClick={() => void skipOnboarding()} className="text-sm text-muted hover:text-text">
              Skip onboarding
            </button>
            <button
              type="button"
              onClick={() => void saveStep1AndContinue()}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-bg hover:opacity-90"
            >
              Continue
            </button>
          </div>
        </Card>
      )}

      {step === 1 && (
        <Card className="flex flex-col gap-4">
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setDragActive(true)
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={onDrop}
            className={`flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-8 text-center ${
              dragActive ? 'border-accent bg-accent/5' : 'border-border'
            }`}
          >
            <p className="text-sm text-muted">
              Drop your LinkedIn <code>Connections.csv</code> or Google Contacts export here, or
            </p>
            <label className="cursor-pointer rounded-xl bg-surface2 px-4 py-2 text-sm font-medium text-text hover:bg-border">
              Choose file
              <input type="file" accept=".csv,text/csv" className="hidden" onChange={onFileInput} />
            </label>
            {fileName && <p className="text-xs text-muted">Loaded {fileName}</p>}
          </div>

          {preview && (
            <div className="rounded-xl border border-border bg-bg p-4">
              <p className="mb-2 text-sm text-text">
                Detected a <strong>{SOURCE_LABEL[preview.detectedSource]}</strong> — parsed{' '}
                <strong>{preview.rows.length}</strong> contacts
                {preview.skipped > 0 && `, skipped ${preview.skipped}`}.
              </p>
              {preview.errors.length > 0 && (
                <p className="mb-2 text-xs text-pop">{preview.errors.length} warning(s) during parse.</p>
              )}
              <ul className="max-h-40 space-y-1 overflow-y-auto text-xs text-muted">
                {preview.rows.slice(0, 8).map((row, i) => (
                  <li key={i}>
                    {row.fullName}
                    {row.company ? ` — ${row.company}` : ''}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => void handleImport()}
                className="mt-3 rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-bg hover:opacity-90"
              >
                Import {preview.rows.length} contacts
              </button>
              {importSummary && <p className="mt-2 text-xs text-accent">{importSummary}</p>}
            </div>
          )}

          <div className="flex justify-between pt-2">
            <button type="button" onClick={() => setStep(2)} className="text-sm text-muted hover:text-text">
              Skip this step
            </button>
            <button
              type="button"
              onClick={() => setStep(2)}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-bg hover:opacity-90"
            >
              Continue
            </button>
          </div>
        </Card>
      )}

      {step === 2 && (
        <Card className="flex flex-col gap-4">
          <p className="text-sm text-muted">
            Optional — Nutcracker works fully offline with deterministic drafts. Add a key later anytime in Settings
            for LLM-written drafts.
          </p>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">Provider</span>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value as AgentProvider)}
              className="rounded-xl border border-border bg-bg px-3 py-2 text-text"
            >
              <option value="none">None (local heuristics only)</option>
              <option value="anthropic">Anthropic (API key)</option>
              <option value="anthropic-oauth">Anthropic (claude setup-token)</option>
              <option value="openai">OpenAI</option>
            </select>
          </label>
          {provider !== 'none' && (
            <>
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-muted">API key</span>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  className="rounded-xl border border-border bg-bg px-3 py-2 text-text"
                  placeholder="sk-..."
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-muted">Model override (optional)</span>
                <input
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="rounded-xl border border-border bg-bg px-3 py-2 text-text"
                  placeholder="claude-sonnet-5"
                />
              </label>
            </>
          )}
          <div className="flex justify-between pt-2">
            <button type="button" onClick={() => void finish()} className="text-sm text-muted hover:text-text">
              Skip &amp; finish
            </button>
            <button
              type="button"
              onClick={() => void finish()}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-bg hover:opacity-90"
            >
              Finish
            </button>
          </div>
        </Card>
      )}
    </div>
  )
}
