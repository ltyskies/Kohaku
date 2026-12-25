import { and, desc, eq } from 'drizzle-orm'
import { getDb } from '@main/db/client'
import { animeWatchHistory } from '@main/db/schema'
import { getSettingsBundle } from '@main/services/settings'
import type {
  AnimeSubjectWatchSummary,
  AnimeWatchHistoryRecord,
  SaveWatchProgressInput,
  SaveWatchProgressResult
} from '@shared/types'

type HistoryRow = typeof animeWatchHistory.$inferSelect

function mapRow(row: HistoryRow, threshold: number): AnimeWatchHistoryRecord {
  return {
    bangumiSubjectId: row.bangumiSubjectId,
    episodeId: row.episodeId,
    episodeSort: row.episodeSort ?? null,
    lastSourceId: row.lastSourceId ?? null,
    lastChannel: row.lastChannel ?? null,
    positionSec: row.positionSec,
    durationSec: row.durationSec,
    completed: getWatchStats(row, threshold).completedAt !== null,
    syncedToBgm: row.syncedToBgm === 1,
    updatedAt: row.updatedAt
  }
}

export function getLocalWatchedThreshold(): number {
  try {
    const { general } = getSettingsBundle()
    return Math.min(0.99, Math.max(0.5, general.autoSyncBangumiThreshold || 0.85))
  } catch {
    return 0.85
  }
}

export function isHistoryEpisodeCompleted(
  positionSec: number,
  durationSec: number,
  threshold = getLocalWatchedThreshold()
): boolean {
  if (!Number.isFinite(durationSec) || durationSec <= 30) return false
  if (!Number.isFinite(positionSec) || positionSec <= 0) return false
  return positionSec / durationSec >= threshold || durationSec - positionSec <= 30
}

function viewedSeconds(position: number, duration: number): number {
  return Math.max(0, duration > 0 ? Math.min(position, duration) : position)
}

export function formatLocalDate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

// 旧库没有逐日明细，沿用原统计日期与总量，在下次保存断点时一并写入。
export function getWatchStats(row: HistoryRow, threshold: number) {
  const synced = row.syncedToBgm === 1
  const watchedSec = row.watchedSec ?? (
    synced && row.positionSec <= 0
      ? row.durationSec > 0 ? row.durationSec : 1440
      : viewedSeconds(row.positionSec, row.durationSec)
  )
  const completedAt = row.completedAt ?? (
    synced || isHistoryEpisodeCompleted(row.positionSec, row.durationSec, threshold)
      ? row.updatedAt
      : null
  )
  const watchedAt = row.watchedAt ?? row.updatedAt
  const watchedByDay = row.watchedByDay ?? (
    watchedSec > 0 ? { [formatLocalDate(new Date(watchedAt))]: Math.round(watchedSec) } : {}
  )
  return { watchedSec, watchedAt, watchedByDay, completedAt }
}

export function listWatchHistory(
  bangumiSubjectId?: number
): AnimeWatchHistoryRecord[] {
  const db = getDb()
  const rows =
    typeof bangumiSubjectId === 'number'
      ? db
          .select()
          .from(animeWatchHistory)
          .where(eq(animeWatchHistory.bangumiSubjectId, bangumiSubjectId))
          .orderBy(desc(animeWatchHistory.updatedAt))
          .all()
      : db
          .select()
          .from(animeWatchHistory)
          .orderBy(desc(animeWatchHistory.updatedAt))
          .limit(100)
          .all()

  const threshold = getLocalWatchedThreshold()
  return rows.map((row) => mapRow(row, threshold))
}

export function listWatchSummaries(): AnimeSubjectWatchSummary[] {
  const db = getDb()
  const rows = db
    .select()
    .from(animeWatchHistory)
    .orderBy(desc(animeWatchHistory.updatedAt))
    .all()

  const threshold = getLocalWatchedThreshold()
  const map = new Map<number, AnimeSubjectWatchSummary>()

  for (const row of rows) {
    const completed = getWatchStats(row, threshold).completedAt !== null
    const existing = map.get(row.bangumiSubjectId)
    if (!existing) {
      map.set(row.bangumiSubjectId, {
        bangumiSubjectId: row.bangumiSubjectId,
        watchedEpisodeCount: completed ? 1 : 0,
        latestEpisodeId: row.episodeId,
        latestEpisodeSort: row.episodeSort ?? null,
        latestPositionSec: row.positionSec,
        latestDurationSec: row.durationSec,
        latestUpdatedAt: row.updatedAt
      })
    } else if (completed) {
      existing.watchedEpisodeCount += 1
    }
  }

  return Array.from(map.values())
}

export async function saveWatchProgress(
  input: SaveWatchProgressInput
): Promise<SaveWatchProgressResult> {
  const db = getDb()
  const now = Date.now()
  const safePos = Math.max(0, Number.isFinite(input.positionSec) ? input.positionSec : 0)
  const safeDur = Math.max(0, Number.isFinite(input.durationSec) ? input.durationSec : 0)

  const existing = db
    .select()
    .from(animeWatchHistory)
    .where(
      and(
        eq(animeWatchHistory.bangumiSubjectId, input.bangumiSubjectId),
        eq(animeWatchHistory.episodeId, input.episodeId)
      )
    )
    .get()

  const threshold = getLocalWatchedThreshold()
  const previous = existing ? getWatchStats(existing, threshold) : null
  const seconds = viewedSeconds(safePos, safeDur)
  const watchedSec = Math.max(previous?.watchedSec ?? 0, seconds)
  const watchedByDay = previous?.watchedByDay ?? {}
  // 先按每集累计值取整再相减，避免频繁保存时反复舍入小数秒。
  const added = Math.round(watchedSec) - Math.round(previous?.watchedSec ?? 0)
  if (added > 0) {
    const day = formatLocalDate(new Date(now))
    watchedByDay[day] = (watchedByDay[day] ?? 0) + added
  }
  const progress = {
    episodeSort: input.episodeSort ?? existing?.episodeSort ?? null,
    lastSourceId: input.lastSourceId ?? existing?.lastSourceId ?? null,
    lastChannel: input.lastChannel ?? existing?.lastChannel ?? null,
    positionSec: safePos,
    durationSec: safeDur,
    // 统计每集最远进度，快退、重看和重复保存都不重复计时。
    watchedSec,
    watchedByDay,
    watchedAt: previous && previous.watchedSec >= seconds ? previous.watchedAt : now,
    completedAt: previous?.completedAt ??
      (isHistoryEpisodeCompleted(safePos, safeDur, threshold) ? now : null),
    updatedAt: now
  }

  const latest = db.insert(animeWatchHistory)
    .values({
      bangumiSubjectId: input.bangumiSubjectId,
      episodeId: input.episodeId,
      ...progress
    })
    .onConflictDoUpdate({
      target: [animeWatchHistory.bangumiSubjectId, animeWatchHistory.episodeId],
      set: progress
    })
    .returning()
    .get()

  return { history: mapRow(latest, threshold) }
}
