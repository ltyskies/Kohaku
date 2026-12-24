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
import { ModalOverlay } from '@renderer/components/ModalOverlay'
import { cn } from '@renderer/lib/cn'
import { useAppStore } from '@renderer/stores/useAppStore'
import { formatUserError } from '@shared/utils/error-message'
import { GameDetailView } from './GameDetailView'
import { ImportGameModal } from './ImportGameModal'
import { ScrapeMetadataModal } from './ScrapeMetadataModal'
import {
  formatPlaytime,
  PLAY_STATUS_BADGE_CLASS,
  PLAY_STATUS_LABELS,
  PLAY_STATUS_OVERLAY_CLASS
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
      pushToast(`本次游玩已记录：+${formatPlaytime(session.durationSec)}`, 'info')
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
      pushToast(formatUserError(err, '创建分组失败，请稍后重试'), 'error')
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
      pushToast(formatUserError(err, '删除分组失败，请稍后重试'), 'error')
    }
  }

  const handleQuickLaunch = async (game: GameRecord) => {
    try {
      await window.api.galgame.launchGame(game.id)
      pushToast(`已启动《${game.customName || game.title}》`, 'success')
    } catch (err) {
      pushToast(formatUserError(err, '启动游戏失败，请检查启动设置'), 'error')
    }
  }

  const refreshLibrary = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['galgame', 'games'] }),
      queryClient.invalidateQueries({ queryKey: ['galgame', 'groups'] })
    ])
  }

  // 若选中了某个游戏，展示独立详情页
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
      className="relative flex min-h-full w-full flex-col gap-6 pb-8"
    >
      {/* 拖拽导入提示遮罩 */}
      {isDragOver && (
        <ModalOverlay pointerEventsNone>
          <div className="kohaku-modal flex flex-col items-center gap-3 border-2 border-dashed border-[var(--accent-color)] px-12 py-9">
            <Upload className="h-8 w-8 text-[var(--accent-color)]" />
            <div className="text-base font-semibold text-[var(--text-primary)]">
              松开鼠标即可导入游戏
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              支持直接拖入游戏文件夹或启动程序
            </div>
          </div>
        </ModalOverlay>
      )}

      {/* 页头 */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Galgame 库
          </h1>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            共收录 {games.length} 部作品，支持将游戏文件夹直接拖入窗口导入
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {runningGames.length > 0 && (
            <div className="ui-badge-success flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
              正在游玩：{runningGames.map((r) => r.title).join('、')}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setImportInitialPath(null)
              setImportOpen(true)
            }}
            className="accent-btn flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs shadow-sm cursor-pointer"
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
            'rounded-full px-3.5 py-1.5 text-xs font-medium transition cursor-pointer',
            groupFilter === 'all' ? 'accent-btn' : 'ui-btn-secondary'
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
                'group flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-medium transition',
                active ? 'accent-btn' : 'ui-btn-secondary'
              )}
            >
              <button
                type="button"
                onClick={() => setGroupFilter(g.id)}
                className="cursor-pointer"
              >
                {g.name} ({g.gameCount})
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteGroup(g.id, g.name)}
                className="ml-0.5 hidden rounded-full p-0.5 transition hover:opacity-75 group-hover:inline-flex cursor-pointer"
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
              className="ui-input w-36 rounded-full px-3 py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={() => void handleCreateGroup()}
              className="accent-btn rounded-full px-3 py-1.5 text-xs cursor-pointer"
            >
              确定
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setCreatingGroup(true)}
            className="flex items-center gap-1 rounded-full border border-dashed border-[var(--glass-border-strong)] px-3.5 py-1.5 text-xs text-[var(--text-muted)] transition hover:border-[var(--accent-color)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            新建分组
          </button>
        )}
      </div>

      {/* 检索与筛选工具栏 */}
      <GlassCard padding="sm" className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索标题、原名、社团或标签..."
            className="ui-input w-full py-2 pl-9 pr-3 text-xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {(['all', 'unplayed', 'playing', 'finished', 'shelved'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={cn(
                'rounded-lg px-2.5 py-1.5 text-xs transition cursor-pointer',
                statusFilter === st
                  ? 'accent-pill font-medium'
                  : 'text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
              )}
            >
              {st === 'all' ? '全部状态' : PLAY_STATUS_LABELS[st]}
            </button>
          ))}
        </div>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortKey)}
          className="ui-input px-3 py-1.5 text-xs"
        >
          <option value="updated">最近更新</option>
          <option value="lastPlayed">最近游玩</option>
          <option value="playtime">游玩时长</option>
          <option value="title">按名称排序</option>
        </select>

        <div className="flex rounded-lg border border-[var(--glass-border)] bg-[var(--surface-subtle)] p-0.5">
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={cn(
              'rounded-md p-1.5 transition cursor-pointer',
              viewMode === 'grid'
                ? 'accent-btn'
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
              'rounded-md p-1.5 transition cursor-pointer',
              viewMode === 'list'
                ? 'accent-btn'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            )}
            title="列表视图"
          >
            <List className="h-3.5 w-3.5" />
          </button>
        </div>
      </GlassCard>

      {/* 空状态 / 列表展示 */}
      {games.length === 0 ? (
        <GlassCard className="flex flex-col items-center justify-center gap-3.5 py-20 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-color)]">
            <Gamepad2 className="h-7 w-7" />
          </div>
          <div className="text-base font-semibold text-[var(--text-primary)]">
            还没有收录任何 Galgame
          </div>
          <p className="max-w-md text-xs leading-relaxed text-[var(--text-muted)]">
            把游戏文件夹直接拖进这个窗口，或点击下方按钮导入，随后就能一键搜索封面与作品简介。
          </p>
          <button
            type="button"
            onClick={() => {
              setImportInitialPath(null)
              setImportOpen(true)
            }}
            className="accent-btn mt-1 flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs shadow-sm cursor-pointer"
          >
            <FolderPlus className="h-4 w-4" />
            导入第一部作品
          </button>
        </GlassCard>
      ) : filteredGames.length === 0 ? (
        <GlassCard className="py-14 text-center text-xs text-[var(--text-muted)]">
          当前筛选条件下没有匹配的作品，试试清空搜索词或切换分组。
        </GlassCard>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {filteredGames.map((game) => {
            const displayTitle = game.customName || game.title
            const masked = nsfwSafeMode && game.isNsfw
            const isRunning = runningMap.has(game.id)

            return (
              <div
                key={game.id}
                onClick={() => setSelectedGameId(game.id)}
                className="glass-surface group relative flex cursor-pointer flex-col overflow-hidden transition duration-200 hover:-translate-y-1 hover:border-[var(--accent-color)]"
              >
                <div className="relative aspect-[3/4] w-full overflow-hidden bg-[var(--surface-subtle)]">
                  {game.coverUrl ? (
                    <img
                      src={game.coverUrl}
                      alt={displayTitle}
                      className={cn(
                        'h-full w-full object-cover transition duration-300 group-hover:scale-105',
                        masked && 'scale-110 blur-xl'
                      )}
                    />
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center gap-2.5 bg-gradient-to-br from-[var(--accent-soft)] to-[var(--surface-subtle)] p-4 text-center">
                      <Gamepad2 className="h-8 w-8 text-[var(--accent-color)] opacity-80" />
                      <span className="line-clamp-2 text-xs font-medium text-[var(--text-secondary)]">
                        {displayTitle}
                      </span>
                    </div>
                  )}

                  {masked && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35">
                      <span className="flex items-center gap-1 rounded-full bg-black/75 px-2.5 py-1 text-[11px] font-medium text-white">
                        <EyeOff className="h-3 w-3" />
                        隐私模糊
                      </span>
                    </div>
                  )}

                  {/* 左上状态角标 */}
                  <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
                    <span
                      className={cn(
                        'rounded-md px-2 py-0.5 text-[10px] font-semibold shadow-sm backdrop-blur-md',
                        PLAY_STATUS_OVERLAY_CLASS[game.playStatus]
                      )}
                    >
                      {PLAY_STATUS_LABELS[game.playStatus]}
                    </span>
                    {isRunning && (
                      <span className="flex items-center gap-1 rounded-md bg-emerald-600/90 px-2 py-0.5 text-[10px] font-semibold text-white shadow-sm">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                        游玩中
                      </span>
                    )}
                  </div>

                  {/* 悬停快捷按钮 */}
                  <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/85 via-black/45 to-transparent p-3 opacity-0 transition group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        void handleQuickLaunch(game)
                      }}
                      className="accent-btn flex items-center gap-1 rounded-lg px-3 py-1.5 text-[11px] shadow cursor-pointer"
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
                      className="rounded-lg bg-black/65 p-1.5 text-white transition hover:bg-black/85 cursor-pointer"
                      title="搜图与简介"
                    >
                      <AmberIcon className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-1 flex-col justify-between gap-1.5 p-3.5">
                  <div
                    className="truncate text-sm font-semibold text-[var(--text-primary)]"
                    title={displayTitle}
                  >
                    {displayTitle}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                    <span className="truncate">{game.developer || '未知社团'}</span>
                    <span className="shrink-0 font-medium">
                      {formatPlaytime(game.totalPlaytimeSec)}
                    </span>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredGames.map((game) => {
            const displayTitle = game.customName || game.title
            const masked = nsfwSafeMode && game.isNsfw
            const isRunning = runningMap.has(game.id)

            return (
              <div
                key={game.id}
                onClick={() => setSelectedGameId(game.id)}
                className="glass-surface flex cursor-pointer items-center justify-between gap-4 p-3.5 transition hover:border-[var(--accent-color)]"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3.5 overflow-hidden">
                  <div className="relative h-14 w-11 shrink-0 overflow-hidden rounded-lg bg-[var(--surface-subtle)]">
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
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        title={displayTitle}
                        className="min-w-0 truncate text-sm font-semibold text-[var(--text-primary)]"
                      >
                        {displayTitle}
                      </span>
                      <span
                        className={cn(
                          'shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-medium',
                          PLAY_STATUS_BADGE_CLASS[game.playStatus]
                        )}
                      >
                        {PLAY_STATUS_LABELS[game.playStatus]}
                      </span>
                      {isRunning && (
                        <span className="ui-badge-success shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-medium">
                          游玩中
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex min-w-0 items-center gap-3 overflow-hidden whitespace-nowrap text-xs text-[var(--text-muted)]">
                      <span className="min-w-0 truncate">{game.developer || '未知社团'}</span>
                      {game.releaseDate && <span className="shrink-0">{game.releaseDate}</span>}
                      <span className="flex shrink-0 items-center gap-1">
                        <Clock className="h-3 w-3 shrink-0" />
                        {formatPlaytime(game.totalPlaytimeSec)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      setScraperTarget(game)
                    }}
                    className="ui-btn-secondary shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
                  >
                    搜简介
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      void handleQuickLaunch(game)
                    }}
                    className="accent-btn flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs cursor-pointer"
                  >
                    <Play className="h-3 w-3 shrink-0 fill-current" />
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
