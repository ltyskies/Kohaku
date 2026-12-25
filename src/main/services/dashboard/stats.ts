import { desc } from 'drizzle-orm'
import { getDb } from '@main/db/client'
import { animeWatchHistory, games, gameSessions } from '@main/db/schema'
import { formatLocalDate, getLocalWatchedThreshold, getWatchStats } from '@main/services/anime/history'
import {
  resolveBangumiSubjectMeta,
  type BangumiSubjectSummaryMeta
} from '@main/services/api/bangumi'
import type {
  DashboardSummary,
  GamePlayStatus,
  MonthlyActivity,
  RecentAnimeItem,
  RecentGameItem
} from '@shared/types'

function formatLocalMonth(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

function parseLocalDate(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function addDays(date: Date, delta: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + delta)
}

function normalizePlayStatus(raw: string): GamePlayStatus {
  if (raw === 'playing' || raw === 'finished' || raw === 'shelved') {
    return raw
  }
  return 'unplayed'
}

export async function getDashboardSummary(): Promise<DashboardSummary> {
  const db = getDb()

  const allGames = db.select().from(games).all()
  const allSessions = db.select().from(gameSessions).all()
  const allWatchHistory = db
    .select()
    .from(animeWatchHistory)
    .orderBy(desc(animeWatchHistory.updatedAt))
    .all()

  // 1. 基础游戏统计
  const totalGames = allGames.length
  const playingGames = allGames.filter((g) => g.playStatus === 'playing').length
  const completedGames = allGames.filter(
    (g) => g.playStatus === 'finished' || g.playStatus === 'completed'
  ).length
  const totalGalgameSec = allGames.reduce((acc, g) => acc + (g.totalPlaytimeSec || 0), 0)
  const totalGameSessions = allSessions.length

  // 2. 基础追番统计
  const threshold = getLocalWatchedThreshold()
  let totalAnimeEpisodesWatched = 0
  const totalAnimeSyncedCount = allWatchHistory.filter((h) => h.syncedToBgm === 1).length
  let totalAnimeWatchSec = 0

  // 3. 记录活跃日期并按自然月聚合时长
  const activeDateSet = new Set<string>()
  const monthMap = new Map<
    string,
    { galgameSec: number; animeSec: number; animeEpisodes: number }
  >()

  const addMonthBucket = (
    monthKey: string,
    galSec: number,
    aniSec: number,
    aniEp: number
  ) => {
    const m = monthMap.get(monthKey) ?? { galgameSec: 0, animeSec: 0, animeEpisodes: 0 }
    m.galgameSec += galSec
    m.animeSec += aniSec
    m.animeEpisodes += aniEp
    monthMap.set(monthKey, m)
  }

  for (const session of allSessions) {
    const ts = session.startedAt || session.endedAt
    if (!ts) continue
    const dt = new Date(ts)
    const sec = Math.max(0, session.durationSec || 0)
    if (sec > 0) {
      activeDateSet.add(formatLocalDate(dt))
    }
    addMonthBucket(formatLocalMonth(dt), sec, 0, 0)
  }

  for (const history of allWatchHistory) {
    const { watchedByDay, completedAt } = getWatchStats(history, threshold)
    for (const [day, sec] of Object.entries(watchedByDay)) {
      if (sec <= 0) continue
      totalAnimeWatchSec += sec
      activeDateSet.add(day)
      addMonthBucket(day.slice(0, 7), 0, sec, 0)
    }
    if (completedAt !== null) {
      totalAnimeEpisodesWatched++
      const date = new Date(completedAt)
      activeDateSet.add(formatLocalDate(date))
      addMonthBucket(formatLocalMonth(date), 0, 0, 1)
    }
    if (history.positionSec > 0) activeDateSet.add(formatLocalDate(new Date(history.updatedAt)))
  }

  // 4. 连续活跃天数 & 近 30 天活跃天数
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const sortedActiveDates = Array.from(activeDateSet).sort()
  let longestStreakDays = 0
  let runningStreak = 0
  let prevDate: Date | null = null
  for (const key of sortedActiveDates) {
    const cur = parseLocalDate(key)
    if (prevDate && formatLocalDate(addDays(prevDate, 1)) === key) {
      runningStreak += 1
    } else {
      runningStreak = 1
    }
    if (runningStreak > longestStreakDays) {
      longestStreakDays = runningStreak
    }
    prevDate = cur
  }

  let currentStreakDays = 0
  let streakCursor = new Date(today)
  // 今天还没活跃时，若昨天有活跃也计入当前连续天数
  if (!activeDateSet.has(formatLocalDate(streakCursor))) {
    const yesterday = addDays(streakCursor, -1)
    if (activeDateSet.has(formatLocalDate(yesterday))) {
      streakCursor = yesterday
    }
  }
  while (activeDateSet.has(formatLocalDate(streakCursor))) {
    currentStreakDays += 1
    streakCursor = addDays(streakCursor, -1)
  }

  let activeDaysLast30 = 0
  for (let offset = 0; offset < 30; offset++) {
    if (activeDateSet.has(formatLocalDate(addDays(today, -offset)))) {
      activeDaysLast30 += 1
    }
  }

  // 5. 近 12 个月月度柱状统计
  const monthlyActivity: MonthlyActivity[] = []
  for (let offset = 11; offset >= 0; offset--) {
    const dt = new Date(today.getFullYear(), today.getMonth() - offset, 1)
    const key = formatLocalMonth(dt)
    const bucket = monthMap.get(key)
    monthlyActivity.push({
      month: key,
      label: `${dt.getMonth() + 1}月`,
      galgameSec: bucket?.galgameSec ?? 0,
      animeSec: bucket?.animeSec ?? 0,
      animeEpisodes: bucket?.animeEpisodes ?? 0
    })
  }

  // 6. 最近游玩的 Galgame（按 lastPlayedAt 优先，其次 updatedAt）
  const recentGames: RecentGameItem[] = [...allGames]
    .sort((a, b) => {
      const aTime = a.lastPlayedAt ?? 0
      const bTime = b.lastPlayedAt ?? 0
      if (bTime !== aTime) return bTime - aTime
      return (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
    })
    .slice(0, 10)
    .map((g) => ({
      id: g.id,
      title: g.title,
      customName: g.customName,
      coverPath: g.coverPath,
      bgPath: g.bgPath,
      isNsfw: g.isNsfw === 1,
      playStatus: normalizePlayStatus(g.playStatus),
      totalPlaytimeSec: g.totalPlaytimeSec,
      lastPlayedAt: g.lastPlayedAt,
      developer: g.developer
    }))

  // 7. 最近观看的番剧（按番剧去重取最新集数，并发解析 Bangumi 标题与封面并走内存缓存）
  const seenSubjects = new Set<number>()
  const recentRawAnime: typeof allWatchHistory = []
  for (const row of allWatchHistory) {
    if (seenSubjects.has(row.bangumiSubjectId)) continue
    seenSubjects.add(row.bangumiSubjectId)
    recentRawAnime.push(row)
    if (recentRawAnime.length >= 8) break
  }

  const resolvedEntries = await Promise.all(
    recentRawAnime.map(
      async (h) => [h.bangumiSubjectId, await resolveBangumiSubjectMeta(h.bangumiSubjectId)] as const
    )
  )
  const subjectMetaMap = new Map<number, BangumiSubjectSummaryMeta | null>(resolvedEntries)

  const recentAnime: RecentAnimeItem[] = recentRawAnime.map((h) => {
    const meta = subjectMetaMap.get(h.bangumiSubjectId)
    return {
      bangumiSubjectId: h.bangumiSubjectId,
      subjectTitle: meta?.title ?? null,
      coverUrl: meta?.coverUrl ?? null,
      isNsfw: meta?.isNsfw ?? false,
      episodeId: h.episodeId,
      episodeSort: h.episodeSort,
      lastSourceId: h.lastSourceId,
      lastChannel: h.lastChannel,
      positionSec: h.positionSec,
      durationSec: h.durationSec,
      syncedToBgm: h.syncedToBgm === 1,
      updatedAt: h.updatedAt
    }
  })

  return {
    totalGames,
    playingGames,
    completedGames,
    totalGalgameSec,
    totalGameSessions,
    totalAnimeEpisodesWatched,
    totalAnimeSyncedCount,
    totalAnimeWatchSec,
    currentStreakDays,
    longestStreakDays,
    activeDaysLast30,
    monthlyActivity,
    recentGames,
    recentAnime
  }
}
