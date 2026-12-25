import type { KeyboardEvent, ReactNode } from 'react'
import { EyeOff, Play } from 'lucide-react'
import { cn } from '@renderer/lib/cn'

export const POSTER_GRID_CLASS =
  'grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-x-5 gap-y-6'

export interface PosterCardProps {
  title: string
  subtitle?: string
  meta?: string
  metaTitle?: string
  coverUrl?: string | null
  masked?: boolean
  badges?: ReactNode
  progress?: number
  fallbackIcon?: ReactNode
  onClick?: () => void
  onPlay?: () => void
  playLabel?: string
  secondaryAction?: ReactNode
  showPlayButton?: boolean
  className?: string
}

export function PosterCard({
  title,
  subtitle,
  meta,
  metaTitle,
  coverUrl,
  masked = false,
  badges,
  progress,
  fallbackIcon,
  onClick,
  onPlay,
  playLabel = '开始播放',
  secondaryAction,
  showPlayButton = true,
  className
}: PosterCardProps) {
  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onClick?.()
    }
  }

  const hasProgress = typeof progress === 'number' && progress > 0

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={handleKeyDown}
      className={cn(
        'group flex cursor-pointer flex-col text-left outline-none focus-visible:[&_.poster-cover]:ring-2 focus-visible:[&_.poster-cover]:ring-[var(--accent-color)]',
        className
      )}
    >
      {/* 2:3 无边框封面容器：悬停上浮 4px + 阴影加深 + 显示播放按钮 */}
      <div className="poster-cover relative aspect-[2/3] w-full overflow-hidden rounded-[var(--r-md)] bg-[var(--surface-subtle)] transition-[transform,box-shadow] duration-200 ease-out group-hover:-translate-y-1">
        {coverUrl ? (
          <img
            src={coverUrl}
            alt={title}
            loading="lazy"
            className={cn(
              'h-full w-full object-cover transition duration-300 ease-out group-hover:scale-[1.03]',
              masked && 'scale-110 blur-xl'
            )}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2.5 bg-gradient-to-br from-[var(--accent-soft)] to-[var(--surface-subtle)] p-4 text-center">
            {fallbackIcon}
            <span className="line-clamp-2 text-[length:var(--fs-label)] font-medium text-[var(--text-secondary)]">
              {title}
            </span>
          </div>
        )}

        {masked && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35">
            <span className="flex items-center gap-1 rounded-[var(--r-sm)] bg-black/75 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
              <EyeOff className="h-3 w-3" />
              隐私模糊
            </span>
          </div>
        )}

        {/* 左上角统一角标区 */}
        {badges && (
          <div className="pointer-events-none absolute top-2 left-2 z-10 flex max-w-[calc(100%-16px)] flex-wrap items-center gap-1.5">
            {badges}
          </div>
        )}

        {/* 悬停交互层：轻暗部渐变 + 播放按钮 + 可选次级动作 */}
        {(showPlayButton || secondaryAction) && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-end justify-between bg-gradient-to-t from-black/75 via-black/25 to-transparent p-3 pt-10 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
            <div className="pointer-events-auto flex items-center gap-1.5">
              {secondaryAction}
            </div>

            {showPlayButton && (
              <button
                type="button"
                aria-label={playLabel}
                title={playLabel}
                onClick={(e) => {
                  if (onPlay) {
                    e.stopPropagation()
                    onPlay()
                  }
                }}
                style={{ borderRadius: '9999px' }}
                className="accent-btn pointer-events-auto flex h-10 w-10 translate-y-1.5 items-center justify-center shadow-lg transition duration-200 group-hover:translate-y-0 cursor-pointer"
              >
                <Play className="h-4 w-4 translate-x-[1px] fill-current" />
              </button>
            )}
          </div>
        )}

        {/* 底部极细观看进度条（不叠文字） */}
        {hasProgress && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[3px] bg-black/40">
            <div
              className="h-full bg-[var(--accent-color)] transition-[width] duration-300"
              style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
            />
          </div>
        )}
      </div>

      {/* 封面下方文字区：两行（14px semibold 标题 + 12px muted 副信息） */}
      <div className="mt-2.5 flex flex-col gap-0.5 px-0.5">
        <div
          title={title}
          className="truncate text-sm font-semibold leading-snug text-[var(--text-primary)] transition-colors group-hover:text-[var(--accent-text)]"
        >
          {title}
        </div>
        {(subtitle || meta) && (
          <div className="flex items-center justify-between gap-2 text-xs leading-snug text-[var(--text-muted)]">
            <span className="min-w-0 truncate" title={subtitle}>
              {subtitle ?? ''}
            </span>
            {meta && (
              <span className="shrink-0 font-medium" title={metaTitle ?? meta}>
                {meta}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
