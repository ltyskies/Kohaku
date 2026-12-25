import { useEffect, useMemo, useState, type DragEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Clock,
  FolderPlus,
  Gamepad2,
  LayoutGrid,
  List,
  Play,
  Plus,
  Search,
  Trash2,
  Upload,
  X
} from 'lucide-react'
import type { GamePlayStatus, GameRecord, RunningGameState } from '@shared/types'
import { AmberIcon } from '@renderer/components/AmberIcon'
import { GlassCard } from '@renderer/components/GlassCard'
import { ModalOverlay } from '@renderer/components/ModalOverlay'
import { PageHeader } from '@renderer/components/PageHeader'
import { POSTER_GRID_CLASS, PosterCard } from '@renderer/components/PosterCard'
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
  const pendingGalgameId = useAppStore((s) => s.pendingGalgameId)
  const clearPendingGalgameDetail = useAppStore((s) => s.clearPendingGalgameDetail)
  const pendingGalgameImport = useAppStore((s) => s.pendingGalgameImport)
  const clearPendingGalgameImport = useAppStore((s) => s.clearPendingGalgameImport)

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

  useEffect(() => {
    if (pendingGalgameId) {
      setSelectedGameId(pendingGalgameId)
      clearPendingGalgameDetail()
    }
  }, [pendingGalgameId, clearPendingGalgameDetail])

  useEffect(() => {
    if (pendingGalgameImport) {
      setSelectedGameId(null)
      setImportInitialPath(null)
      setImportOpen(true)
      clearPendingGalgameImport()
    }
  }, [pendingGalgameImport, clearPendingGalgameImport])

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

  const playingCount = useMemo(
    () => games.filter((g) => g.playStatus === 'playing').length,
    [games]
  )

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === groupFilter) ?? null,
    [groups, groupFilter]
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
      className="relative flex min-h-full w-full flex-col gap-[var(--space-section)] pb-8"
    >
      {/* 拖拽导入提示遮罩 */}
      {isDragOver && (
        <ModalOverlay pointerEventsNone>
          <div className="kohaku-modal flex flex-col items-center gap-3 border-2 border-dashed border-[var(--accent-color)] px-12 py-9">
            <Upload className="h-8 w-8 text-[var(--accent-color)]" />
            <div className="text-base font-semibold text-[var(--text-primary)]">
              松开鼠标即可导入游戏
            </div>
            <div className="text-sm text-[var(--text-muted)]">
              支持直接拖入游戏文件夹或启动程序
            </div>
          </div>
        </ModalOverlay>
      )}

      {/* 统一页面头部与无背景筛选栏 */}
      <PageHeader
        title="Galgame 库"
        subtitle={
          <>
            共 {games.length} 部
            {playingCount > 0 ? ` · 攻略中 ${playingCount}` : ''}
            {' · 支持拖入文件夹导入'}
          </>
        }
        actions={
          <>
            {runningGames.length > 0 && (
              <div className="ui-badge-success flex h-9 items-center gap-2 rounded-[var(--r-sm)] px-3 text-xs font-medium">
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                正在游玩：{runningGames.map((r) => r.title).join('、')}
              </div>
            )}

            <div className="relative w-56 sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索标题、原名、社团或标签..."
                className="ui-input h-9 w-full pr-8 pl-9 text-[length:var(--fs-label)]"
              />
              {search && (
                <button
                  type="button"
                  aria-label="清空搜索"
                  onClick={() => setSearch('')}
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-[var(--text-muted)] transition hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setImportInitialPath(null)
                setImportOpen(true)
              }}
              className="accent-btn flex h-9 items-center gap-1.5 px-4 text-[length:var(--fs-label)] shadow-sm cursor-pointer"
            >
              <FolderPlus className="h-4 w-4" />
              导入游戏
            </button>
          </>
        }
        toolbar={(['all', 'playing', 'finished', 'unplayed', 'shelved'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={cn(
              'h-8 rounded-[var(--r-sm)] px-3 text-[length:var(--fs-label)] font-medium transition-colors cursor-pointer',
              statusFilter === st
                ? 'accent-pill'
                : 'text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
            )}
          >
            {st === 'all' ? '全部' : PLAY_STATUS_LABELS[st]}
          </button>
        ))}
        toolbarEnd={
          <>
            {creatingGroup ? (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  autoFocus
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleCreateGroup()
                    if (e.key === 'Escape') {
                      setCreatingGroup(false)
                      setNewGroupName('')
                    }
                  }}
                  placeholder="输入分组名..."
                  className="ui-input h-8 w-36 px-2.5 text-[length:var(--fs-label)]"
                />
                <button
                  type="button"
                  onClick={() => void handleCreateGroup()}
                  className="accent-btn h-8 px-2.5 text-xs cursor-pointer"
                >
                  确定
                </button>
                <button
                  type="button"
                  aria-label="取消新建分组"
                  onClick={() => {
                    setCreatingGroup(false)
                    setNewGroupName('')
                  }}
                  className="ui-btn-secondary flex h-8 w-8 items-center justify-center cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="按分组筛选"
                  value={groupFilter}
                  onChange={(e) => setGroupFilter(e.target.value)}
                  className="ui-input h-8 px-2.5 text-[length:var(--fs-label)]"
                >
                  <option value="all">全部分组 ({games.length})</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.gameCount})
                    </option>
                  ))}
                </select>

                {selectedGroup && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteGroup(selectedGroup.id, selectedGroup.name)}
                    className="ui-btn-secondary flex h-8 w-8 items-center justify-center hover:text-[var(--danger-text)] cursor-pointer"
                    title={`删除分组「${selectedGroup.name}」`}
                    aria-label={`删除分组「${selectedGroup.name}」`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setCreatingGroup(true)}
                  className="ui-btn-secondary flex h-8 items-center gap-1 px-2.5 text-[length:var(--fs-label)] font-medium cursor-pointer"
                  title="新建分组"
                >
                  <Plus className="h-3.5 w-3.5" />
                  分组
                </button>
              </div>
            )}

            <span className="h-4 w-px bg-[var(--glass-border)]" />

            <select
              aria-label="排序方式"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="ui-input h-8 px-2.5 text-[length:var(--fs-label)]"
            >
              <option value="updated">最近更新</option>
              <option value="lastPlayed">最近游玩</option>
              <option value="playtime">游玩时长</option>
              <option value="title">按名称排序</option>
            </select>

            <div className="flex h-8 items-center rounded-[var(--r-sm)] bg-[var(--surface-subtle)] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={cn(
                  'flex h-7 w-7 items-center justify-center rounded-[var(--r-sm)] transition cursor-pointer',
                  viewMode === 'grid'
                    ? 'accent-btn'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                )}
                title="海报网格"
                aria-label="海报网格"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={cn(
                  'flex h-7 w-7 items-center justify-center rounded-[var(--r-sm)] transition cursor-pointer',
                  viewMode === 'list'
                    ? 'accent-btn'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                )}
                title="列表视图"
                aria-label="列表视图"
              >
                <List className="h-3.5 w-3.5" />
              </button>
            </div>
          </>
        }
      />

      {/* 空状态 / 列表展示 */}
      {games.length === 0 ? (
        <GlassCard className="flex flex-col items-center justify-center gap-3.5 py-20 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-[var(--r-md)] bg-[var(--accent-soft)] text-[var(--accent-color)]">
            <Gamepad2 className="h-7 w-7" />
          </div>
          <div className="text-base font-semibold text-[var(--text-primary)]">
            还没有收录任何 Galgame
          </div>
          <p className="max-w-md text-sm leading-relaxed text-[var(--text-muted)]">
            把游戏文件夹直接拖进这个窗口，或点击下方按钮导入，随后就能一键搜索封面与作品简介。
          </p>
          <button
            type="button"
            onClick={() => {
              setImportInitialPath(null)
              setImportOpen(true)
            }}
            className="accent-btn mt-1 flex items-center gap-1.5 rounded-[var(--r-sm)] px-5 py-2.5 text-sm shadow-sm cursor-pointer"
          >
            <FolderPlus className="h-4 w-4" />
            导入第一部作品
          </button>
        </GlassCard>
      ) : filteredGames.length === 0 ? (
        <GlassCard className="py-14 text-center text-sm text-[var(--text-muted)]">
          当前筛选条件下没有匹配的作品，试试清空搜索词或切换分组。
        </GlassCard>
      ) : viewMode === 'grid' ? (
        <div className={POSTER_GRID_CLASS}>
          {filteredGames.map((game) => {
            const displayTitle = game.customName || game.title
            const masked = nsfwSafeMode && game.isNsfw
            const isRunning = runningMap.has(game.id)

            return (
              <PosterCard
                key={game.id}
                title={displayTitle}
                subtitle={game.developer || '未知社团'}
                meta={formatPlaytime(game.totalPlaytimeSec)}
                coverUrl={game.coverUrl}
                masked={masked}
                fallbackIcon={
                  <Gamepad2 className="h-8 w-8 text-[var(--accent-color)] opacity-80" />
                }
                badges={
                  <>
                    <span
                      className={cn(
                        'rounded-[var(--r-sm)] px-2 py-0.5 text-xs font-semibold shadow-sm backdrop-blur-md',
                        PLAY_STATUS_OVERLAY_CLASS[game.playStatus]
                      )}
                    >
                      {PLAY_STATUS_LABELS[game.playStatus]}
                    </span>
                    {isRunning && (
                      <span className="flex items-center gap-1 rounded-[var(--r-sm)] bg-emerald-600/90 px-2 py-0.5 text-xs font-semibold text-white shadow-sm backdrop-blur-md">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                        游玩中
                      </span>
                    )}
                    {masked && (
                      <span className="rounded-[var(--r-sm)] bg-black/75 px-2 py-0.5 text-xs font-semibold text-white shadow-sm backdrop-blur-md">
                        NSFW
                      </span>
                    )}
                  </>
                }
                onClick={() => setSelectedGameId(game.id)}
                onPlay={() => void handleQuickLaunch(game)}
                playLabel={`启动《${displayTitle}》`}
                secondaryAction={
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      setScraperTarget(game)
                    }}
                    className="flex h-8 w-8 items-center justify-center rounded-[var(--r-sm)] bg-black/65 text-white backdrop-blur-sm transition hover:bg-black/85 cursor-pointer"
                    title="搜图与简介"
                    aria-label="搜图与简介"
                  >
                    <AmberIcon className="h-3.5 w-3.5" />
                  </button>
                }
              />
            )
          })}
        </div>
      ) : (
        <GlassCard padding="sm" className="flex flex-col gap-1">
          {filteredGames.map((game) => {
            const displayTitle = game.customName || game.title
            const masked = nsfwSafeMode && game.isNsfw
            const isRunning = runningMap.has(game.id)

            return (
              <div
                key={game.id}
                onClick={() => setSelectedGameId(game.id)}
                className="flex cursor-pointer items-center justify-between gap-4 rounded-[var(--r-md)] p-3 transition-colors hover:bg-[var(--surface-hover)]"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3.5 overflow-hidden">
                  <div className="relative h-[60px] w-10 shrink-0 overflow-hidden rounded-[var(--r-sm)] bg-[var(--surface-subtle)]">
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
                          'shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium',
                          PLAY_STATUS_BADGE_CLASS[game.playStatus]
                        )}
                      >
                        {PLAY_STATUS_LABELS[game.playStatus]}
                      </span>
                      {isRunning && (
                        <span className="ui-badge-success shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium">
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
                    className="ui-btn-secondary shrink-0 whitespace-nowrap rounded-[var(--r-sm)] px-3 py-1.5 text-[length:var(--fs-label)] font-medium cursor-pointer"
                  >
                    搜简介
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      void handleQuickLaunch(game)
                    }}
                    className="accent-btn flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[var(--r-sm)] px-3.5 py-1.5 text-[length:var(--fs-label)] cursor-pointer"
                  >
                    <Play className="h-3 w-3 shrink-0 fill-current" />
                    启动
                  </button>
                </div>
              </div>
            )
          })}
        </GlassCard>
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
