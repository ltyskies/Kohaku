import type { GamePlayStatus, MetadataSource } from '@shared/types'

export const PLAY_STATUS_LABELS: Record<GamePlayStatus, string> = {
  unplayed: '未开始',
  playing: '攻略中',
  finished: '已通关',
  shelved: '搁置'
}

export const PLAY_STATUS_BADGE_CLASS: Record<GamePlayStatus, string> = {
  unplayed: 'bg-white/10 text-[var(--text-secondary)]',
  playing: 'bg-[var(--accent-soft)] text-[var(--accent-color)]',
  finished: 'bg-emerald-500/20 text-emerald-400',
  shelved: 'bg-amber-500/20 text-amber-400'
}

export const METADATA_SOURCE_LABELS: Record<MetadataSource, string> = {
  vndb: 'VNDB',
  bangumi: 'Bangumi',
  ymgal: 'YMGal'
}

export function formatPlaytime(totalSec: number): string {
  if (!totalSec || totalSec <= 0) return '0 分钟'
  const hours = Math.floor(totalSec / 3600)
  const mins = Math.floor((totalSec % 3600) / 60)
  if (hours === 0) {
    return `${Math.max(1, mins)} 分钟`
  }
  if (mins === 0) {
    return `${hours} 小时`
  }
  return `${hours} 小时 ${mins} 分钟`
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function formatDateTime(ts: number | null): string {
  if (!ts) return '从未'
  const d = new Date(ts)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
