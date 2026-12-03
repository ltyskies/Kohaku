import { and, desc, eq } from 'drizzle-orm'
import { getDb } from '@main/db/client'
import { animeWatchHistory } from '@main/db/schema'
import { updateBangumiEpisodeStatus } from '@main/services/api/bangumi'
import { getSecretPlaintext, getSettingsBundle } from '@main/services/settings'
import type {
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

  let syncedToBgm = existing?.syncedToBgm === 1
  let autoSyncedToBgm = false
  let syncError: string | undefined

  db.insert(animeWatchHistory)
    .values({
      bangumiSubjectId: input.bangumiSubjectId,
      episodeId: input.episodeId,
      episodeSort: input.episodeSort ?? existing?.episodeSort ?? null,
      lastSourceId: input.lastSourceId ?? existing?.lastSourceId ?? null,
      lastChannel: input.lastChannel ?? existing?.lastChannel ?? null,
      positionSec: safePos,
      durationSec: safeDur,
      syncedToBgm: syncedToBgm ? 1 : 0,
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

  // 当播放进度达到阈值且尚未同步至 Bangumi 时，自动标记该集已看
  const { general } = getSettingsBundle()
  const threshold = Math.min(0.99, Math.max(0.5, general.autoSyncBangumiThreshold || 0.85))
  const hasBgmToken = Boolean(getSecretPlaintext('bangumi_token'))

  if (
    !syncedToBgm &&
    hasBgmToken &&
    input.bangumiSubjectId > 0 &&
    input.episodeId > 0 &&
    safeDur > 30 &&
    safePos / safeDur >= threshold
  ) {
    try {
      await updateBangumiEpisodeStatus(input.episodeId, 2)
      syncedToBgm = true
      autoSyncedToBgm = true
      db.update(animeWatchHistory)
        .set({ syncedToBgm: 1, updatedAt: Date.now() })
        .where(
          and(
            eq(animeWatchHistory.bangumiSubjectId, input.bangumiSubjectId),
            eq(animeWatchHistory.episodeId, input.episodeId)
          )
        )
        .run()
    } catch (err) {
      syncError = err instanceof Error ? err.message : '自动同步 Bangumi 进度失败'
    }
  }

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
    autoSyncedToBgm,
    syncError
  }
}
