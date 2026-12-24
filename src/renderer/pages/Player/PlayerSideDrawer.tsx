import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Film,
  FolderOpen,
  Keyboard,
  Layers,
  Link2,
  ListVideo,
  Loader2,
  MessageSquare,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  SlidersHorizontal,
  Square,
  Trash2,
  Tv,
  X
} from 'lucide-react'
import type { DanmakuSettings } from '@renderer/stores/usePlayerStore'
import { findEpisodeFile } from '@shared/utils/bt-files'
import {
  doesBtItemMatchEpisode,
  getEpisodeSourceAvailability
} from '@shared/utils/bt-episode-matcher'
import type {
  BtResourceItem,
  BtStreamStatus,
  DanmakuConfig,
  DandanEpisodeMatch,
  MpvStatusEvent,
  PlayerMediaTarget
} from '@shared/types'

export type PlayerDrawerTab = 'episodes' | 'sources' | 'danmaku' | 'playback'

interface PlayerSideDrawerProps {
  open: boolean
  activeTab: PlayerDrawerTab
  onTabChange: (tab: PlayerDrawerTab) => void
  onClose: () => void

  mediaTarget: PlayerMediaTarget | null
  switchingPlaylistIndex: number | null
  onSelectPlaylistItem: (index: number) => void
  onSelectBtFile: (fileIndex: number) => void

  // 换源 & 快速打开
  onSwitchBtSource: (item: BtResourceItem) => Promise<void>
  onCacheBtResources?: (items: BtResourceItem[]) => void
  switchingSourceId: string | null
  onPickLocalVideo: () => Promise<void>
  onOpenCustomUrl: (input: {
    url: string
    title: string
    referer: string
  }) => Promise<void>

  // 弹幕
  danmakuConfig: DanmakuConfig
  danmakuSettings: DanmakuSettings
  onUpdateDanmakuSettings: (patch: Partial<DanmakuSettings>) => void
  onOpenDanmakuSettings: () => void
  danmakuCount: number
  danmakuFromCache: boolean
  danmakuLoading: boolean
  danmakuSearchText: string
  onDanmakuSearchTextChange: (val: string) => void
  danmakuMatches: DandanEpisodeMatch[]
  selectedDanmakuEpId: number | null
  onSearchDanmaku: (query: string) => void
  onSelectDanmakuEpisode: (episodeId: number, forceRefresh?: boolean) => void

  // 播放、缓存、MPV
  btStatus: BtStreamStatus
  mpvStatus: MpvStatusEvent
  markedWatched: boolean
  onSwitchToMpv: () => Promise<void>
  onStopMpv: () => Promise<void>
  onStopBtStream: (removeCache: boolean) => Promise<void>
  onCopyText: (text: string, label: string) => void
  onOpenFolder: (path: string) => void
}

function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '0 KB/s'
  if (bytesPerSec >= 1024 * 1024) {
    return `${(bytesPerSec / (1024 * 1024)).toFixed(2)} MB/s`
  }
  return `${Math.max(1, Math.round(bytesPerSec / 1024))} KB/s`
}

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB'
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00'
  const total = Math.floor(sec)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

const TABS: Array<{ id: PlayerDrawerTab; label: string; icon: typeof ListVideo }> = [
  { id: 'episodes', label: '选集', icon: ListVideo },
  { id: 'sources', label: '换源', icon: Layers },
  { id: 'danmaku', label: '弹幕', icon: MessageSquare },
  { id: 'playback', label: '播放', icon: SlidersHorizontal }
]

const SHORTCUTS: Array<[string, string]> = [
  ['空格', '播放 / 暂停'],
  ['← / →', '快退 / 快进 5 秒'],
  ['长按 →', '临时 2 倍速'],
  ['↑ / ↓', '音量增减 5%'],
  ['M', '静音切换'],
  ['D', '开关弹幕'],
  ['N / P', '下一集 / 上一集'],
  ['S', '跳过片头 (+85s)'],
  ['F', '全屏切换'],
  ['Esc', '退出全屏 / 返回']
]

export function PlayerSideDrawer({
  open,
  activeTab,
  onTabChange,
  onClose,
  mediaTarget,
  switchingPlaylistIndex,
  onSelectPlaylistItem,
  onSelectBtFile,
  onSwitchBtSource,
  onCacheBtResources,
  switchingSourceId,
  onPickLocalVideo,
  onOpenCustomUrl,
  danmakuConfig,
  danmakuSettings,
  onUpdateDanmakuSettings,
  onOpenDanmakuSettings,
  danmakuCount,
  danmakuFromCache,
  danmakuLoading,
  danmakuSearchText,
  onDanmakuSearchTextChange,
  danmakuMatches,
  selectedDanmakuEpId,
  onSearchDanmaku,
  onSelectDanmakuEpisode,
  btStatus,
  mpvStatus,
  markedWatched,
  onSwitchToMpv,
  onStopMpv,
  onStopBtStream,
  onCopyText,
  onOpenFolder
}: PlayerSideDrawerProps) {
  // 换源搜索状态
  const [sourceQuery, setSourceQuery] = useState('')
  const [sourceItems, setSourceItems] = useState<BtResourceItem[]>([])
  const [sourceLoading, setSourceLoading] = useState(false)
  const [sourceSearched, setSourceSearched] = useState(false)
  const [onlyCurrentEp, setOnlyCurrentEp] = useState(true)
  const [selectedSubgroup, setSelectedSubgroup] = useState<string>('ALL')
  const [mp4Only, setMp4Only] = useState(false)

  // 自定义链接面板折叠
  const [showCustomOpen, setShowCustomOpen] = useState(false)
  const [customUrl, setCustomUrl] = useState('')
  const [customTitle, setCustomTitle] = useState('')
  const [customReferer, setCustomReferer] = useState('')
  const [openingCustom, setOpeningCustom] = useState(false)

  // 当切换番剧或集数时同步默认换源关键词与已缓存片源（不因手动搜索回写缓存而清空输入框）
  const defaultSourceKeyword =
    mediaTarget?.btSourceContext?.keyword || mediaTarget?.title || ''
  const cachedBtItems = mediaTarget?.btSourceContext?.cachedItems
  const cachedBtItemsRef = useRef(cachedBtItems)
  cachedBtItemsRef.current = cachedBtItems
  const preferredSubgroup =
    mediaTarget?.btSourceContext?.preferredSubgroup ?? mediaTarget?.channelName ?? null

  useEffect(() => {
    setSourceQuery(defaultSourceKeyword)
    setSelectedSubgroup('ALL')
    const cached = cachedBtItemsRef.current
    if (cached && cached.length > 0) {
      setSourceItems(cached)
      setSourceSearched(true)
    } else {
      setSourceItems([])
      setSourceSearched(false)
    }
  }, [defaultSourceKeyword, mediaTarget?.episodeSort])

  const runSourceSearch = async (keywordInput?: string) => {
    const q = (keywordInput ?? sourceQuery).trim()
    if (!q) return
    setSourceLoading(true)
    setSourceSearched(true)
    try {
      const res = await window.api.anime.searchBtResources({
        keyword: q,
        altKeyword: mediaTarget?.btSourceContext?.altKeyword,
        episodeSort:
          onlyCurrentEp && typeof mediaTarget?.episodeSort === 'number'
            ? mediaTarget.episodeSort
            : null
      })
      setSourceItems(res.items)
      setSelectedSubgroup('ALL')
      if (res.items.length > 0) {
        onCacheBtResources?.(res.items)
      }
    } catch {
      setSourceItems([])
    } finally {
      setSourceLoading(false)
    }
  }

  // 首次打开“换源”标签且无缓存时自动搜一次
  useEffect(() => {
    if (
      open &&
      activeTab === 'sources' &&
      !sourceSearched &&
      !sourceLoading &&
      defaultSourceKeyword
    ) {
      void runSourceSearch(defaultSourceKeyword)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeTab, sourceSearched, defaultSourceKeyword])

  const currentEpSort =
    typeof mediaTarget?.episodeSort === 'number' ? mediaTarget.episodeSort : null

  const epScopedItems = useMemo(() => {
    if (onlyCurrentEp && currentEpSort !== null) {
      return sourceItems.filter((item) => doesBtItemMatchEpisode(item, currentEpSort))
    }
    return sourceItems
  }, [sourceItems, onlyCurrentEp, currentEpSort])

  const subgroups = useMemo(() => {
    const counts = new Map<string, number>()
    for (const item of epScopedItems) {
      if (item.subgroup) {
        counts.set(item.subgroup, (counts.get(item.subgroup) || 0) + 1)
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name]) => name)
  }, [epScopedItems])

  const filteredSourceItems = useMemo(() => {
    return epScopedItems.filter((item) => {
      if (selectedSubgroup !== 'ALL' && item.subgroup !== selectedSubgroup) {
        return false
      }
      if (mp4Only && item.formatHint !== 'mp4') {
        return false
      }
      return true
    })
  }, [epScopedItems, selectedSubgroup, mp4Only])

  const btVideoFiles = useMemo(
    () => btStatus.files.filter((f) => f.isVideo),
    [btStatus.files]
  )

  const playlist = mediaTarget?.playlist || []
  const activePlaylistIndex = mediaTarget?.activePlaylistIndex ?? -1
  const blockRuleCount = useMemo(
    () =>
      danmakuConfig.blockRulesText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean).length,
    [danmakuConfig.blockRulesText]
  )
  const danmakuSummary = useMemo(() => {
    const parts = [
      danmakuConfig.customApiBaseUrl.trim() ? '自定义弹幕库' : '弹弹play',
      danmakuConfig.includeRelatedSources ? '多站聚合' : '仅主库',
      blockRuleCount > 0 ? `${blockRuleCount} 条屏蔽词` : '未设屏蔽词'
    ]
    return parts.join(' · ')
  }, [danmakuConfig.customApiBaseUrl, danmakuConfig.includeRelatedSources, blockRuleCount])

  if (!open) return null

  return (
    <aside className="flex h-full w-[340px] shrink-0 flex-col border-l border-white/10 bg-[#12141b]/95 text-zinc-100 backdrop-blur-xl sm:w-[368px]">
      {/* 顶部标签切换 */}
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-2.5">
        <div className="grid flex-1 grid-cols-4 gap-1 rounded-xl bg-white/[0.05] p-1">
          {TABS.map((tab) => {
            const Icon = tab.icon
            const active = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-medium transition cursor-pointer ${
                  active
                    ? 'bg-[var(--accent-color)] text-[var(--accent-fg)] shadow-sm'
                    : 'text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            )
          })}
        </div>

        <button
          type="button"
          onClick={onClose}
          title="收起侧栏"
          className="ml-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* 抽屉内容区 */}
      <div className="flex-1 overflow-y-auto px-4 py-4">
        {/* ================= 1. 选集 ================= */}
        {activeTab === 'episodes' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="shrink-0 whitespace-nowrap text-xs font-semibold text-zinc-200">
                当前播放列表
                {playlist.length > 0 && (
                  <span className="ml-1.5 text-zinc-400">({playlist.length} 集)</span>
                )}
              </div>
              {mediaTarget?.channelName && (
                <span
                  title={mediaTarget.channelName}
                  className="min-w-0 max-w-[140px] truncate whitespace-nowrap rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] text-zinc-300"
                >
                  {mediaTarget.channelName}
                </span>
              )}
            </div>

            {playlist.length > 0 ? (
              <div className="space-y-2">
                {playlist.some((p) => p.btAutoResolve) && (
                  <p className="text-[11px] leading-relaxed text-zinc-400">
                    {preferredSubgroup
                      ? `切集将优先匹配「${preferredSubgroup}」，缺失时自动补搜其他可用片源`
                      : '点击任意剧集即可自动匹配并播放对应片源'}
                  </p>
                )}
                <div className="space-y-1.5">
                  {playlist.map((item, idx) => {
                    const isCurrent = idx === activePlaylistIndex
                    const isSwitching = switchingPlaylistIndex === idx
                    const inPackMatch =
                      btStatus.active &&
                      btStatus.sessionId === mediaTarget?.btSessionId &&
                      btVideoFiles.length > 1 &&
                      typeof item.episodeSort === 'number' &&
                      Boolean(findEpisodeFile(btVideoFiles, item.episodeSort))
                    const availability = item.btAutoResolve
                      ? inPackMatch
                        ? 'preferred'
                        : getEpisodeSourceAvailability(
                            cachedBtItems,
                            item.episodeSort,
                            preferredSubgroup
                          )
                      : null
                    const progressPct =
                      typeof item.savedPositionSec === 'number' &&
                      typeof item.savedDurationSec === 'number' &&
                      item.savedDurationSec > 0 &&
                      item.savedPositionSec > 2
                        ? Math.min(
                            100,
                            Math.round((item.savedPositionSec / item.savedDurationSec) * 100)
                          )
                        : 0

                    return (
                      <button
                        key={`${item.id}-${idx}`}
                        type="button"
                        disabled={switchingPlaylistIndex !== null}
                        onClick={() => onSelectPlaylistItem(idx)}
                        className={`group relative flex w-full flex-col overflow-hidden rounded-xl border text-left transition cursor-pointer disabled:opacity-60 ${
                          isCurrent
                            ? 'border-[var(--accent-color)] bg-[var(--accent-color)]/15 text-white'
                            : 'border-white/[0.07] bg-white/[0.03] text-zinc-300 hover:border-white/20 hover:bg-white/[0.07]'
                        }`}
                      >
                        <div className="flex w-full items-center gap-2.5 px-3 py-2.5">
                          <div
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-semibold ${
                              isCurrent
                                ? 'bg-[var(--accent-color)] text-[var(--accent-fg)]'
                                : item.watched
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-white/[0.08] text-zinc-400 group-hover:text-zinc-200'
                            }`}
                          >
                            {isSwitching ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : item.episodeSort != null ? (
                              item.episodeSort
                            ) : (
                              idx + 1
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-medium">
                                {item.episodeTitle || item.title}
                              </span>
                              {item.watched && !isCurrent && (
                                <CheckCircle2
                                  className="h-3 w-3 shrink-0 text-emerald-400/90"
                                  aria-label="已看"
                                />
                              )}
                            </div>
                            {item.channelName &&
                              item.channelName !== mediaTarget?.channelName &&
                              !item.btAutoResolve && (
                                <div className="mt-0.5 truncate text-[10px] text-zinc-400">
                                  {item.channelName}
                                </div>
                              )}
                          </div>
                          {isCurrent ? (
                            <span className="shrink-0 rounded-full bg-[var(--accent-color)]/25 px-2 py-0.5 text-[10px] font-medium text-[var(--accent-color)]">
                              播放中
                            </span>
                          ) : availability === 'preferred' ? (
                            <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-300">
                              {inPackMatch ? '合集内' : '同组'}
                            </span>
                          ) : availability === 'available' ? (
                            <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-zinc-300">
                              可播
                            </span>
                          ) : availability === 'none' ? (
                            <span className="shrink-0 text-[10px] text-zinc-500 group-hover:text-zinc-300">
                              自动搜源
                            </span>
                          ) : null}
                        </div>
                        {progressPct > 0 && !isCurrent && (
                          <div className="h-0.5 w-full bg-white/[0.06]">
                            <div
                              className="h-full bg-[var(--accent-color)]/75"
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
            ) : btStatus.active && btVideoFiles.length > 1 ? (
              <div className="space-y-1.5">
                <p className="text-[11px] text-zinc-400">
                  当前合集包包含 {btVideoFiles.length} 个视频，点击可切换：
                </p>
                {btVideoFiles.map((f) => {
                  const isCurrent = f.index === btStatus.fileIndex
                  return (
                    <button
                      key={f.index}
                      type="button"
                      onClick={() => onSelectBtFile(f.index)}
                      className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition cursor-pointer ${
                        isCurrent
                          ? 'border-[var(--accent-color)] bg-[var(--accent-color)]/15 text-white'
                          : 'border-white/[0.07] bg-white/[0.03] text-zinc-300 hover:border-white/20 hover:bg-white/[0.07]'
                      }`}
                    >
                      <Film className="h-4 w-4 shrink-0 text-zinc-400" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium">{f.name}</div>
                        <div className="mt-0.5 text-[10px] text-zinc-400">
                          {formatSize(f.length)}
                        </div>
                      </div>
                      {isCurrent && (
                        <span className="shrink-0 text-[10px] text-[var(--accent-color)]">
                          当前
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            ) : (
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-center">
                <ListVideo className="mx-auto mb-2 h-6 w-6 text-zinc-500" />
                <p className="text-xs text-zinc-300">当前为单个视频，暂无分集列表</p>
                <p className="mt-1 text-[11px] text-zinc-500">
                  从番剧详情或本地文件夹打开时，会自动收录同部番剧的全部剧集。
                </p>
                <div className="mt-4 flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => void onPickLocalVideo()}
                    className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs text-zinc-200 transition hover:bg-white/10 cursor-pointer"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    打开本地视频
                  </button>
                  <button
                    type="button"
                    onClick={() => onTabChange('sources')}
                    className="flex items-center gap-1.5 rounded-lg bg-[var(--accent-color)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] transition hover:brightness-110 cursor-pointer"
                  >
                    <Layers className="h-3.5 w-3.5" />
                    去搜片源
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= 2. 换源 ================= */}
        {activeTab === 'sources' && (
          <div className="space-y-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-zinc-200">
                  切换字幕组片源
                </span>
                <span className="min-w-0 truncate text-[11px] text-zinc-400">
                  切换后自动续播当前进度
                </span>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={sourceQuery}
                  onChange={(e) => setSourceQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void runSourceSearch()
                  }}
                  placeholder="输入番剧名搜索片源..."
                  className="min-w-0 flex-1 rounded-lg border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs text-white placeholder-zinc-500 outline-none focus:border-[var(--accent-color)]"
                />
                <button
                  type="button"
                  disabled={sourceLoading}
                  onClick={() => void runSourceSearch()}
                  className="flex shrink-0 items-center justify-center rounded-lg bg-[var(--accent-color)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] transition hover:brightness-110 disabled:opacity-50 cursor-pointer"
                >
                  {sourceLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Search className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              {/* 快捷筛选 */}
              <div className="flex flex-wrap items-center gap-1.5">
                {currentEpSort !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      setOnlyCurrentEp((prev) => !prev)
                      setSelectedSubgroup('ALL')
                    }}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] transition cursor-pointer ${
                      onlyCurrentEp
                        ? 'border-[var(--accent-color)] bg-[var(--accent-color)]/20 text-white'
                        : 'border-white/10 bg-white/[0.04] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    仅看第 {currentEpSort} 集
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMp4Only((v) => !v)}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] transition cursor-pointer ${
                    mp4Only
                      ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                      : 'border-white/10 bg-white/[0.04] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  仅看高兼容 MP4
                </button>
              </div>

              {subgroups.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedSubgroup('ALL')}
                    className={`rounded-md px-2 py-0.5 text-[11px] transition cursor-pointer ${
                      selectedSubgroup === 'ALL'
                        ? 'bg-white/20 text-white'
                        : 'bg-white/[0.05] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    全部字幕组
                  </button>
                  {subgroups.map((sg) => (
                    <button
                      key={sg}
                      type="button"
                      onClick={() => setSelectedSubgroup(sg)}
                      className={`max-w-[130px] truncate rounded-md px-2 py-0.5 text-[11px] transition cursor-pointer ${
                        selectedSubgroup === sg
                          ? 'bg-[var(--accent-color)] text-[var(--accent-fg)]'
                          : 'bg-white/[0.05] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {sg}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 搜索结果列表 */}
            {sourceLoading ? (
              <div className="flex flex-col items-center justify-center gap-2 py-10 text-xs text-zinc-400">
                <Loader2 className="h-5 w-5 animate-spin text-[var(--accent-color)]" />
                正在搜寻可用字幕组片源...
              </div>
            ) : filteredSourceItems.length === 0 ? (
              <div className="space-y-2.5 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-7 text-center text-xs text-zinc-400">
                <p>
                  {sourceSearched
                    ? onlyCurrentEp && currentEpSort !== null && sourceItems.length > 0
                      ? `当前结果中暂未匹配到第 ${currentEpSort} 集片源`
                      : '暂无匹配的片源，可尝试关闭筛选条件或换个番名再搜'
                    : '输入番剧名即可快速切换其他字幕组'}
                </p>
                {onlyCurrentEp && currentEpSort !== null && sourceItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setOnlyCurrentEp(false)
                      setSelectedSubgroup('ALL')
                    }}
                    className="rounded-lg border border-white/15 bg-white/[0.06] px-3 py-1.5 text-[11px] text-zinc-200 transition hover:bg-white/10 cursor-pointer"
                  >
                    查看全部剧集片源 ({sourceItems.length})
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {filteredSourceItems.slice(0, 30).map((item) => {
                  const busy = switchingSourceId === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={switchingSourceId !== null}
                      onClick={() => void onSwitchBtSource(item)}
                      className="w-full rounded-xl border border-white/[0.08] bg-white/[0.03] p-3 text-left transition hover:border-[var(--accent-color)]/70 hover:bg-white/[0.07] disabled:opacity-50 cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div
                          title={item.title}
                          className="line-clamp-2 min-w-0 flex-1 text-xs font-medium leading-relaxed text-zinc-100"
                        >
                          {item.title}
                        </div>
                        {busy && (
                          <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-[var(--accent-color)]" />
                        )}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
                        {item.subgroup && (
                          <span className="rounded bg-white/10 px-1.5 py-0.5 text-zinc-200">
                            {item.subgroup}
                          </span>
                        )}
                        {item.resolution && (
                          <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-sky-200">
                            {item.resolution}
                          </span>
                        )}
                        {item.formatHint === 'mp4' && (
                          <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-emerald-200">
                            MP4 推荐
                          </span>
                        )}
                        {item.sizeText && (
                          <span className="text-zinc-400">{item.sizeText}</span>
                        )}
                        {typeof item.seeders === 'number' && item.seeders > 0 && (
                          <span className="ml-auto text-emerald-300/90">
                            热度 {item.seeders}
                          </span>
                        )}
                      </div>
                    </button>
                  )
                })}
              </div>
            )}

            {/* 底部：本地视频 / 手动粘贴链接 */}
            <div className="border-t border-white/10 pt-3">
              <button
                type="button"
                onClick={() => setShowCustomOpen((v) => !v)}
                className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-xs text-zinc-300 transition hover:bg-white/[0.06] cursor-pointer"
              >
                <span className="flex items-center gap-1.5 font-medium">
                  <Link2 className="h-3.5 w-3.5 text-zinc-400" />
                  打开本地视频或在线链接
                </span>
                {showCustomOpen ? (
                  <ChevronUp className="h-3.5 w-3.5 text-zinc-400" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
                )}
              </button>

              {showCustomOpen && (
                <div className="mt-2.5 space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <input
                    type="text"
                    value={customUrl}
                    onChange={(e) => setCustomUrl(e.target.value)}
                    placeholder="粘贴视频地址或磁力链接..."
                    className="w-full rounded-lg border border-white/15 bg-black/30 px-2.5 py-1.5 text-xs text-white placeholder-zinc-500 outline-none focus:border-[var(--accent-color)]"
                  />
                  <input
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="标题（可选，用于自动匹配弹幕）"
                    className="w-full rounded-lg border border-white/15 bg-black/30 px-2.5 py-1.5 text-xs text-white placeholder-zinc-500 outline-none focus:border-[var(--accent-color)]"
                  />
                  <input
                    type="text"
                    value={customReferer}
                    onChange={(e) => setCustomReferer(e.target.value)}
                    placeholder="来源页面地址（可选，遇播放受限时填写）"
                    className="w-full rounded-lg border border-white/15 bg-black/30 px-2.5 py-1.5 text-xs text-white placeholder-zinc-500 outline-none focus:border-[var(--accent-color)]"
                  />
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      disabled={openingCustom}
                      onClick={async () => {
                        setOpeningCustom(true)
                        try {
                          await onOpenCustomUrl({
                            url: customUrl,
                            title: customTitle,
                            referer: customReferer
                          })
                        } finally {
                          setOpeningCustom(false)
                        }
                      }}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-color)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] hover:brightness-110 disabled:opacity-50 cursor-pointer"
                    >
                      {openingCustom ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Play className="h-3.5 w-3.5" />
                      )}
                      立即播放
                    </button>
                    <button
                      type="button"
                      onClick={() => void onPickLocalVideo()}
                      className="flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/10 cursor-pointer"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      本地文件
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= 3. 弹幕 ================= */}
        {activeTab === 'danmaku' && (
          <div className="space-y-5">
            {/* 开关 + 状态 */}
            <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5">
              <div>
                <div className="text-xs font-medium text-white">弹幕显示</div>
                <div className="mt-0.5 text-[11px] text-zinc-400">
                  {danmakuCount > 0
                    ? `已加载 ${danmakuCount} 条${danmakuFromCache ? ' · 已缓存' : ''}`
                    : danmakuConfig.autoMatch
                      ? '暂未匹配弹幕'
                      : '已关闭自动匹配，可在下方手动选择'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {selectedDanmakuEpId && (
                  <button
                    type="button"
                    onClick={() => onSelectDanmakuEpisode(selectedDanmakuEpId, true)}
                    title="刷新弹幕"
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 text-zinc-300 transition hover:bg-white/10 cursor-pointer"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${danmakuLoading ? 'animate-spin' : ''}`}
                    />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onUpdateDanmakuSettings({ enabled: !danmakuSettings.enabled })
                  }
                  className={`relative h-6 w-11 rounded-full transition cursor-pointer ${
                    danmakuSettings.enabled ? 'bg-[var(--accent-color)]' : 'bg-white/15'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                      danmakuSettings.enabled ? 'left-[22px]' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* 弹幕时间轴微调 */}
            <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-zinc-200">时间轴微调</span>
                <span className="font-mono text-[11px] text-[var(--accent-color)]">
                  {danmakuSettings.timeOffsetSec > 0
                    ? `+${danmakuSettings.timeOffsetSec.toFixed(1)} 秒`
                    : `${danmakuSettings.timeOffsetSec.toFixed(1)} 秒`}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {[-5, -1, 0, 1, 5].map((delta) => (
                  <button
                    key={delta}
                    type="button"
                    onClick={() => {
                      if (delta === 0) {
                        onUpdateDanmakuSettings({ timeOffsetSec: 0 })
                      } else {
                        const next = Math.max(
                          -30,
                          Math.min(30, Number((danmakuSettings.timeOffsetSec + delta).toFixed(1)))
                        )
                        onUpdateDanmakuSettings({ timeOffsetSec: next })
                      }
                    }}
                    className="flex items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] py-1 text-[11px] text-zinc-200 transition hover:bg-white/10 cursor-pointer"
                  >
                    {delta === 0 ? (
                      <RotateCcw className="h-3 w-3" />
                    ) : delta > 0 ? (
                      `+${delta}s`
                    ) : (
                      `${delta}s`
                    )}
                  </button>
                ))}
              </div>
              <input
                type="range"
                min={-30}
                max={30}
                step={0.5}
                value={danmakuSettings.timeOffsetSec}
                onChange={(e) =>
                  onUpdateDanmakuSettings({ timeOffsetSec: Number(e.target.value) })
                }
                className="w-full accent-[var(--accent-color)]"
              />
              <p className="text-[10px] text-zinc-500">
                弹幕偏早往右调（+），弹幕偏晚往左调（-）
              </p>
            </div>

            {/* 弹幕类型过滤 */}
            <div className="space-y-2">
              <div className="text-xs font-medium text-zinc-300">显示类型</div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['showScroll', '滚动弹幕'],
                    ['showTop', '顶部弹幕'],
                    ['showBottom', '底部弹幕']
                  ] as const
                ).map(([key, label]) => {
                  const on = danmakuSettings[key]
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onUpdateDanmakuSettings({ [key]: !on })}
                      className={`rounded-lg border py-1.5 text-xs transition cursor-pointer ${
                        on
                          ? 'border-[var(--accent-color)] bg-[var(--accent-color)]/20 text-white'
                          : 'border-white/10 bg-white/[0.03] text-zinc-500 hover:text-zinc-300'
                      }`}
                    >
                      {label}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* 外观滑块 */}
            <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs">
              <div>
                <div className="mb-1 flex justify-between text-zinc-300">
                  <span>不透明度</span>
                  <span className="text-zinc-400">
                    {Math.round(danmakuSettings.opacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={1}
                  step={0.05}
                  value={danmakuSettings.opacity}
                  onChange={(e) =>
                    onUpdateDanmakuSettings({ opacity: Number(e.target.value) })
                  }
                  className="w-full accent-[var(--accent-color)]"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-zinc-300">
                  <span>字号大小</span>
                  <span className="text-zinc-400">{danmakuSettings.fontSize}px</span>
                </div>
                <input
                  type="range"
                  min={16}
                  max={34}
                  step={1}
                  value={danmakuSettings.fontSize}
                  onChange={(e) =>
                    onUpdateDanmakuSettings({ fontSize: Number(e.target.value) })
                  }
                  className="w-full accent-[var(--accent-color)]"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-zinc-300">
                  <span>滚动速度</span>
                  <span className="text-zinc-400">{danmakuSettings.speed.toFixed(1)}x</span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={2.0}
                  step={0.1}
                  value={danmakuSettings.speed}
                  onChange={(e) =>
                    onUpdateDanmakuSettings({ speed: Number(e.target.value) })
                  }
                  className="w-full accent-[var(--accent-color)]"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-zinc-300">
                  <span>显示区域</span>
                  <span className="text-zinc-400">
                    {Math.round(danmakuSettings.areaRatio * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={1}
                  step={0.05}
                  value={danmakuSettings.areaRatio}
                  onChange={(e) =>
                    onUpdateDanmakuSettings({ areaRatio: Number(e.target.value) })
                  }
                  className="w-full accent-[var(--accent-color)]"
                />
              </div>
            </div>

            {/* 切换本集弹幕 */}
            <div className="space-y-2.5">
              <div>
                <div className="text-xs font-medium text-zinc-300">切换本集弹幕</div>
                <p className="mt-0.5 text-[11px] text-zinc-500">
                  自动匹配不准时，可为当前这一集手动重新选择
                </p>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={danmakuSearchText}
                  onChange={(e) => onDanmakuSearchTextChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onSearchDanmaku(danmakuSearchText)
                  }}
                  placeholder="输入番剧名搜索本集弹幕..."
                  className="min-w-0 flex-1 rounded-lg border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs text-white placeholder-zinc-500 outline-none focus:border-[var(--accent-color)]"
                />
                <button
                  type="button"
                  disabled={danmakuLoading}
                  onClick={() => onSearchDanmaku(danmakuSearchText)}
                  className="shrink-0 whitespace-nowrap rounded-lg bg-[var(--accent-color)] px-3 py-1.5 text-xs font-medium text-[var(--accent-fg)] disabled:opacity-50 cursor-pointer"
                >
                  {danmakuLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    '搜索'
                  )}
                </button>
              </div>

              {danmakuMatches.length > 0 && (
                <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                  {danmakuMatches.map((m) => (
                    <button
                      key={m.episodeId}
                      type="button"
                      onClick={() => onSelectDanmakuEpisode(m.episodeId)}
                      className={`w-full rounded-lg border px-3 py-2 text-left text-xs transition cursor-pointer ${
                        selectedDanmakuEpId === m.episodeId
                          ? 'border-[var(--accent-color)] bg-[var(--accent-color)]/20 text-white'
                          : 'border-white/10 bg-white/[0.03] text-zinc-300 hover:bg-white/[0.07]'
                      }`}
                    >
                      <div className="truncate font-medium">{m.animeTitle}</div>
                      <div className="mt-0.5 truncate text-[11px] text-zinc-400">
                        {m.episodeTitle}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 弹幕库与屏蔽设置跳转 */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-3">
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-zinc-200">弹幕库与屏蔽词</div>
                <div
                  title={danmakuSummary}
                  className="mt-0.5 truncate text-[11px] text-zinc-400"
                >
                  {danmakuSummary}
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenDanmakuSettings}
                className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-white/15 bg-white/[0.07] px-2.5 py-1.5 text-xs text-zinc-200 transition hover:bg-white/15 cursor-pointer"
              >
                <Settings className="h-3.5 w-3.5 shrink-0" />
                <span>前往设置</span>
              </button>
            </div>
          </div>
        )}

        {/* ================= 4. 播放 ================= */}
        {activeTab === 'playback' && (
          <div className="space-y-4">
            {/* 本地观看进度记录 */}
            <div className="space-y-2.5 rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">本地观看进度</span>
                {markedWatched && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" /> 本集已看完
                  </span>
                )}
              </div>
              {mediaTarget?.bangumiSubjectId && mediaTarget?.episodeId ? (
                <p className="text-[11px] leading-relaxed text-zinc-400">
                  已开启本地断点续播与集数统计，播放进度会自动保存在本机，下次进入番剧详情可直接从当前集数与进度继续观看。
                </p>
              ) : (
                <p className="text-[11px] text-zinc-500">
                  当前为独立视频文件；从番剧详情页打开剧集时，将自动在本地记录集数与观看进度。
                </p>
              )}
            </div>

            {/* 在线片源缓存与传输状态 */}
            {btStatus.active && (
              <div className="space-y-3 rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-emerald-200">在线片源缓冲</span>
                  <span className="text-[11px] text-emerald-300">
                    {btStatus.state === 'fetching_metadata'
                      ? '正在读取资源'
                      : btStatus.state === 'ready'
                        ? '已完整缓存'
                        : btStatus.state === 'streaming'
                          ? '流畅播放中'
                          : '正在缓冲'}
                  </span>
                </div>

                {btStatus.fileName && (
                  <div className="truncate text-[11px] text-zinc-200">
                    {btStatus.fileName}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 text-[11px] text-zinc-300">
                  <div className="rounded-lg bg-black/25 px-2.5 py-1.5">
                    <div className="text-[10px] text-zinc-400">下载速度</div>
                    <div className="mt-0.5 font-medium text-emerald-300">
                      {formatSpeed(btStatus.downloadSpeedBytesPerSec)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-black/25 px-2.5 py-1.5">
                    <div className="text-[10px] text-zinc-400">连接人数</div>
                    <div className="mt-0.5 font-medium text-white">
                      {btStatus.peers} 人
                    </div>
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-[11px] text-zinc-300">
                    <span>已缓冲</span>
                    <span>
                      {formatSize(btStatus.downloadedBytes)} /{' '}
                      {formatSize(btStatus.fileSize)} ({Math.round(btStatus.progress * 100)}
                      %)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full bg-emerald-400 transition-all duration-500"
                      style={{
                        width: `${Math.min(100, Math.round(btStatus.progress * 100))}%`
                      }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {btStatus.magnetUrl && (
                    <button
                      type="button"
                      onClick={() => onCopyText(btStatus.magnetUrl!, '已复制磁力链接')}
                      className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1.5 text-[11px] text-zinc-200 hover:bg-white/10 cursor-pointer"
                    >
                      <Copy className="h-3 w-3" /> 复制磁力
                    </button>
                  )}
                  {btStatus.cacheDir && (
                    <button
                      type="button"
                      onClick={() => onOpenFolder(btStatus.cacheDir!)}
                      className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1.5 text-[11px] text-zinc-200 hover:bg-white/10 cursor-pointer"
                    >
                      <FolderOpen className="h-3 w-3" /> 缓存目录
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void onStopBtStream(true)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/15 px-3 py-1.5 text-xs text-rose-200 transition hover:bg-rose-500/25 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" /> 停止并清理视频缓存
                </button>
              </div>
            )}

            {/* 外部播放器 (MPV) */}
            <div className="space-y-2.5 rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
              <div className="text-xs font-semibold text-white">外部播放器</div>
              <p className="text-[11px] leading-relaxed text-zinc-400">
                遇到特殊高画质视频无法播放时，可一键移交本地 MPV 播放器继续观看，仍支持自动记录进度。
              </p>

              {mpvStatus.running ? (
                <div className="space-y-2 rounded-lg border border-[var(--accent-color)]/40 bg-[var(--accent-color)]/15 p-2.5 text-xs">
                  <div className="flex items-center gap-1.5 font-medium text-white">
                    <Tv className="h-3.5 w-3.5 text-[var(--accent-color)]" />
                    <span className="truncate">{mpvStatus.title || '外部播放器运行中'}</span>
                  </div>
                  <div className="text-[11px] text-zinc-300">
                    实时进度：{formatTime(mpvStatus.positionSec)} /{' '}
                    {formatTime(mpvStatus.durationSec)}
                  </div>
                  <button
                    type="button"
                    onClick={() => void onStopMpv()}
                    className="flex w-full items-center justify-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/20 py-1.5 text-xs text-rose-200 hover:bg-rose-500/30 cursor-pointer"
                  >
                    <Square className="h-3 w-3" /> 结束外部播放
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={!mediaTarget}
                  onClick={() => void onSwitchToMpv()}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.07] px-3 py-2 text-xs font-medium text-white transition hover:bg-white/15 disabled:opacity-40 cursor-pointer"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> 用外部播放器打开
                </button>
              )}
            </div>

            {/* 快捷键说明 */}
            <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                <Keyboard className="h-3.5 w-3.5 text-zinc-400" />
                常用快捷键
              </div>
              <div className="grid grid-cols-1 gap-1.5 text-[11px]">
                {SHORTCUTS.map(([key, desc]) => (
                  <div
                    key={key}
                    className="flex items-center justify-between rounded-md bg-white/[0.03] px-2.5 py-1"
                  >
                    <span className="text-zinc-400">{desc}</span>
                    <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-zinc-200">
                      {key}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  )
}
