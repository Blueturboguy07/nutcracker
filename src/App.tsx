import { useEffect } from 'react'
import { HashRouter, Route, Routes } from 'react-router-dom'

import ReportButton from './components/ReportButton'
import Sidebar from './components/Sidebar'
import { db, getProfile, getSettings } from './lib/db'
import { loadActiveEventId } from './lib/localStore'
import { FEATURED_EVENT_ID, seedFeaturedEvent } from './lib/seed'
import { useNutcrackerStore } from './lib/store'
import Dashboard from './screens/Dashboard'
import Digest from './screens/Digest'
import Event from './screens/Event'
import Network from './screens/Network'
import Onboard from './screens/Onboard'
import People from './screens/People'
import SettingsScreen from './screens/Settings'

function AppShell() {
  const setProfile = useNutcrackerStore((s) => s.setProfile)
  const setProfileLoaded = useNutcrackerStore((s) => s.setProfileLoaded)
  const setSettingsLoaded = useNutcrackerStore((s) => s.setSettingsLoaded)
  const setActiveEventId = useNutcrackerStore((s) => s.setActiveEventId)

  useEffect(() => {
    let cancelled = false

    async function hydrate() {
      // Bakes the featured Luma event snapshot into `events` on first run, so
      // the Event and Dashboard screens are populated with zero setup and
      // zero network access.
      await seedFeaturedEvent()
      if (cancelled) return

      // Restore whichever event the user last looked at (they may have
      // loaded a second Luma event); fall back to the featured one if that
      // row is gone (e.g. after erase-all).
      const storedEventId = loadActiveEventId()
      const storedEvent = storedEventId ? await db.events.get(storedEventId) : undefined
      if (cancelled) return
      setActiveEventId(storedEvent ? storedEvent.apiId : FEATURED_EVENT_ID)

      const profile = await getProfile()
      if (cancelled) return
      setProfile(profile ?? null)
      setProfileLoaded(true)

      await getSettings()
      if (cancelled) return
      setSettingsLoaded(true)
    }

    void hydrate()
    return () => {
      cancelled = true
    }
  }, [setProfile, setProfileLoaded, setSettingsLoaded, setActiveEventId])

  return (
    <div className="flex min-h-screen bg-bg text-text">
      <Sidebar />
      <main className="flex-1 overflow-y-auto p-8">
        <ReportButton />
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/people" element={<People />} />
          <Route path="/network" element={<Network />} />
          <Route path="/event" element={<Event />} />
          <Route path="/digest" element={<Digest />} />
          <Route path="/settings" element={<SettingsScreen />} />
          <Route path="/onboard" element={<Onboard />} />
        </Routes>
      </main>
    </div>
  )
}

export default function App() {
  return (
    <HashRouter>
      <AppShell />
    </HashRouter>
  )
}
