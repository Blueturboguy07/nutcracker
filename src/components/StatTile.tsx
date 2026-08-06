export default function StatTile({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-5">
      <div className="text-sm text-muted">{label}</div>
      <div className="mt-1 font-heading text-3xl font-semibold text-text">{value}</div>
    </div>
  )
}
