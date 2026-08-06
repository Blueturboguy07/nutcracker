import { useEffect, useState } from 'react'

function formatRemaining(ms: number): string {
  if (ms <= 0) return '0s'
  const totalSeconds = Math.floor(ms / 1000)
  const days = Math.floor(totalSeconds / 86400)
  const hours = Math.floor((totalSeconds % 86400) / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  const parts: string[] = []
  if (days > 0) parts.push(`${days}d`)
  if (days > 0 || hours > 0) parts.push(`${hours}h`)
  if (days === 0) parts.push(`${minutes}m`)
  if (days === 0 && hours === 0) parts.push(`${seconds}s`)
  return parts.join(' ')
}

/** Live countdown to `startAt`, then "live" through `endAt`, then "ended". Ticks every second. */
export default function Countdown({ startAt, endAt }: { startAt: string; endAt: string }) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const start = new Date(startAt).getTime()
  const end = new Date(endAt).getTime()

  if (Number.isNaN(start) || Number.isNaN(end)) return <span>—</span>
  if (now < start) return <span>Starts in {formatRemaining(start - now)}</span>
  if (now < end) return <span>Live now — ends in {formatRemaining(end - now)}</span>
  return <span className="text-muted">Event ended</span>
}
