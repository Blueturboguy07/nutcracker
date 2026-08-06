import type { ReactNode } from 'react'

const TONE_CLASS = {
  default: 'bg-surface2 text-text',
  accent: 'bg-accent/20 text-accent',
  accent2: 'bg-accent2/20 text-accent2',
  pop: 'bg-pop/20 text-pop',
  muted: 'bg-surface2 text-muted',
} as const

export type BadgeTone = keyof typeof TONE_CLASS

export default function Badge({ children, tone = 'default' }: { children: ReactNode; tone?: BadgeTone }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${TONE_CLASS[tone]}`}>
      {children}
    </span>
  )
}
