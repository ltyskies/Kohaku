import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  EyeOff,
  Flame,
  Gamepad2,
  Play,
  Plus,
  Tv
} from 'lucide-react'
import { GlassCard } from '@renderer/components/GlassCard'
import { PageHeader } from '@renderer/components/PageHeader'
import { PosterCard } from '@renderer/components/PosterCard'
import { cn } from '@renderer/lib/cn'
import { useAppStore } from '@renderer/stores/useAppStore'
import { formatUserError } from '@shared/utils/error-message'
import type { RecentAnimeItem, RecentGameItem, RunningGameState } from '@shared/types'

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

export function DashboardPage() {
  const queryClient = useQueryClient()
  const setActivePage = useAppStore((s) => s.setActivePage)
  const openGalgameDetail = useAppStore((s) => s.openGalgameDetail)
  const openGalgameImport = useAppStore((s) => s.openGalgameImport)
  const openAnimeSubject = useAppStore((s) => s.openAnimeSubject)
  const pushToast = useAppStore((s) => s.pushToast)
  const nsfwSafeMode = useAppStore((s) => s.general.nsfwSafeMode)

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

  const heroGame = useMemo<RecentGameItem | null>(() => {
    const list = summary?.recentGames ?? []
    if (list.length === 0) return null
    const runningMatch = list.find((g) => runningIdSet.has(g.id))
    return runningMatch ?? list[0]
  }, [summary?.recentGames, runningIdSet])

  const monthMaxSec = useMemo(() => {
    const list = summary?.monthlyActivity ?? []
    return Math.max(3600, ...list.map((m) => m.galgameSec + m.animeSec))
  }, [summary?.monthlyActivity])

  const handleQuickLaunch = async (game: RecentGameItem) => {
    if (runningIdSet.has(game.id) || launchingId) return
    setLaunchingId(game.id)
    try {
      await window.api.galgame.launchGame(game.id)
      pushToast(`已启动《${game.customName || game.title}》并开始计时`, 'success')
    } catch (err) {
      pushToast(
        formatUserError(err, '启动游戏失败，请检查游戏路径设置', '启动失败'),
        'error'
      )
    } finally {
      setLaunchingId(null)
    }
  }

  const headerSubtitle = summary
    ? summary.totalGames > 0 || summary.totalAnimeEpisodesWatched > 0
      ? `累计推 Gal ${formatHours(summary.totalGalgameSec)} · 看番 ${summary.totalAnimeEpisodesWatched} 集 · 近 30 天活跃 ${summary.activeDaysLast30} 天`
      : '从导入第一部作品或打开追番开始记录你的游玩与观影时光'
    : '正在整理你的游玩记录与追番动态...'

  return (
    <div className="flex w-full flex-col gap-[var(--space-section)] pb-8">
      {/* 统一页面头部 + 首屏主视觉横幅 */}
      <div className="flex flex-col gap-[var(--space-block)]">
        <PageHeader title="首页" subtitle={headerSubtitle} />

        {summaryQuery.isLoading && !summary ? (
          <GlassCard padding="none" className="min-h-[296px] animate-pulse p-7 sm:p-8">
            <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
              <div className="aspect-[2/3] w-[144px] shrink-0 rounded-[var(--r-md)] bg-[var(--surface-subtle)] sm:w-[156px]" />
              <div className="flex flex-1 flex-col gap-3.5">
                <div className="h-5 w-24 rounded-[var(--r-sm)] bg-[var(--surface-subtle)]" />
                <div className="h-8 w-72 max-w-full rounded-[var(--r-sm)] bg-[var(--surface-subtle)]" />
                <div className="h-4 w-52 rounded-[var(--r-sm)] bg-[var(--surface-subtle)]" />
                <div className="mt-2 flex gap-3">
                  <div className="h-10 w-32 rounded-[var(--r-sm)] bg-[var(--surface-subtle)]" />
                  <div className="h-10 w-24 rounded-[var(--r-sm)] bg-[var(--surface-subtle)]" />
                </div>
              </div>
            </div>
          </GlassCard>
        ) : heroGame ? (
          <HeroGameBanner
            game={heroGame}
            isRunning={runningIdSet.has(heroGame.id)}
            isLaunching={launchingId === heroGame.id}
            masked={nsfwSafeMode && heroGame.isNsfw}
            onLaunch={() => void handleQuickLaunch(heroGame)}
            onOpenDetail={() => openGalgameDetail(heroGame.id)}
          />
        ) : (
          <HeroEmptyBanner
            onImport={openGalgameImport}
            onOpenAnime={() => setActivePage('anime')}
          />
        )}
      </div>

      {/* 最近游玩：整行竖版 PosterCard 横排 */}
      <section className="flex flex-col gap-4">
        <SectionHeader
          title="最近游玩"
          actionLabel="全部"
          onAction={() => setActivePage('galgame')}
        />

        {summary && summary.recentGames.length > 0 ? (
          <div className="-mx-1 flex gap-5 overflow-x-auto px-1 pt-1.5 pb-2">
            {summary.recentGames.map((game) => {
              const isRunning = runningIdSet.has(game.id)
              const isLaunching = launchingId === game.id
              const blurred = nsfwSafeMode && game.isNsfw
              const displayName = game.customName || game.title
              return (
                <PosterCard
                  key={game.id}
                  className="w-[152px] shrink-0"
                  title={displayName}
                  subtitle={formatRelativeTime(game.lastPlayedAt)}
                  meta={formatHours(game.totalPlaytimeSec)}
                  coverUrl={game.coverPath}
                  masked={blurred}
                  fallbackIcon={
                    <Gamepad2 className="h-8 w-8 text-[var(--text-muted)] opacity-50" />
                  }
                  badges={
                    isRunning ? (
                      <span className="flex items-center gap-1 rounded-[var(--r-sm)] bg-emerald-500/90 px-2 py-0.5 text-xs font-semibold text-white shadow-sm backdrop-blur-sm">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                        游玩中
                      </span>
                    ) : game.isNsfw ? (
                      <span className="rounded-[var(--r-sm)] bg-rose-500/90 px-2 py-0.5 text-xs font-semibold text-white shadow-sm backdrop-blur-sm">
                        R18
                      </span>
                    ) : undefined
                  }
                  onClick={() => openGalgameDetail(game.id)}
                  onPlay={
                    isRunning || isLaunching ? undefined : () => void handleQuickLaunch(game)
                  }
                  showPlayButton={!isRunning}
                  playLabel={isLaunching ? '正在启动...' : `启动 ${displayName}`}
                />
              )
            })}
          </div>
        ) : (
          <div className="glass-subtle flex flex-wrap items-center justify-between gap-4 px-5 py-6 text-sm text-[var(--text-muted)]">
            <div className="flex items-center gap-3">
              <Gamepad2 className="h-5 w-5 shrink-0 opacity-60" />
              <span>还没有游玩记录，导入作品后会自动展示在这里</span>
            </div>
            <button
              type="button"
              onClick={() => setActivePage('galgame')}
              className="flex shrink-0 items-center gap-1 text-[length:var(--fs-label)] font-medium text-[var(--accent-text)] hover:underline cursor-pointer"
            >
              前往 Galgame 库
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </section>

      {/* 继续观看：整行 16:9 横版卡片横排 */}
      <section className="flex flex-col gap-4">
        <SectionHeader
          title="继续观看"
          actionLabel="全部"
          onAction={() => setActivePage('anime')}
        />

        {summary && summary.recentAnime.length > 0 ? (
          <div className="-mx-1 flex gap-5 overflow-x-auto px-1 pt-1.5 pb-2">
            {summary.recentAnime.map((item) => (
              <ContinueWatchingCard
                key={`${item.bangumiSubjectId}-${item.episodeId}`}
                item={item}
                masked={nsfwSafeMode && item.isNsfw}
                onOpen={() => openAnimeSubject(item.bangumiSubjectId)}
              />
            ))}
          </div>
        ) : (
          <div className="glass-subtle flex flex-wrap items-center justify-between gap-4 px-5 py-6 text-sm text-[var(--text-muted)]">
            <div className="flex items-center gap-3">
              <Tv className="h-5 w-5 shrink-0 opacity-60" />
              <span>还没有追番观看记录，播放番剧后可在这里一键续看</span>
            </div>
            <button
              type="button"
              onClick={() => setActivePage('anime')}
              className="flex shrink-0 items-center gap-1 text-[length:var(--fs-label)] font-medium text-[var(--accent-text)] hover:underline cursor-pointer"
            >
              前往追番
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </section>

      {/* 页面底部数据统计区：7:5 分栏，左右高度严格对齐 */}
      <section className="flex flex-col gap-4">
        <SectionHeader
          title="数据统计"
          subtitle="近 12 个月活动趋势与累计记录"
        />

        <div className="grid grid-cols-1 items-stretch gap-[var(--space-block)] lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          {/* 左 7 列：近 12 个月时长分布 */}
          <GlassCard padding="lg" className="flex h-full flex-col justify-between gap-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                近 12 个月时长分布
              </h3>
              <div className="flex items-center gap-3.5 text-xs text-[var(--text-muted)]">
                <span className="flex items-center gap-1.5">
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-sm"
                    style={{ backgroundColor: 'var(--accent-color)' }}
                  />
                  推 Gal
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-sm bg-sky-500" />
                  看番
                </span>
              </div>
            </div>

            <div className="grid min-h-[196px] flex-1 grid-cols-12 items-end gap-2 pt-2">
              {(summary?.monthlyActivity ?? []).map((m) => {
                const galPct = Math.round((m.galgameSec / monthMaxSec) * 100)
                const aniPct = Math.round((m.animeSec / monthMaxSec) * 100)
                return (
                  <div
                    key={m.month}
                    className="flex h-full flex-col items-center justify-end gap-2"
                    title={`${m.month}：推 Gal ${formatDurationDetail(m.galgameSec)} · 看番 ${formatDurationDetail(m.animeSec)}`}
                  >
                    <div className="flex w-full max-w-[26px] flex-1 flex-col justify-end overflow-hidden rounded-t-[var(--r-sm)] bg-[var(--surface-subtle)]">
                      {aniPct > 0 && (
                        <div
                          className="w-full bg-sky-500/85 transition-all"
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
                    <span className="text-xs text-[var(--text-muted)]">{m.label}</span>
                  </div>
                )
              })}
            </div>
          </GlassCard>

          {/* 右 5 列：2×2 统计数字卡 */}
          <div className="grid h-full grid-cols-2 grid-rows-2 gap-4">
            <StatCard
              icon={<Gamepad2 className="h-4 w-4 text-[var(--accent-color)]" />}
              label="Galgame 收藏"
              value={`${summary?.totalGames ?? 0} 部`}
              hint={`在玩 ${summary?.playingGames ?? 0} · 通关 ${summary?.completedGames ?? 0}`}
            />
            <StatCard
              icon={<Clock className="h-4 w-4 text-[var(--accent-color)]" />}
              label="累计推 Gal"
              value={formatHours(summary?.totalGalgameSec ?? 0)}
              hint={`共记录 ${summary?.totalGameSessions ?? 0} 次游玩`}
            />
            <StatCard
              icon={<Tv className="h-4 w-4 text-sky-500" />}
              label="追番观看"
              value={`${summary?.totalAnimeEpisodesWatched ?? 0} 集`}
              hint={`累计约 ${formatHours(summary?.totalAnimeWatchSec ?? 0)}`}
            />
            <StatCard
              icon={<Flame className="h-4 w-4 text-amber-500" />}
              label="连续活跃"
              value={`${summary?.currentStreakDays ?? 0} 天`}
              hint={`最长 ${summary?.longestStreakDays ?? 0} 天 · 近 30 天 ${summary?.activeDaysLast30 ?? 0} 天`}
            />
          </div>
        </div>
      </section>
    </div>
  )
}

function SectionHeader({
  title,
  subtitle,
  actionLabel,
  onAction
}: {
  title: string
  subtitle?: string
  actionLabel?: string
  onAction?: () => void
}) {
  return (
    <div className="flex items-end justify-between gap-4">
      <div className="min-w-0">
        <h2 className="text-[length:var(--fs-h2)] font-bold leading-snug tracking-tight text-[var(--text-primary)]">
          {title}
        </h2>
        {subtitle && (
          <p className="mt-0.5 text-[length:var(--fs-label)] text-[var(--text-muted)]">
            {subtitle}
          </p>
        )}
      </div>

      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="flex shrink-0 items-center gap-1 rounded-[var(--r-sm)] px-2 py-1 text-[length:var(--fs-label)] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--accent-text)] cursor-pointer"
        >
          {actionLabel}
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}

function HeroGameBanner({
  game,
  isRunning,
  isLaunching,
  masked,
  onLaunch,
  onOpenDetail
}: {
  game: RecentGameItem
  isRunning: boolean
  isLaunching: boolean
  masked: boolean
  onLaunch: () => void
  onOpenDetail: () => void
}) {
  const displayName = game.customName || game.title
  const backdropUrl = game.bgPath || game.coverPath
  const hasPlayed = Boolean(game.lastPlayedAt)

  return (
    <GlassCard padding="none" className="relative flex min-h-[296px] items-center overflow-hidden">
      {/* 模糊放大主视觉背景 */}
      {backdropUrl ? (
        <>
          <img
            src={backdropUrl}
            alt=""
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover object-center',
              masked ? 'blur-3xl opacity-35' : 'blur-2xl opacity-60'
            )}
          />
          <div className="hero-scrim pointer-events-none absolute inset-0" />
        </>
      ) : (
        <div className="hero-empty-bg pointer-events-none absolute inset-0" />
      )}

      {/* 前景主内容 */}
      <div className="relative z-10 flex w-full flex-col gap-6 p-7 sm:flex-row sm:items-center sm:p-8">
        {/* 2:3 清晰封面 */}
        <button
          type="button"
          onClick={onOpenDetail}
          title={`查看《${displayName}》详情`}
          className="poster-cover group relative aspect-[2/3] w-[144px] shrink-0 overflow-hidden rounded-[var(--r-md)] bg-[var(--surface-subtle)] transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-1 sm:w-[156px] cursor-pointer"
        >
          {game.coverPath ? (
            <img
              src={game.coverPath}
              alt={displayName}
              className={cn(
                'h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]',
                masked && 'scale-110 blur-xl'
              )}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[var(--accent-soft)] to-[var(--surface-subtle)] p-3 text-center">
              <Gamepad2 className="h-8 w-8 text-[var(--text-muted)] opacity-50" />
              <span className="line-clamp-2 text-xs font-medium text-[var(--text-secondary)]">
                {displayName}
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
        </button>

        {/* 右侧信息与唯一主操作 */}
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-3.5">
          <div className="flex flex-wrap items-center gap-2.5 text-[length:var(--fs-label)]">
            {isRunning ? (
              <span className="ui-badge-success inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                正在游玩
              </span>
            ) : (
              <span className="accent-pill inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold">
                {hasPlayed ? '继续游玩' : '准备开坑'}
              </span>
            )}
            {game.developer && (
              <span className="truncate text-[var(--text-muted)]">{game.developer}</span>
            )}
          </div>

          <h2 className="line-clamp-2 text-2xl font-bold leading-tight tracking-tight text-[var(--text-primary)]">
            {displayName}
          </h2>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-[var(--text-muted)]" />
              {game.totalPlaytimeSec > 0
                ? `累计 ${formatHours(game.totalPlaytimeSec)}`
                : '尚未记录时长'}
            </span>
            <span className="text-[var(--text-muted)]">·</span>
            <span>{hasPlayed ? formatRelativeTime(game.lastPlayedAt) : '尚未开始游玩'}</span>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            {isRunning ? (
              <button
                type="button"
                disabled
                className="ui-badge-success flex h-10 items-center gap-2 rounded-[var(--r-sm)] px-5 text-sm font-semibold cursor-not-allowed"
              >
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                正在游玩中
              </button>
            ) : (
              <button
                type="button"
                disabled={isLaunching}
                onClick={onLaunch}
                className="accent-btn flex h-10 items-center gap-2 px-5 text-sm shadow-sm cursor-pointer"
              >
                <Play className="h-4 w-4 fill-current" />
                {isLaunching ? '正在启动...' : hasPlayed ? '继续游玩' : '开始游玩'}
              </button>
            )}

            <button
              type="button"
              onClick={onOpenDetail}
              className="ui-btn-secondary flex h-10 items-center gap-1.5 px-4 text-sm font-medium cursor-pointer"
            >
              详情
            </button>
          </div>
        </div>
      </div>
    </GlassCard>
  )
}

function HeroEmptyBanner({
  onImport,
  onOpenAnime
}: {
  onImport: () => void
  onOpenAnime: () => void
}) {
  return (
    <GlassCard padding="none" className="relative flex min-h-[296px] items-center overflow-hidden">
      <div className="hero-empty-bg pointer-events-none absolute inset-0" />

      <div className="relative z-10 flex w-full flex-col gap-6 p-7 sm:flex-row sm:items-center sm:p-8">
        <div className="flex aspect-[2/3] w-[144px] shrink-0 flex-col items-center justify-center gap-2 rounded-[var(--r-md)] bg-[var(--surface-subtle)] text-[var(--text-muted)] sm:w-[156px]">
          <Gamepad2 className="h-9 w-9 opacity-55" />
          <span className="text-xs font-medium">2:3 作品封面</span>
        </div>

        <div className="flex min-w-0 flex-1 flex-col justify-center gap-3.5">
          <div className="flex items-center">
            <span className="accent-pill inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold">
              快速开始
            </span>
          </div>

          <h2 className="text-2xl font-bold leading-tight tracking-tight text-[var(--text-primary)]">
            导入你的第一部作品
          </h2>

          <p className="max-w-xl text-sm leading-relaxed text-[var(--text-secondary)]">
            将本地 Galgame 目录或启动程序加入收藏库，自动追踪游玩时长、备份存档快照，并一键刮削封面与作品资料。
          </p>

          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onImport}
              className="accent-btn flex h-10 items-center gap-2 px-5 text-sm shadow-sm cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              导入第一部作品
            </button>
            <button
              type="button"
              onClick={onOpenAnime}
              className="ui-btn-secondary flex h-10 items-center gap-1.5 px-4 text-sm font-medium cursor-pointer"
            >
              <Tv className="h-4 w-4" />
              前往追番
            </button>
          </div>
        </div>
      </div>
    </GlassCard>
  )
}

function ContinueWatchingCard({
  item,
  masked,
  onOpen
}: {
  item: RecentAnimeItem
  masked: boolean
  onOpen: () => void
}) {
  const ratio =
    item.durationSec > 0
      ? Math.min(100, Math.round((item.positionSec / item.durationSec) * 100))
      : item.syncedToBgm
        ? 100
        : 0
  const isCompleted = ratio >= 85 || item.syncedToBgm
  const baseTitle = item.subjectTitle || `番剧 #${item.bangumiSubjectId}`
  const displayTitle =
    item.episodeSort !== null ? `${baseTitle} · 第 ${item.episodeSort} 集` : baseTitle
  const timeText =
    item.durationSec > 0
      ? `${formatVideoTime(item.positionSec)} / ${formatVideoTime(item.durationSec)}`
      : isCompleted
        ? '已看完'
        : `${ratio}%`

  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex w-[264px] shrink-0 cursor-pointer flex-col text-left outline-none focus-visible:[&_.poster-cover]:ring-2 focus-visible:[&_.poster-cover]:ring-[var(--accent-color)]"
    >
      {/* 16:9 横版封面容器 + 底部进度条 */}
      <div className="poster-cover relative aspect-video w-full overflow-hidden rounded-[var(--r-md)] bg-[var(--surface-subtle)] transition-[transform,box-shadow] duration-200 ease-out group-hover:-translate-y-1">
        {item.coverUrl ? (
          <img
            src={item.coverUrl}
            alt={baseTitle}
            loading="lazy"
            className={cn(
              'h-full w-full object-cover object-[center_25%] transition duration-300 ease-out group-hover:scale-[1.03]',
              masked && 'scale-110 blur-xl'
            )}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-sky-500/15 to-[var(--surface-subtle)] p-4 text-center">
            <Tv className="h-7 w-7 text-[var(--text-muted)] opacity-55" />
            <span className="line-clamp-1 text-[length:var(--fs-label)] font-medium text-[var(--text-secondary)]">
              {baseTitle}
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

        {/* 左上角状态角标 */}
        {(isCompleted || item.isNsfw) && (
          <div className="pointer-events-none absolute top-2 left-2 z-10 flex flex-wrap items-center gap-1.5">
            {isCompleted && (
              <span className="inline-flex items-center gap-1 rounded-[var(--r-sm)] bg-emerald-500/90 px-2 py-0.5 text-xs font-semibold text-white shadow-sm backdrop-blur-sm">
                <CheckCircle2 className="h-3 w-3" />
                已看完
              </span>
            )}
            {item.isNsfw && (
              <span className="rounded-[var(--r-sm)] bg-rose-500/90 px-2 py-0.5 text-xs font-semibold text-white shadow-sm backdrop-blur-sm">
                R18
              </span>
            )}
          </div>
        )}

        {/* 悬停轻暗部渐变 + 播放按钮 */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-end justify-end bg-gradient-to-t from-black/70 via-black/20 to-transparent p-3 pt-10 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
          <span
            style={{ borderRadius: '9999px' }}
            className="accent-btn flex h-9 w-9 translate-y-1.5 items-center justify-center shadow-lg transition duration-200 group-hover:translate-y-0"
          >
            <Play className="h-3.5 w-3.5 translate-x-[1px] fill-current" />
          </span>
        </div>

        {/* 底部 3px 观看进度条 */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[3px] bg-black/45">
          <div
            className="h-full bg-[var(--accent-color)] transition-[width] duration-300"
            style={{ width: `${Math.max(ratio > 0 ? 4 : 0, ratio)}%` }}
          />
        </div>
      </div>

      {/* 封面下方文字区：番名·集数 + 相对时间/进度 */}
      <div className="mt-2.5 flex flex-col gap-0.5 px-0.5">
        <div
          title={displayTitle}
          className="truncate text-sm font-semibold leading-snug text-[var(--text-primary)] transition-colors group-hover:text-[var(--accent-text)]"
        >
          {displayTitle}
        </div>
        <div className="flex items-center justify-between gap-2 text-xs leading-snug text-[var(--text-muted)]">
          <span className="truncate">{formatRelativeTime(item.updatedAt)}</span>
          <span className="shrink-0 font-mono">{timeText}</span>
        </div>
      </div>
    </button>
  )
}

function StatCard({
  icon,
  label,
  value,
  hint
}: {
  icon: ReactNode
  label: string
  value: string
  hint: string
}) {
  return (
    <GlassCard
      padding="none"
      className="flex h-full flex-col justify-between gap-3 p-4 xl:p-5"
    >
      <div className="flex items-center justify-between gap-2 text-[length:var(--fs-label)] text-[var(--text-muted)]">
        <span className="truncate font-medium">{label}</span>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--r-sm)] bg-[var(--surface-subtle)]">
          {icon}
        </span>
      </div>
      <div className="flex flex-col gap-1">
        <div className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          {value}
        </div>
        <div className="truncate text-xs text-[var(--text-muted)]" title={hint}>
          {hint}
        </div>
      </div>
    </GlassCard>
  )
}
