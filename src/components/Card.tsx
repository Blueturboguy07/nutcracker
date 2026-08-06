import type { ComponentPropsWithoutRef } from 'react'

export default function Card({ children, className = '', ...rest }: ComponentPropsWithoutRef<'div'>) {
  return (
    <div className={`rounded-2xl border border-border bg-surface p-6 ${className}`} {...rest}>
      {children}
    </div>
  )
}
