import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Flame,
  Gamepad2,
  Palette,
  Play,
  RefreshCw,
  Tv
} from 'lucide-react'
import { AmberIcon } from '@renderer/components/AmberIcon'
import { GlassCard } from '@renderer/components/GlassCard'
import { useAppStore } from '@renderer/stores/useAppStore'
import type { HeatmapDay, RecentGameItem, RunningGameState } from '@shared/types'

type HeatmapFilter = 'all' | 'galgame' | 'anime'

function formatHours(sec: number): string {
  if (sec <= 0) return '0h'
  const hours = sec / 3600
  if (hours < 1) return `${Math.max(1, Math.round(sec / 60))}m`
  if (hours < 100) return `${hours.toFixed(1)}h`
  return `${Math.round(hours)}h`
}

function formatDurationDetail(sec: number): string {
  if (sec <= 0) return '0 分钟'
  const totalMin = Math.round(sec / 60)
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  if (h <= 0) return `${m} 分钟`
  if (m === 0) return `${h} 小时`
  return `${h} 小时 ${m} 分钟`
}

function formatRelativeTime(ts: number | null): string {
  if (!ts) return '尚未游玩'
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diffSec < 60) return '刚刚'
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`
  const days = Math.floor(diffSec / 86400)
  if (days < 30) return `${days} 天前`
  const dt = new Date(ts)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
}

function formatVideoTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const m = Math.floor(s / 60)
  const rem = s % 60
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
}

function computeFilterLevel(day: HeatmapDay, filter: HeatmapFilter): 0 | 1 | 2 | 3 | 4 {
  const sec =
    filter === 'galgame'
      ? day.galgameSec
      : filter === 'anime'
        ? day.animeSec
        : day.totalSec
  if (sec <= 0) return 0
  if (sec < 1800) return 1
  if (sec < 5400) return 2
  if (sec < 10800) return 3
  return 4
}

export function DashboardPage() {
  const queryClient = useQueryClient()
  const setActivePage = useAppStore((s) => s.setActivePage)
  const openAnimeSubject = useAppStore((s) => s.openAnimeSubject)
  const pushToast = useAppStore((s) => s.pushToast)
  const nsfwSafeMode = useAppStore((s) => s.general.nsfwSafeMode)

  const [heatmapFilter, setHeatmapFilter] = useState<HeatmapFilter>('all')
  const [runningGames, setRunningGames] = useState<RunningGameState[]>([])
  const [launchingId, setLaunchingId] = useState<string | null>(null)

  const summaryQuery = useQuery({
    queryKey: ['dashboard', 'summary'],
    queryFn: () => window.api.dashboard.getSummary()
  })

  useEffect(() => {
    void window.api.galgame.getRunning().then(setRunningGames).catch(() => {})
    const offRunning = window.api.galgame.onRunningChanged((list) => {
      setRunningGames(list)
    })
    const offSession = window.api.galgame.onSessionRecorded(() => {
      void queryClient.invalidateQueries({ queryKey: ['dashboard', 'summary'] })
    })
    return () => {
      offRunning()
      offSession()
    }
  }, [queryClient])

  const summary = summaryQuery.data
  const runningIdSet = useMemo(
    () => new Set(runningGames.map((r) => r.gameId)),
    [runningGames]
  )

  // 将 heatmapDays 按周（每列 7 天）切片
  const heatmapWeeks = useMemo(() => {
    const days = summary?.heatmapDays ?? []
    const weeks: HeatmapDay[][] = []
    for (let i = 0; i < days.length; i += 7) {
      weeks.push(days.slice(i, i + 7))
    }
    return weeks
  }, [summary?.heatmapDays])

  const monthMaxSec = useMemo(() => {
    const list = summary?.monthlyActivity ?? []
    return Math.max(3600, ...list.map((m) => m.galgameSec + m.animeSec))
  }, [summary?.monthlyActivity])

  const handleQuickLaunch = async (game: RecentGameItem) => {
    if (runningIdSet.has(game.id) || launchingId) return
    setLaunchingId(game.id)
    try {
      await window.api.galgame.launchGame(game.id)
      pushToast(`已启动「${game.customName || game.title}」并开始计时`, 'success')
    } catch (err) {
      pushToast(
        err instanceof Error ? `启动失败：${err.message}` : '启动游戏失败',
        'error'
      )
    } finally {
      setLaunchingId(null)
    }
  }

  return (
    <div className="flex w-full flex-col gap-5">
      {/* 顶部欢迎与快捷操作栏 */}
      <GlassCard padding="lg" className="relative overflow-hidden">
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="accent-pill mb-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium">
              <AmberIcon className="h-3.5 w-3.5" />
              Kohaku 二次元中枢
            </div>
            <h1 className="text-2xl font-bold tracking-tight">
              欢迎回来，今天推哪部 Gal 还是补哪部番？
            </h1>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              {summary
                ? `已累计推 Gal ${formatHours(summary.totalGalgameSec)}、看番 ${summary.totalAnimeEpisodesWatched} 集，近 30 天活跃 ${summary.activeDaysLast30} 天。`
                : '正在汇总本地游玩记录与追番统计...'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void summaryQuery.refetch()}
              className="glass-subtle flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              title="刷新统计数据"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${summaryQuery.isFetching ? 'animate-spin' : ''}`}
              />
              刷新
            </button>
            <button
              type="button"
              onClick={() => setActivePage('galgame')}
              className="glass-subtle flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Gamepad2 className="h-3.5 w-3.5 text-[var(--accent-color)]" />
              Galgame 库
            </button>
            <button
              type="button"
              onClick={() => setActivePage('anime')}
              className="glass-subtle flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Tv className="h-3.5 w-3.5 text-[var(--accent-color)]" />
              追番中心
            </button>
            <button
              type="button"
              onClick={() => setActivePage('settings')}
              className="accent-btn flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs cursor-pointer"
            >
              <Palette className="h-3.5 w-3.5" />
              外观与设置
            </button>
          </div>
        </div>
      </GlassCard>

      {/* 核心 KPI 统计卡片 */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={<Gamepad2 className="h-4 w-4 text-[var(--accent-color)]" />}
          label="Galgame 收藏"
          value={`${summary?.totalGames ?? 0} 部`}
          hint={`在玩 ${summary?.playingGames ?? 0} · 通关 ${summary?.completedGames ?? 0}`}
        />
        <StatCard
          icon={<Clock className="h-4 w-4 text-[var(--accent-color)]" />}
          label="累计推 Gal 时长"
          value={formatHours(summary?.totalGalgameSec ?? 0)}
          hint={`共记录 ${summary?.totalGameSessions ?? 0} 次游玩会话`}
        />
        <StatCard
          icon={<Tv className="h-4 w-4 text-sky-400" />}
          label="追番观看记录"
          value={`${summary?.totalAnimeEpisodesWatched ?? 0} 集`}
          hint={`约 ${formatHours(summary?.totalAnimeWatchSec ?? 0)} · 已同步 BGM ${summary?.totalAnimeSyncedCount ?? 0} 集`}
        />
        <StatCard
          icon={<Flame className="h-4 w-4 text-amber-400" />}
          label="连续活跃天数"
          value={`${summary?.currentStreakDays ?? 0} 天`}
          hint={`最长连续 ${summary?.longestStreakDays ?? 0} 天 · 近30天 ${summary?.activeDaysLast30 ?? 0} 天`}
        />
      </div>

      {/* 快捷续玩 / 快捷续看 */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* 最近游玩的 Galgame */}
        <GlassCard className="flex flex-col gap-3.5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <Gamepad2 className="h-4 w-4 text-[var(--accent-color)]" />
              快捷续玩（最近游玩）
            </h2>
            <button
              type="button"
              onClick={() => setActivePage('galgame')}
              className="flex items-center gap-1 text-xs text-[var(--accent-color)] hover:underline cursor-pointer"
            >
              全部游戏
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {summary && summary.recentGames.length > 0 ? (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {summary.recentGames.slice(0, 4).map((game) => {
                const isRunning = runningIdSet.has(game.id)
                const blurred = nsfwSafeMode && game.isNsfw
                return (
                  <div
                    key={game.id}
                    className="glass-subtle group flex items-center gap-3 p-2.5 transition hover:border-[var(--accent-color)]/60"
                  >
                    <div className="relative h-14 w-11 shrink-0 overflow-hidden rounded-lg bg-black/30">
                      {game.coverPath ? (
                        <img
                          src={game.coverPath}
                          alt={game.customName || game.title}
                          className={`h-full w-full object-cover ${blurred ? 'scale-110 blur-md' : ''}`}
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-[var(--text-muted)]">
                          <Gamepad2 className="h-4 w-4 opacity-50" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                        {game.customName || game.title}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                        {formatHours(game.totalPlaytimeSec)} · {formatRelativeTime(game.lastPlayedAt)}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isRunning || launchingId === game.id}
                      onClick={() => void handleQuickLaunch(game)}
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition cursor-pointer ${
                        isRunning
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'accent-btn'
                      }`}
                      title={isRunning ? '正在运行中' : '一键启动游戏'}
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                    </button>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="glass-subtle flex flex-col items-center justify-center gap-2 py-8 text-center text-xs text-[var(--text-muted)]">
              <Gamepad2 className="h-6 w-6 opacity-40" />
              <span>尚未导入或游玩 Galgame</span>
              <button
                type="button"
                onClick={() => setActivePage('galgame')}
                className="text-[var(--accent-color)] hover:underline cursor-pointer"
              >
                前往 Galgame 库导入第一部作品
              </button>
            </div>
          )}
        </GlassCard>

        {/* 最近观看的番剧 */}
        <GlassCard className="flex flex-col gap-3.5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <Tv className="h-4 w-4 text-sky-400" />
              快捷续看（最近追番）
            </h2>
            <button
              type="button"
              onClick={() => setActivePage('anime')}
              className="flex items-center gap-1 text-xs text-[var(--accent-color)] hover:underline cursor-pointer"
            >
              追番中心
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {summary && summary.recentAnime.length > 0 ? (
            <div className="flex flex-col gap-2">
              {summary.recentAnime.slice(0, 4).map((item) => {
                const ratio =
                  item.durationSec > 0
                    ? Math.min(100, Math.round((item.positionSec / item.durationSec) * 100))
                    : item.syncedToBgm
                      ? 100
                      : 0
                return (
                  <button
                    key={`${item.bangumiSubjectId}-${item.episodeId}`}
                    type="button"
                    onClick={() => openAnimeSubject(item.bangumiSubjectId)}
                    className="glass-subtle flex flex-col gap-1.5 px-3 py-2.5 text-left transition hover:border-[var(--accent-color)]/60 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                          {item.subjectTitle || `Bangumi #${item.bangumiSubjectId}`}
                          {item.episodeSort !== null ? ` · 第 ${item.episodeSort} 集` : ''}
                        </span>
                        {item.syncedToBgm && (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                            <CheckCircle2 className="h-2.5 w-2.5" />
                            已同步
                          </span>
                        )}
                      </div>
                      <span className="shrink-0 text-[11px] text-[var(--text-muted)]">
                        {formatRelativeTime(item.updatedAt)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-[var(--accent-color)] transition-all"
                          style={{ width: `${ratio}%` }}
                        />
                      </div>
                      <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)]">
                        {formatVideoTime(item.positionSec)}
                        {item.durationSec > 0 ? ` / ${formatVideoTime(item.durationSec)}` : ''}
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="glass-subtle flex flex-col items-center justify-center gap-2 py-8 text-center text-xs text-[var(--text-muted)]">
              <Tv className="h-6 w-6 opacity-40" />
              <span>暂无本地追番播放记录</span>
              <button
                type="button"
                onClick={() => setActivePage('anime')}
                className="text-[var(--accent-color)] hover:underline cursor-pointer"
              >
                前往追番中心开始看番
              </button>
            </div>
          )}
        </GlassCard>
      </div>

      {/* 年度活动热力图（推 Gal + 看番） */}
      <GlassCard>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <Calendar className="h-4 w-4 text-[var(--accent-color)]" />
              年度活动热力图（推 Gal + 看番）
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              将鼠标悬停在任意日期格子上查看当日推 Gal 与看番明细
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'all', label: '合并' },
                { id: 'galgame', label: '仅推 Gal' },
                { id: 'anime', label: '仅看番' }
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setHeatmapFilter(tab.id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                  heatmapFilter === tab.id
                    ? 'accent-pill'
                    : 'glass-subtle text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto pb-2">
          <div className="inline-flex gap-1">
            {heatmapWeeks.map((week, wIdx) => (
              <div key={wIdx} className="flex flex-col gap-1">
                {week.map((day) => {
                  const level = computeFilterLevel(day, heatmapFilter)
                  const bgStyle =
                    level === 0
                      ? 'rgba(255, 255, 255, 0.06)'
                      : level === 1
                        ? 'rgba(var(--accent-rgb), 0.25)'
                        : level === 2
                          ? 'rgba(var(--accent-rgb), 0.48)'
                          : level === 3
                            ? 'rgba(var(--accent-rgb), 0.72)'
                            : 'rgba(var(--accent-rgb), 0.96)'
                  return (
                    <div
                      key={day.date}
                      className="h-3 w-3 rounded-[3px] transition-transform hover:scale-125"
                      style={{ backgroundColor: bgStyle }}
                      title={`${day.date} | 推Gal ${formatDurationDetail(day.galgameSec)} | 看番 ${formatDurationDetail(day.animeSec)}`}
                    />
                  )
                })}
              </div>
            ))}
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
          <span>过去 52 周每日活跃度</span>
          <div className="flex items-center gap-1.5">
            <span>少</span>
            {[0.06, 0.25, 0.48, 0.72, 0.96].map((alpha, i) => (
              <span
                key={i}
                className="inline-block h-2.5 w-2.5 rounded-[2px]"
                style={{
                  backgroundColor:
                    i === 0
                      ? 'rgba(255, 255, 255, 0.06)'
                      : `rgba(var(--accent-rgb), ${alpha})`
                }}
              />
            ))}
            <span>多</span>
          </div>
        </div>
      </GlassCard>

      {/* 近 12 个月推 Gal vs 看番月度分布 */}
      <GlassCard>
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold">近 12 个月时长分布</h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              按月汇总推 Gal 与看番耗时趋势
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
            <span className="flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 rounded-sm"
                style={{ backgroundColor: 'var(--accent-color)' }}
              />
              推 Gal
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm bg-sky-400" />
              看番
            </span>
          </div>
        </div>

        <div className="grid grid-cols-12 items-end gap-2 pt-2" style={{ height: 150 }}>
          {(summary?.monthlyActivity ?? []).map((m) => {
            const galPct = Math.round((m.galgameSec / monthMaxSec) * 100)
            const aniPct = Math.round((m.animeSec / monthMaxSec) * 100)
            return (
              <div
                key={m.month}
                className="flex h-full flex-col items-center justify-end gap-1.5"
                title={`${m.month}：推 Gal ${formatDurationDetail(m.galgameSec)} · 看番 ${formatDurationDetail(m.animeSec)}`}
              >
                <div className="flex w-full max-w-[26px] flex-1 flex-col justify-end overflow-hidden rounded-t-md bg-white/[0.04]">
                  {aniPct > 0 && (
                    <div
                      className="w-full bg-sky-400/85 transition-all"
                      style={{ height: `${Math.max(4, aniPct)}%` }}
                    />
                  )}
                  {galPct > 0 && (
                    <div
                      className="w-full transition-all"
                      style={{
                        height: `${Math.max(4, galPct)}%`,
                        backgroundColor: 'var(--accent-color)'
                      }}
                    />
                  )}
                </div>
                <span className="text-[10px] text-[var(--text-muted)]">{m.label}</span>
              </div>
            )
          })}
        </div>
      </GlassCard>
    </div>
  )
}

function StatCard({
  icon,
  label,
  value,
  hint
}: {
  icon: React.ReactNode
  label: string
  value: string
  hint: string
}) {
  return (
    <GlassCard padding="sm" className="flex flex-col gap-2">
      <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
        <span>{label}</span>
        {icon}
      </div>
      <div className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
        {value}
      </div>
      <div className="text-[11px] text-[var(--text-muted)]">{hint}</div>
    </GlassCard>
  )
}
