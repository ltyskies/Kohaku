import { desc } from 'drizzle-orm'
import { getDb } from '@main/db/client'
import { animeWatchHistory, games, gameSessions } from '@main/db/schema'
import { resolveBangumiSubjectTitle } from '@main/services/api/bangumi'
import type {
  DashboardSummary,
  GamePlayStatus,
  HeatmapDay,
  MonthlyActivity,
  RecentAnimeItem,
  RecentGameItem
} from '@shared/types'

function formatLocalDate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function formatLocalMonth(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

function computeLevel(totalSec: number): 0 | 1 | 2 | 3 | 4 {
  if (totalSec <= 0) return 0
  if (totalSec < 1800) return 1 // < 30 min
  if (totalSec < 5400) return 2 // 30 ~ 90 min
  if (totalSec < 10800) return 3 // 90 ~ 180 min
  return 4 // >= 3h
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
  const totalAnimeEpisodesWatched = allWatchHistory.length
  const totalAnimeSyncedCount = allWatchHistory.filter((h) => h.syncedToBgm === 1).length
  let totalAnimeWatchSec = 0

  // 3. 按自然日和自然月聚合活动
  const dayMap = new Map<
    string,
    { galgameSec: number; animeSec: number; animeEpisodes: number }
  >()
  const monthMap = new Map<
    string,
    { galgameSec: number; animeSec: number; animeEpisodes: number }
  >()

  const addDayBucket = (
    dateKey: string,
    monthKey: string,
    galSec: number,
    aniSec: number,
    aniEp: number
  ) => {
    const d = dayMap.get(dateKey) ?? { galgameSec: 0, animeSec: 0, animeEpisodes: 0 }
    d.galgameSec += galSec
    d.animeSec += aniSec
    d.animeEpisodes += aniEp
    dayMap.set(dateKey, d)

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
    addDayBucket(formatLocalDate(dt), formatLocalMonth(dt), sec, 0, 0)
  }

  for (const history of allWatchHistory) {
    const rawSec =
      history.positionSec > 0
        ? history.durationSec > 0
          ? Math.min(history.positionSec, history.durationSec)
          : history.positionSec
        : history.syncedToBgm === 1
          ? history.durationSec > 0
            ? history.durationSec
            : 1440
          : 0
    const sec = Math.max(0, Math.round(rawSec))
    totalAnimeWatchSec += sec

    if (!history.updatedAt) continue
    const dt = new Date(history.updatedAt)
    addDayBucket(formatLocalDate(dt), formatLocalMonth(dt), 0, sec, 1)
  }

  // 4. 构建 53 周 GitHub 风格日历网格（从 52 周前的周日到今天）
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const startDate = new Date(today)
  startDate.setDate(startDate.getDate() - 364)
  // 对齐到该周周日，保证前端 7 行列网格完美对齐
  startDate.setDate(startDate.getDate() - startDate.getDay())

  const heatmapDays: HeatmapDay[] = []
  const cursor = new Date(startDate)
  while (cursor <= today) {
    const key = formatLocalDate(cursor)
    const bucket = dayMap.get(key)
    const galgameSec = bucket?.galgameSec ?? 0
    const animeSec = bucket?.animeSec ?? 0
    const animeEpisodes = bucket?.animeEpisodes ?? 0
    const totalSec = galgameSec + animeSec
    heatmapDays.push({
      date: key,
      galgameSec,
      animeSec,
      animeEpisodes,
      totalSec,
      level: computeLevel(totalSec)
    })
    cursor.setDate(cursor.getDate() + 1)
  }

  // 5. 连续活跃天数 & 近 30 天活跃天数
  let longestStreakDays = 0
  let runningStreak = 0
  for (const day of heatmapDays) {
    if (day.totalSec > 0 || day.animeEpisodes > 0) {
      runningStreak += 1
      if (runningStreak > longestStreakDays) {
        longestStreakDays = runningStreak
      }
    } else {
      runningStreak = 0
    }
  }

  let currentStreakDays = 0
  const lastIdx = heatmapDays.length - 1
  if (lastIdx >= 0) {
    let idx = lastIdx
    // 今天还没活跃时，若昨天有活跃也计入当前连续天数
    if (
      heatmapDays[idx].totalSec === 0 &&
      heatmapDays[idx].animeEpisodes === 0 &&
      idx > 0 &&
      (heatmapDays[idx - 1].totalSec > 0 || heatmapDays[idx - 1].animeEpisodes > 0)
    ) {
      idx -= 1
    }
    while (
      idx >= 0 &&
      (heatmapDays[idx].totalSec > 0 || heatmapDays[idx].animeEpisodes > 0)
    ) {
      currentStreakDays += 1
      idx -= 1
    }
  }

  const last30Slice = heatmapDays.slice(-30)
  const activeDaysLast30 = last30Slice.filter(
    (d) => d.totalSec > 0 || d.animeEpisodes > 0
  ).length

  // 6. 近 12 个月月度柱状统计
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

  // 7. 最近游玩的 Galgame（按 lastPlayedAt 优先，其次 updatedAt）
  const recentGames: RecentGameItem[] = [...allGames]
    .sort((a, b) => {
      const aTime = a.lastPlayedAt ?? 0
      const bTime = b.lastPlayedAt ?? 0
      if (bTime !== aTime) return bTime - aTime
      return (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
    })
    .slice(0, 6)
    .map((g) => ({
      id: g.id,
      title: g.title,
      customName: g.customName,
      coverPath: g.coverPath,
      isNsfw: g.isNsfw === 1,
      playStatus: normalizePlayStatus(g.playStatus),
      totalPlaytimeSec: g.totalPlaytimeSec,
      lastPlayedAt: g.lastPlayedAt,
      developer: g.developer
    }))

  // 8. 最近观看的番剧（并发解析 Bangumi 番剧名并走内存缓存）
  const recentRawAnime = allWatchHistory.slice(0, 6)
  const uniqueSubjectIds = Array.from(new Set(recentRawAnime.map((h) => h.bangumiSubjectId)))
  const resolvedEntries = await Promise.all(
    uniqueSubjectIds.map(async (id) => [id, await resolveBangumiSubjectTitle(id)] as const)
  )
  const subjectTitleMap = new Map<number, string | null>(resolvedEntries)

  const recentAnime: RecentAnimeItem[] = recentRawAnime.map((h) => ({
    bangumiSubjectId: h.bangumiSubjectId,
    subjectTitle: subjectTitleMap.get(h.bangumiSubjectId) ?? null,
    episodeId: h.episodeId,
    episodeSort: h.episodeSort,
    lastSourceId: h.lastSourceId,
    lastChannel: h.lastChannel,
    positionSec: h.positionSec,
    durationSec: h.durationSec,
    syncedToBgm: h.syncedToBgm === 1,
    updatedAt: h.updatedAt
  }))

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
    heatmapDays,
    monthlyActivity,
    recentGames,
    recentAnime
  }
}
