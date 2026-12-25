import type { ReactNode } from 'react'
import { cn } from '@renderer/lib/cn'

export interface PageHeaderProps {
  title: string
  subtitle?: ReactNode
  actions?: ReactNode
  toolbar?: ReactNode
  toolbarEnd?: ReactNode
  className?: string
}

export function PageHeader({
  title,
  subtitle,
  actions,
  toolbar,
  toolbarEnd,
  className
}: PageHeaderProps) {
  const hasToolbar = Boolean(toolbar || toolbarEnd)

  return (
    <header className={cn('flex flex-col gap-4', className)}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[length:var(--fs-h1)] font-bold leading-tight tracking-tight text-[var(--text-primary)]">
            {title}
          </h1>
          {subtitle && (
            <div className="mt-1 text-[length:var(--fs-label)] text-[var(--text-muted)]">
              {subtitle}
            </div>
          )}
        </div>

        {actions && (
          <div className="flex flex-wrap items-center gap-2.5">{actions}</div>
        )}
      </div>

      {hasToolbar && (
        <div className="flex min-h-10 flex-wrap items-center justify-between gap-3 border-t border-[var(--glass-border)] pt-3">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            {toolbar}
          </div>
          {toolbarEnd && (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {toolbarEnd}
            </div>
          )}
        </div>
      )}
    </header>
  )
}
