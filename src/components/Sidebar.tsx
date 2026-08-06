import { NavLink } from 'react-router-dom'

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard' },
  { to: '/people', label: 'People' },
  { to: '/network', label: 'Network' },
  { to: '/event', label: 'Event' },
  { to: '/digest', label: 'Digest' },
  { to: '/settings', label: 'Settings' },
  { to: '/onboard', label: 'Profile' },
]

export default function Sidebar() {
  return (
    <aside className="flex w-56 shrink-0 flex-col gap-1 border-r border-border bg-surface p-4">
      <div className="mb-6 px-2">
        <span className="font-heading text-lg font-semibold text-accent">Nutcracker</span>
      </div>
      {NAV_ITEMS.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.to === '/'}
          className={({ isActive }) =>
            [
              'rounded-2xl px-3 py-2 text-sm font-medium transition-colors',
              isActive ? 'bg-surface2 text-text' : 'text-muted hover:bg-surface2 hover:text-text',
            ].join(' ')
          }
        >
          {item.label}
        </NavLink>
      ))}
    </aside>
  )
}
