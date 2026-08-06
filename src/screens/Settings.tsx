import { useEffect, useState } from 'react'

import Card from '../components/Card'
import { eraseAll, exportAll, getSettings, saveSettings } from '../lib/db'
import { clearLocalStore, loadDigestHistory } from '../lib/localStore'
import type { AgentProvider } from '../lib/types'

export default function Settings() {
  const [provider, setProvider] = useState<AgentProvider>('none')
  const [apiKey, setApiKey] = useState('')
  const [model, setModel] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [saved, setSaved] = useState(false)
  const [confirmErase, setConfirmErase] = useState(false)

  useEffect(() => {
    void getSettings().then((s) => {
      if (s) {
        setProvider(s.provider)
        setApiKey(s.apiKey)
        setModel(s.model)
      }
    })
  }, [])

  async function save() {
    await saveSettings({ provider, apiKey, model })
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  async function handleExport() {
    // Every Dexie table, plus the localStorage-backed digest history — an
    // "export all" that silently dropped your digests wouldn't be one.
    const data = { ...(await exportAll()), digestHistory: loadDigestHistory() }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `nutcracker-export-${new Date().toISOString().slice(0, 10)}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  async function handleErase() {
    // Clears every Dexie table *and* the localStorage half (digest history,
    // saved guest pastes, active event). Reloading re-runs `seedFeaturedEvent`
    // so the app comes back in its zero-setup state rather than empty.
    await eraseAll()
    clearLocalStore()
    window.location.reload()
  }

  return (
    <div className="flex max-w-xl flex-col gap-6">
      <h1 className="font-heading text-2xl font-semibold">Settings</h1>

      <Card className="flex flex-col gap-4">
        <h2 className="font-heading text-lg font-semibold">AI provider</h2>
        <p className="text-sm text-muted">
          Bring your own key. Every feature works fully offline with local heuristics if you leave this on
          &quot;None&quot; — your key never leaves your browser.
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
              <div className="flex gap-2">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  className="flex-1 rounded-xl border border-border bg-bg px-3 py-2 text-text"
                  placeholder="sk-..."
                />
                <button type="button" onClick={() => setShowKey((v) => !v)} className="rounded-xl bg-surface2 px-3 py-2 text-sm text-text hover:bg-border">
                  {showKey ? 'Hide' : 'Show'}
                </button>
              </div>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">Model override</span>
              <input
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="claude-sonnet-5"
                className="rounded-xl border border-border bg-bg px-3 py-2 text-text"
              />
            </label>
          </>
        )}

        <div className="flex items-center gap-3">
          <button type="button" onClick={() => void save()} className="self-start rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-bg hover:opacity-90">
            Save
          </button>
          {saved && <span className="text-sm text-accent">Saved.</span>}
        </div>
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="font-heading text-lg font-semibold">Your data</h2>
        <p className="text-sm text-muted">Everything lives in this browser&apos;s IndexedDB. Export it anytime, or erase it completely.</p>
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => void handleExport()} className="rounded-xl bg-surface2 px-4 py-2 text-sm font-medium text-text hover:bg-border">
            Export all data
          </button>
          {!confirmErase ? (
            <button type="button" onClick={() => setConfirmErase(true)} className="rounded-xl border border-pop/40 px-4 py-2 text-sm font-medium text-pop hover:bg-pop/10">
              Erase all data
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-sm text-pop">Are you sure? This cannot be undone.</span>
              <button type="button" onClick={() => void handleErase()} className="rounded-xl bg-pop px-3 py-1.5 text-sm font-semibold text-bg hover:opacity-90">
                Yes, erase everything
              </button>
              <button type="button" onClick={() => setConfirmErase(false)} className="rounded-xl bg-surface2 px-3 py-1.5 text-sm text-text hover:bg-border">
                Cancel
              </button>
            </div>
          )}
        </div>
      </Card>
    </div>
  )
}
