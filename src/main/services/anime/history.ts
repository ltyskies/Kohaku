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

function mapRow(row: typeof animeWatchHistory.$inferSelect): AnimeWatchHistoryRecord {
  return {
    bangumiSubjectId: row.bangumiSubjectId,
    episodeId: row.episodeId,
    episodeSort: row.episodeSort ?? null,
    lastSourceId: row.lastSourceId ?? null,
    lastChannel: row.lastChannel ?? null,
    positionSec: row.positionSec,
    durationSec: row.durationSec,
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

  return rows.map(mapRow)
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
    const completed = isHistoryEpisodeCompleted(row.positionSec, row.durationSec, threshold)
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

  db.insert(animeWatchHistory)
    .values({
      bangumiSubjectId: input.bangumiSubjectId,
      episodeId: input.episodeId,
      episodeSort: input.episodeSort ?? existing?.episodeSort ?? null,
      lastSourceId: input.lastSourceId ?? existing?.lastSourceId ?? null,
      lastChannel: input.lastChannel ?? existing?.lastChannel ?? null,
      positionSec: safePos,
      durationSec: safeDur,
      syncedToBgm: existing?.syncedToBgm ?? 0,
      updatedAt: now
    })
    .onConflictDoUpdate({
      target: [animeWatchHistory.bangumiSubjectId, animeWatchHistory.episodeId],
      set: {
        episodeSort: input.episodeSort ?? existing?.episodeSort ?? null,
        lastSourceId: input.lastSourceId ?? existing?.lastSourceId ?? null,
        lastChannel: input.lastChannel ?? existing?.lastChannel ?? null,
        positionSec: safePos,
        durationSec: safeDur,
        updatedAt: now
      }
    })
    .run()

  const latest = db
    .select()
    .from(animeWatchHistory)
    .where(
      and(
        eq(animeWatchHistory.bangumiSubjectId, input.bangumiSubjectId),
        eq(animeWatchHistory.episodeId, input.episodeId)
      )
    )
    .get()!

  return {
    history: mapRow(latest),
    autoSyncedToBgm: false
  }
}
