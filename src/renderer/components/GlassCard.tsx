import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '@renderer/lib/cn'

interface GlassCardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode
  subtle?: boolean
  padding?: 'none' | 'sm' | 'md' | 'lg'
}

const PADDING_MAP = {
  none: '',
  sm: 'p-3.5',
  md: 'p-5',
  lg: 'p-6'
} as const

export function GlassCard({
  children,
  subtle = false,
  padding = 'md',
  className,
  ...rest
}: GlassCardProps) {
  return (
    <div
      className={cn(
        subtle ? 'glass-subtle' : 'glass-panel',
        PADDING_MAP[padding],
        className
      )}
      {...rest}
    >
      {children}
    </div>
  )
}
