import { useEffect, useMemo, useState, type DragEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Clock,
  EyeOff,
  FolderPlus,
  Gamepad2,
  LayoutGrid,
  List,
  Play,
  Plus,
  Search,
  Trash2,
  Upload
} from 'lucide-react'
import type { GamePlayStatus, GameRecord, RunningGameState } from '@shared/types'
import { AmberIcon } from '@renderer/components/AmberIcon'
import { GlassCard } from '@renderer/components/GlassCard'
import { cn } from '@renderer/lib/cn'
import { useAppStore } from '@renderer/stores/useAppStore'
import { GameDetailView } from './GameDetailView'
import { ImportGameModal } from './ImportGameModal'
import { ScrapeMetadataModal } from './ScrapeMetadataModal'
import {
  formatPlaytime,
  PLAY_STATUS_BADGE_CLASS,
  PLAY_STATUS_LABELS
} from './utils'

type SortKey = 'updated' | 'lastPlayed' | 'playtime' | 'title'
type ViewMode = 'grid' | 'list'

export function GalgamePage() {
  const queryClient = useQueryClient()
  const nsfwSafeMode = useAppStore((s) => s.general.nsfwSafeMode)
  const pushToast = useAppStore((s) => s.pushToast)

  const [selectedGameId, setSelectedGameId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<GamePlayStatus | 'all'>('all')
  const [groupFilter, setGroupFilter] = useState<string>('all')
  const [sortBy, setSortBy] = useState<SortKey>('updated')
  const [viewMode, setViewMode] = useState<ViewMode>('grid')

  const [importOpen, setImportOpen] = useState(false)
  const [importInitialPath, setImportInitialPath] = useState<string | null>(null)
  const [scraperTarget, setScraperTarget] = useState<GameRecord | null>(null)

  const [creatingGroup, setCreatingGroup] = useState(false)
  const [newGroupName, setNewGroupName] = useState('')
  const [isDragOver, setIsDragOver] = useState(false)
  const [runningGames, setRunningGames] = useState<RunningGameState[]>([])

  const gamesQuery = useQuery({
    queryKey: ['galgame', 'games'],
    queryFn: () => window.api.galgame.listGames()
  })

  const groupsQuery = useQuery({
    queryKey: ['galgame', 'groups'],
    queryFn: () => window.api.galgame.listGroups()
  })

  useEffect(() => {
    void window.api.galgame.getRunning().then(setRunningGames)
    const unsubRunning = window.api.galgame.onRunningChanged(setRunningGames)
    const unsubSession = window.api.galgame.onSessionRecorded((session) => {
      void queryClient.invalidateQueries({ queryKey: ['galgame', 'games'] })
      void queryClient.invalidateQueries({
        queryKey: ['galgame', 'sessions', session.gameId]
      })
      pushToast(`本次游玩已结算：+${formatPlaytime(session.durationSec)}`, 'info')
    })
    return () => {
      unsubRunning()
      unsubSession()
    }
  }, [queryClient, pushToast])

  const games = gamesQuery.data ?? []
  const groups = groupsQuery.data ?? []

  const runningMap = useMemo(
    () => new Map(runningGames.map((r) => [r.gameId, r])),
    [runningGames]
  )

  const selectedGame = useMemo(
    () => games.find((g) => g.id === selectedGameId) ?? null,
    [games, selectedGameId]
  )

  const filteredGames = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = games.filter((g) => {
      if (statusFilter !== 'all' && g.playStatus !== statusFilter) return false
      if (groupFilter !== 'all' && !g.groupIds.includes(groupFilter)) return false
      if (!q) return true
      const haystack = [
        g.title,
        g.customName ?? '',
        g.originalTitle ?? '',
        g.developer ?? '',
        ...g.aliases,
        ...g.tags
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'lastPlayed':
          return (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0)
        case 'playtime':
          return b.totalPlaytimeSec - a.totalPlaytimeSec
        case 'title':
          return (a.customName || a.title).localeCompare(b.customName || b.title, 'zh-CN')
        case 'updated':
        default:
          return b.updatedAt - a.updatedAt
      }
    })
  }, [games, search, statusFilter, groupFilter, sortBy])

  const handleDragOver = (e: DragEvent) => {
    e.preventDefault()
    if (!isDragOver) setIsDragOver(true)
  }

  const handleDragLeave = (e: DragEvent) => {
    e.preventDefault()
    if (e.currentTarget === e.target) setIsDragOver(false)
  }

  const handleDrop = (e: DragEvent) => {
    e.preventDefault()
    setIsDragOver(false)
    const file = e.dataTransfer.files?.[0]
    if (!file) return
    const droppedPath = window.api.assets.getPathForFile(file)
    if (!droppedPath) {
      pushToast('无法获取拖入文件的本地路径', 'error')
      return
    }
    setImportInitialPath(droppedPath)
    setImportOpen(true)
  }

  const handleCreateGroup = async () => {
    const trimmed = newGroupName.trim()
    if (!trimmed) return
    try {
      await window.api.galgame.createGroup(trimmed)
      setNewGroupName('')
      setCreatingGroup(false)
      await queryClient.invalidateQueries({ queryKey: ['galgame', 'groups'] })
      pushToast(`已创建分组「${trimmed}」`, 'success')
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '创建分组失败', 'error')
    }
  }

  const handleDeleteGroup = async (groupId: string, name: string) => {
    if (!window.confirm(`确定删除分组「${name}」吗？（不会删除分组内的游戏）`)) return
    try {
      await window.api.galgame.deleteGroup(groupId)
      if (groupFilter === groupId) setGroupFilter('all')
      await queryClient.invalidateQueries({ queryKey: ['galgame', 'groups'] })
      await queryClient.invalidateQueries({ queryKey: ['galgame', 'games'] })
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '删除分组失败', 'error')
    }
  }

  const handleQuickLaunch = async (game: GameRecord) => {
    try {
      await window.api.galgame.launchGame(game.id)
      pushToast(`已启动《${game.customName || game.title}》`, 'success')
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '启动失败', 'error')
    }
  }

  const refreshLibrary = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['galgame', 'games'] }),
      queryClient.invalidateQueries({ queryKey: ['galgame', 'groups'] })
    ])
  }

  // 若选中了某个游戏，展示详情页
  if (selectedGame) {
    return (
      <>
        <GameDetailView
          game={selectedGame}
          groups={groups}
          runningState={runningMap.get(selectedGame.id)}
          onBack={() => {
            setSelectedGameId(null)
            void refreshLibrary()
          }}
          onOpenScraper={() => setScraperTarget(selectedGame)}
          onDeleted={() => {
            setSelectedGameId(null)
            void refreshLibrary()
          }}
          onUpdated={() => {
            void refreshLibrary()
          }}
        />
        <ScrapeMetadataModal
          game={scraperTarget}
          onClose={() => setScraperTarget(null)}
          onApplied={() => {
            setScraperTarget(null)
            void refreshLibrary()
          }}
        />
      </>
    )
  }

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative flex min-h-full w-full flex-col gap-5"
    >
      {/* 拖拽导入提示遮罩 */}
      {isDragOver && (
        <div className="pointer-events-none fixed inset-y-0 right-0 left-[var(--sidebar-width,228px)] z-40 flex items-center justify-center bg-black/55 backdrop-blur-sm transition-[left] duration-200">
          <div className="glass-surface flex flex-col items-center gap-3 border-2 border-dashed border-[var(--accent-color)] px-10 py-8">
            <Upload className="h-8 w-8 text-[var(--accent-color)]" />
            <div className="text-base font-semibold">松开鼠标以导入 Galgame</div>
            <div className="text-xs text-[var(--text-muted)]">
              支持直接拖入游戏主程序 .exe 或游戏安装目录
            </div>
          </div>
        </div>
      )}

      {/* 页头 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Galgame 库</h1>
        </div>

        <div className="flex items-center gap-2.5">
          {runningGames.length > 0 && (
            <div className="flex items-center gap-2 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1.5 text-xs text-emerald-300">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
              正在运行：{runningGames.map((r) => r.title).join('、')}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setImportInitialPath(null)
              setImportOpen(true)
            }}
            className="flex items-center gap-1.5 rounded-xl bg-[var(--accent-color)] px-4 py-2 text-xs font-semibold text-white shadow transition hover:brightness-110"
          >
            <FolderPlus className="h-4 w-4" />
            导入游戏
          </button>
        </div>
      </div>

      {/* 分组栏 */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setGroupFilter('all')}
          className={cn(
            'rounded-full px-3.5 py-1.5 text-xs font-medium transition',
            groupFilter === 'all'
              ? 'bg-[var(--accent-color)] text-white'
              : 'glass-subtle text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          )}
        >
          全部作品 ({games.length})
        </button>

        {groups.map((g) => {
          const active = groupFilter === g.id
          return (
            <div
              key={g.id}
              className={cn(
                'group flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium transition',
                active
                  ? 'bg-[var(--accent-color)] text-white'
                  : 'glass-subtle text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              <button type="button" onClick={() => setGroupFilter(g.id)}>
                {g.name} ({g.gameCount})
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteGroup(g.id, g.name)}
                className="ml-0.5 hidden rounded-full p-0.5 hover:bg-black/25 group-hover:inline-flex"
                title="删除分组"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          )
        })}

        {creatingGroup ? (
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              autoFocus
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleCreateGroup()
                if (e.key === 'Escape') setCreatingGroup(false)
              }}
              placeholder="输入分组名..."
              className="w-32 rounded-full border border-[var(--accent-color)] bg-black/25 px-3 py-1 text-xs outline-none"
            />
            <button
              type="button"
              onClick={() => void handleCreateGroup()}
              className="rounded-full bg-[var(--accent-color)] px-2.5 py-1 text-xs text-white"
            >
              确定
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setCreatingGroup(true)}
            className="flex items-center gap-1 rounded-full border border-dashed border-[var(--glass-border)] px-3 py-1.5 text-xs text-[var(--text-muted)] transition hover:border-[var(--accent-color)] hover:text-[var(--text-primary)]"
          >
            <Plus className="h-3.5 w-3.5" />
            新建分组
          </button>
        )}
      </div>

      {/* 检索与筛选工具栏 */}
      <GlassCard className="flex flex-wrap items-center gap-3 p-3.5">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="实时搜索标题、原名、别名、社团或标签..."
            className="w-full rounded-lg border border-[var(--glass-border)] bg-black/20 py-1.5 pl-9 pr-3 text-xs outline-none focus:border-[var(--accent-color)]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {(['all', 'unplayed', 'playing', 'finished', 'shelved'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={cn(
                'rounded-lg px-2.5 py-1.5 text-xs transition',
                statusFilter === st
                  ? 'bg-[var(--accent-soft)] font-medium text-[var(--accent-color)]'
                  : 'text-[var(--text-muted)] hover:bg-white/5 hover:text-[var(--text-primary)]'
              )}
            >
              {st === 'all' ? '全部状态' : PLAY_STATUS_LABELS[st]}
            </button>
          ))}
        </div>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortKey)}
          className="rounded-lg border border-[var(--glass-border)] bg-black/25 px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent-color)]"
        >
          <option value="updated" className="bg-zinc-900 text-white">
            最近更新
          </option>
          <option value="lastPlayed" className="bg-zinc-900 text-white">
            最近游玩
          </option>
          <option value="playtime" className="bg-zinc-900 text-white">
            游玩时长
          </option>
          <option value="title" className="bg-zinc-900 text-white">
            按名称排序
          </option>
        </select>

        <div className="flex rounded-lg border border-[var(--glass-border)] bg-black/20 p-0.5">
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={cn(
              'rounded-md p-1.5 transition',
              viewMode === 'grid'
                ? 'bg-[var(--accent-color)] text-white'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            )}
            title="海报网格"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={cn(
              'rounded-md p-1.5 transition',
              viewMode === 'list'
                ? 'bg-[var(--accent-color)] text-white'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            )}
            title="紧凑列表"
          >
            <List className="h-3.5 w-3.5" />
          </button>
        </div>
      </GlassCard>

      {/* 空状态 / 列表展示 */}
      {games.length === 0 ? (
        <GlassCard className="flex flex-col items-center justify-center gap-3 py-16 text-center">
          <Gamepad2 className="h-10 w-10 text-[var(--accent-color)] opacity-80" />
          <div className="text-base font-semibold">还没有收录任何 Galgame</div>
          <p className="max-w-md text-xs text-[var(--text-muted)]">
            直接将游戏安装目录或 .exe 文件拖入本窗口，或点击下方按钮导入；随后即可一键从 VNDB / Bangumi / YMGal 多源搜索封面与元数据。
          </p>
          <button
            type="button"
            onClick={() => {
              setImportInitialPath(null)
              setImportOpen(true)
            }}
            className="mt-2 flex items-center gap-1.5 rounded-xl bg-[var(--accent-color)] px-5 py-2.5 text-xs font-semibold text-white shadow hover:brightness-110"
          >
            <FolderPlus className="h-4 w-4" />
            导入第一部作品
          </button>
        </GlassCard>
      ) : filteredGames.length === 0 ? (
        <GlassCard className="py-12 text-center text-xs text-[var(--text-muted)]">
          当前筛选条件下没有匹配的作品，试试清空搜索词或切换分组。
        </GlassCard>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(185px,1fr))] gap-4">
          {filteredGames.map((game) => {
            const displayTitle = game.customName || game.title
            const masked = nsfwSafeMode && game.isNsfw
            const isRunning = runningMap.has(game.id)

            return (
              <div
                key={game.id}
                onClick={() => setSelectedGameId(game.id)}
                className="glass-surface group relative flex cursor-pointer flex-col overflow-hidden transition hover:-translate-y-0.5 hover:border-[var(--accent-color)]"
              >
                <div className="relative aspect-[3/4] w-full overflow-hidden bg-black/30">
                  {game.coverUrl ? (
                    <img
                      src={game.coverUrl}
                      alt={displayTitle}
                      className={cn(
                        'h-full w-full object-cover transition duration-300 group-hover:scale-105',
                        masked && 'scale-110 blur-lg'
                      )}
                    />
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[var(--accent-soft)] to-black/40 p-3 text-center">
                      <Gamepad2 className="h-7 w-7 text-[var(--accent-color)] opacity-80" />
                      <span className="line-clamp-2 text-xs font-medium text-[var(--text-secondary)]">
                        {displayTitle}
                      </span>
                    </div>
                  )}

                  {masked && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35">
                      <span className="flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-[11px] text-white">
                        <EyeOff className="h-3 w-3" />
                        已遮罩
                      </span>
                    </div>
                  )}

                  {/* 状态角标 */}
                  <div className="absolute left-2 top-2 flex items-center gap-1">
                    <span
                      className={cn(
                        'rounded-md px-1.5 py-0.5 text-[10px] font-medium backdrop-blur-md',
                        PLAY_STATUS_BADGE_CLASS[game.playStatus]
                      )}
                    >
                      {PLAY_STATUS_LABELS[game.playStatus]}
                    </span>
                    {isRunning && (
                      <span className="flex items-center gap-1 rounded-md bg-emerald-500/85 px-1.5 py-0.5 text-[10px] font-medium text-white">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                        运行中
                      </span>
                    )}
                  </div>

                  {/* 悬停快捷按钮 */}
                  <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/85 via-black/40 to-transparent p-2.5 opacity-0 transition group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        void handleQuickLaunch(game)
                      }}
                      className="flex items-center gap-1 rounded-lg bg-[var(--accent-color)] px-2.5 py-1 text-[11px] font-medium text-white shadow hover:brightness-110"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      启动
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setScraperTarget(game)
                      }}
                      className="rounded-lg bg-black/60 p-1.5 text-white hover:bg-black/80"
                      title="多源搜索元数据"
                    >
                      <AmberIcon className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-1 flex-col justify-between gap-1 p-3">
                  <div className="truncate text-xs font-semibold" title={displayTitle}>
                    {displayTitle}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                    <span className="truncate">{game.developer || '未知社团'}</span>
                    <span className="shrink-0">{formatPlaytime(game.totalPlaytimeSec)}</span>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="space-y-2">
          {filteredGames.map((game) => {
            const displayTitle = game.customName || game.title
            const masked = nsfwSafeMode && game.isNsfw
            const isRunning = runningMap.has(game.id)

            return (
              <div
                key={game.id}
                onClick={() => setSelectedGameId(game.id)}
                className="glass-surface flex cursor-pointer items-center justify-between gap-4 p-3 transition hover:border-[var(--accent-color)]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="relative h-14 w-10 shrink-0 overflow-hidden rounded-md bg-black/30">
                    {game.coverUrl ? (
                      <img
                        src={game.coverUrl}
                        alt={displayTitle}
                        className={cn(
                          'h-full w-full object-cover',
                          masked && 'scale-110 blur-md'
                        )}
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center">
                        <Gamepad2 className="h-4 w-4 text-[var(--accent-color)]" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold">{displayTitle}</span>
                      <span
                        className={cn(
                          'rounded px-1.5 py-0.5 text-[10px]',
                          PLAY_STATUS_BADGE_CLASS[game.playStatus]
                        )}
                      >
                        {PLAY_STATUS_LABELS[game.playStatus]}
                      </span>
                      {isRunning && (
                        <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">
                          运行中
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
                      <span>{game.developer || '未知社团'}</span>
                      {game.releaseDate && <span>{game.releaseDate}</span>}
                      <span className="flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatPlaytime(game.totalPlaytimeSec)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      setScraperTarget(game)
                    }}
                    className="glass-subtle rounded-lg px-2.5 py-1.5 text-xs hover:border-[var(--accent-color)]"
                  >
                    搜索
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      void handleQuickLaunch(game)
                    }}
                    className="flex items-center gap-1 rounded-lg bg-[var(--accent-color)] px-3 py-1.5 text-xs font-medium text-white hover:brightness-110"
                  >
                    <Play className="h-3 w-3 fill-current" />
                    启动
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* 弹窗 */}
      <ImportGameModal
        open={importOpen}
        initialPath={importInitialPath}
        groups={groups}
        onClose={() => setImportOpen(false)}
        onCreated={(created, openScraper) => {
          setImportOpen(false)
          void refreshLibrary()
          if (openScraper) {
            setSelectedGameId(created.id)
            setScraperTarget(created)
          }
        }}
      />

      <ScrapeMetadataModal
        game={scraperTarget}
        onClose={() => setScraperTarget(null)}
        onApplied={() => {
          setScraperTarget(null)
          void refreshLibrary()
        }}
      />
    </div>
  )
}
