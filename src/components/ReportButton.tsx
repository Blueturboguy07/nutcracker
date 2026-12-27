import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'

import '../lib/publik-report.js'
import pkg from '../../package.json'

// Fixed page names for the report, oldest first.
const visited: string[] = []

/** "Report a Bug": the round button at the top right of every screen. */
export default function ReportButton() {
  const slot = useRef<HTMLDivElement>(null)
  const { pathname } = useLocation()

  useEffect(() => {
    const name = pathname.slice(1) || 'dashboard'
    if (visited[visited.length - 1] !== name) visited.push(name)
  }, [pathname])

  useEffect(
    () =>
      PublikReport.mount({
        app: 'Nutcracker',
        version: pkg.version,
        platform: 'web',
        target: slot.current,
        pages: () => visited,
        colors: {
          bg: 'var(--color-bg)',
          surface: 'var(--color-surface2)',
          text: 'var(--color-text)',
          muted: 'var(--color-muted)',
          line: 'var(--color-border)',
        },
      }),
    [],
  )

  // Its own row, 16 px from the right and 12 px from the top, so that it lies over nothing.
  return <div ref={slot} className="-mt-5 -mr-4 mb-1 flex justify-end" />
}
