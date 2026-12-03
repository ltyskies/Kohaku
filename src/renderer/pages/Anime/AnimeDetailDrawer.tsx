import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Check,
  ExternalLink,
  Loader2,
  Magnet,
  Play,
  Radio,
  Search,
  Star,
  X
} from 'lucide-react'
import { useAppStore } from '@renderer/stores/useAppStore'
import { usePlayerStore } from '@renderer/stores/usePlayerStore'
import type {
  AnimeSourceDetailResult,
  AnimeSourceEpisode,
  AnimeSourceSearchItem,
  BgmCollectionType,
  BgmEpisode
} from '@shared/types'
import { BtSourcePanel } from './BtSourcePanel'

interface AnimeDetailDrawerProps {
  subjectId: number
  onClose: () => void
}

const COLLECTION_OPTIONS: Array<{ type: BgmCollectionType; label: string }> = [
  { type: 3, label: '在看' },
  { type: 1, label: '想看' },
  { type: 2, label: '看过' },
  { type: 4, label: '搁置' },
  { type: 5, label: '抛弃' }
]

export function AnimeDetailDrawer({ subjectId, onClose }: AnimeDetailDrawerProps) {
  const queryClient = useQueryClient()
  const pushToast = useAppStore((s) => s.pushToast)
  const nsfwSafeMode = useAppStore((s) => s.general.nsfwSafeMode)
  const openInPlayer = usePlayerStore((s) => s.openInPlayer)

  const [selectedEp, setSelectedEp] = useState<BgmEpisode | null>(null)
  const [sourceTab, setSourceTab] = useState<'bt' | 'rules'>('bt')
  const [sourceQuery, setSourceQuery] = useState('')
  const [searchingSources, setSearchingSources] = useState(false)
  const [sourceResults, setSourceResults] = useState<AnimeSourceSearchItem[]>([])
  const [sourceErrors, setSourceErrors] = useState<string[]>([])

  const [activeSourceItem, setActiveSourceItem] =
    useState<AnimeSourceSearchItem | null>(null)
  const [sourceDetail, setSourceDetail] =
    useState<AnimeSourceDetailResult | null>(null)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [activeChannelIdx, setActiveChannelIdx] = useState(0)
  const [resolvingUrl, setResolvingUrl] = useState<string | null>(null)

  const { data: detail, isLoading } = useQuery({
    queryKey: ['anime', 'bgm-detail', subjectId],
    queryFn: () => window.api.anime.getBgmSubjectDetail(subjectId)
  })

  const { data: watchHistory = [] } = useQuery({
    queryKey: ['anime', 'history', subjectId],
    queryFn: () => window.api.player.listWatchHistory(subjectId)
  })

  const historyByEp = useMemo(() => {
    const map = new Map<number, (typeof watchHistory)[number]>()
    for (const h of watchHistory) {
      map.set(h.episodeId, h)
    }
    return map
  }, [watchHistory])

  useEffect(() => {
    if (detail?.subject) {
      setSourceQuery(detail.subject.nameCn || detail.subject.name)
      const mainEps = detail.episodes.filter((e) => e.type === 0)
      const nextUnwatched =
        mainEps.find((e) => e.watchedStatus !== 2) ?? mainEps[0] ?? detail.episodes[0]
      if (nextUnwatched) {
        setSelectedEp(nextUnwatched)
      }
    }
  }, [detail])

  const handleToggleWatched = async (ep: BgmEpisode) => {
    const nextStatus = ep.watchedStatus === 2 ? 0 : 2
    try {
      await window.api.anime.updateBgmEpisodeStatus(ep.id, nextStatus)
      void queryClient.invalidateQueries({
        queryKey: ['anime', 'bgm-detail', subjectId]
      })
      void queryClient.invalidateQueries({ queryKey: ['anime', 'bgm-collections'] })
      pushToast(
        nextStatus === 2 ? `已标记第 ${ep.sort} 话看过` : `已取消第 ${ep.sort} 话看过状态`,
        'success'
      )
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '更新 Bangumi 进度失败', 'error')
    }
  }

  const handleChangeCollection = async (type: BgmCollectionType) => {
    try {
      await window.api.anime.updateBgmCollectionType(subjectId, type)
      void queryClient.invalidateQueries({
        queryKey: ['anime', 'bgm-detail', subjectId]
      })
      void queryClient.invalidateQueries({ queryKey: ['anime', 'bgm-collections'] })
      pushToast('已更新 Bangumi 收藏状态', 'success')
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '更新收藏状态失败', 'error')
    }
  }

  const handleSearchSources = async () => {
    const kw = sourceQuery.trim()
    if (!kw) return
    setSearchingSources(true)
    setActiveSourceItem(null)
    setSourceDetail(null)
    try {
      const res = await window.api.anime.searchSources(kw)
      setSourceResults(res.items)
      setSourceErrors(res.errors.map((e) => `${e.sourceName}: ${e.message}`))
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '检索播放源失败', 'error')
    } finally {
      setSearchingSources(false)
    }
  }

  const handleSelectSourceItem = async (item: AnimeSourceSearchItem) => {
    setActiveSourceItem(item)
    setLoadingDetail(true)
    setActiveChannelIdx(0)
    try {
      const res = await window.api.anime.fetchSourceDetail(
        item.sourceId,
        item.pageUrl
      )
      setSourceDetail(res)
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '解析分集列表失败', 'error')
    } finally {
      setLoadingDetail(false)
    }
  }

  const handlePlayEpisode = async (
    epItem: AnimeSourceEpisode,
    useMpvDirectly: boolean
  ) => {
    if (!activeSourceItem || !detail) return
    setResolvingUrl(epItem.url)

    try {
      const stream = await window.api.anime.resolveStream(
        activeSourceItem.sourceId,
        epItem.url
      )

      // 优先匹配对应的 Bangumi 集数，方便自动同步
      const matchedBgmEp =
        (epItem.sortGuess !== null
          ? detail.episodes.find((e) => e.sort === epItem.sortGuess && e.type === 0)
          : undefined) ?? selectedEp

      const savedHistory = matchedBgmEp ? historyByEp.get(matchedBgmEp.id) : undefined
      const channelName = sourceDetail?.channels[activeChannelIdx]?.name
      const title = detail.subject.nameCn || detail.subject.name

      if (useMpvDirectly) {
        await window.api.player.launchMpv({
          urlOrPath: stream.url,
          title: `${title} - ${epItem.title}`,
          startPositionSec: savedHistory?.positionSec ?? 0,
          headers: stream.headers,
          bangumiSubjectId: subjectId,
          episodeId: matchedBgmEp?.id,
          episodeSort: matchedBgmEp?.sort ?? epItem.sortGuess ?? undefined,
          sourceId: activeSourceItem.sourceId,
          channelName
        })
        pushToast(`已嗅探流并交由外部 MPV 播放：${epItem.title}`, 'success')
      } else {
        openInPlayer({
          title,
          episodeTitle: epItem.title,
          url: stream.url,
          isHls: stream.isHls,
          headers: stream.headers,
          bangumiSubjectId: subjectId,
          episodeId: matchedBgmEp?.id,
          episodeSort: matchedBgmEp?.sort ?? epItem.sortGuess ?? undefined,
          sourceId: activeSourceItem.sourceId,
          channelName,
          startPositionSec: savedHistory?.positionSec ?? 0
        })
        onClose()
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '视频流嗅探失败', 'error')
    } finally {
      setResolvingUrl(null)
    }
  }

  const handleCancelSniff = () => {
    void window.api.anime.cancelSniff()
    setResolvingUrl(null)
  }

  const activeChannel = sourceDetail?.channels[activeChannelIdx]

  return (
    <div className="fixed inset-y-0 right-0 left-[var(--sidebar-width,228px)] z-50 flex bg-black/55 backdrop-blur-md transition-[left] duration-200">
      <div className="kohaku-glass flex h-full w-full flex-col shadow-2xl">
        {/* 顶栏 */}
        <div className="flex items-center justify-between border-b border-[var(--glass-border)] px-6 py-4">
          <h2 className="truncate text-base font-semibold text-[var(--text-primary)]">
            {detail?.subject.nameCn || detail?.subject.name || '番剧详情'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-white/10 hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {isLoading || !detail ? (
            <div className="flex items-center justify-center py-16 text-sm text-[var(--text-muted)]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[var(--accent-color)]" />
              正在加载 Bangumi 番剧信息与分集列表...
            </div>
          ) : (
            <>
              {/* 番剧头部信息 */}
              <div className="flex flex-col gap-5 sm:flex-row">
                <div className="h-48 w-36 shrink-0 overflow-hidden rounded-xl border border-[var(--glass-border)] bg-black/30">
                  {detail.subject.coverUrl ? (
                    <img
                      src={detail.subject.coverUrl}
                      alt={detail.subject.nameCn}
                      className={`h-full w-full object-cover ${
                        nsfwSafeMode && detail.subject.isNsfw ? 'scale-110 blur-xl' : ''
                      }`}
                    />
                  ) : null}
                </div>

                <div className="min-w-0 flex-1 space-y-2.5">
                  <div>
                    <h3 className="text-lg font-bold text-[var(--text-primary)]">
                      {detail.subject.nameCn}
                    </h3>
                    {detail.subject.name !== detail.subject.nameCn && (
                      <p className="text-xs text-[var(--text-muted)]">
                        {detail.subject.name}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
                    {detail.subject.score !== null && (
                      <span className="inline-flex items-center gap-1 text-amber-400">
                        <Star className="h-3.5 w-3.5 fill-amber-400" />
                        {detail.subject.score.toFixed(1)}
                      </span>
                    )}
                    {detail.subject.date && <span>放送：{detail.subject.date}</span>}
                    <span>共 {detail.subject.totalEpisodes || detail.episodes.length} 话</span>
                  </div>

                  {/* 收藏状态切换 */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {COLLECTION_OPTIONS.map((opt) => (
                      <button
                        key={opt.type}
                        type="button"
                        onClick={() => void handleChangeCollection(opt.type)}
                        className={`rounded-lg px-2.5 py-1 text-xs transition ${
                          detail.collectionType === opt.type
                            ? 'bg-[var(--accent-color)] font-medium text-white'
                            : 'border border-[var(--glass-border)] bg-black/20 text-[var(--text-secondary)] hover:border-[var(--accent-color)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {detail.subject.summary && (
                    <p className="line-clamp-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {detail.subject.summary}
                    </p>
                  )}
                </div>
              </div>

              {/* Bangumi 分集格子 */}
              <div>
                <div className="mb-2.5 flex items-center justify-between">
                  <h4 className="text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                    Bangumi 分集进度（点击勾选已看 / 选中当前集）
                  </h4>
                  {selectedEp && (
                    <span className="text-xs text-[var(--accent-color)]">
                      当前选中：第 {selectedEp.sort} 话 {selectedEp.nameCn}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-8">
                  {detail.episodes.slice(0, 64).map((ep) => {
                    const watched = ep.watchedStatus === 2
                    const hist = historyByEp.get(ep.id)
                    const progressPct =
                      hist && hist.durationSec > 0
                        ? Math.min(100, Math.round((hist.positionSec / hist.durationSec) * 100))
                        : 0
                    const isSelected = selectedEp?.id === ep.id

                    return (
                      <div
                        key={ep.id}
                        className={`group relative overflow-hidden rounded-lg border text-xs transition ${
                          isSelected
                            ? 'border-[var(--accent-color)] ring-1 ring-[var(--accent-color)]'
                            : watched
                              ? 'border-emerald-500/40 bg-emerald-500/15'
                              : 'border-[var(--glass-border)] bg-black/20'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedEp(ep)}
                          title={`${ep.nameCn}${ep.airdate ? ` (${ep.airdate})` : ''}`}
                          className="flex w-full items-center justify-between px-2 py-2 text-left"
                        >
                          <span className="font-medium text-[var(--text-primary)]">
                            {ep.type === 0 ? ep.sort : `SP${ep.sort}`}
                          </span>
                          <span
                            onClick={(e) => {
                              e.stopPropagation()
                              void handleToggleWatched(ep)
                            }}
                            title={watched ? '取消已看' : '标记已看'}
                            className={`flex h-4 w-4 items-center justify-center rounded transition ${
                              watched
                                ? 'bg-emerald-500 text-white'
                                : 'bg-white/10 text-transparent hover:text-white/70'
                            }`}
                          >
                            <Check className="h-3 w-3" />
                          </span>
                        </button>

                        {progressPct > 0 && (
                          <div className="h-0.5 w-full bg-white/10">
                            <div
                              className="h-full bg-[var(--accent-color)]"
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* 播放源面板：默认内置公开字幕组 BT/RSS，可切外部规则源 */}
              <div className="rounded-xl border border-[var(--glass-border)] bg-black/20 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 rounded-lg bg-black/30 p-1">
                    <button
                      type="button"
                      onClick={() => setSourceTab('bt')}
                      className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                        sourceTab === 'bt'
                          ? 'bg-[var(--accent-color)] text-white'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Magnet className="h-3.5 w-3.5" />
                      内置字幕组源 (BT / RSS)
                    </button>
                    <button
                      type="button"
                      onClick={() => setSourceTab('rules')}
                      className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                        sourceTab === 'rules'
                          ? 'bg-[var(--accent-color)] text-white'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Radio className="h-3.5 w-3.5" />
                      外部规则源
                    </button>
                  </div>

                  {sourceTab === 'rules' && resolvingUrl && (
                    <button
                      type="button"
                      onClick={handleCancelSniff}
                      className="flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/15 px-3 py-1 text-xs text-amber-200"
                    >
                      <Loader2 className="h-3 w-3 animate-spin" />
                      正在隐藏窗口嗅探视频流... 点击取消
                    </button>
                  )}
                </div>

                {sourceTab === 'bt' ? (
                  <BtSourcePanel
                    subject={detail.subject}
                    selectedEp={selectedEp}
                    historyByEp={historyByEp}
                    onCloseDrawer={onClose}
                  />
                ) : (
                  <>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={sourceQuery}
                    onChange={(e) => setSourceQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleSearchSources()
                    }}
                    placeholder="输入番剧名在已启用的外部规则源中并发检索..."
                    className="flex-1 rounded-lg border border-[var(--glass-border)] bg-black/30 px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-color)]"
                  />
                  <button
                    type="button"
                    disabled={searchingSources}
                    onClick={() => void handleSearchSources()}
                    className="flex items-center gap-1.5 rounded-lg bg-[var(--accent-color)] px-4 py-2 text-xs font-medium text-white hover:brightness-110 disabled:opacity-50"
                  >
                    {searchingSources ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Search className="h-3.5 w-3.5" />
                    )}
                    全源检索
                  </button>
                </div>

                {sourceErrors.length > 0 && (
                  <div className="mt-2.5 space-y-1 rounded-lg bg-rose-500/10 px-3 py-2 text-[11px] text-rose-300">
                    {sourceErrors.map((err, i) => (
                      <div key={i}>{err}</div>
                    ))}
                  </div>
                )}

                {sourceResults.length > 0 && (
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {sourceResults.map((item) => {
                      const active = activeSourceItem?.pageUrl === item.pageUrl
                      return (
                        <button
                          key={`${item.sourceId}-${item.pageUrl}`}
                          type="button"
                          onClick={() => void handleSelectSourceItem(item)}
                          className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition ${
                            active
                              ? 'border-[var(--accent-color)] bg-[var(--accent-soft)]'
                              : 'border-[var(--glass-border)] bg-black/20 hover:border-[var(--accent-color)]/60'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate font-medium text-[var(--text-primary)]">
                              {item.title}
                            </div>
                            <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                              {item.sourceName} · Tier {item.tier}
                            </div>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}

                {/* 线路与集数 */}
                {loadingDetail && (
                  <div className="mt-4 flex items-center gap-2 text-xs text-[var(--text-muted)]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-color)]" />
                    正在解析线路与分集列表...
                  </div>
                )}

                {sourceDetail && sourceDetail.channels.length > 0 && (
                  <div className="mt-4 space-y-3 border-t border-[var(--glass-border)] pt-3">
                    <div className="flex flex-wrap gap-1.5">
                      {sourceDetail.channels.map((ch, idx) => (
                        <button
                          key={ch.name + idx}
                          type="button"
                          onClick={() => setActiveChannelIdx(idx)}
                          className={`rounded-lg px-2.5 py-1 text-xs transition ${
                            activeChannelIdx === idx
                              ? 'bg-[var(--accent-color)] text-white'
                              : 'bg-white/5 text-[var(--text-secondary)] hover:bg-white/10'
                          }`}
                        >
                          {ch.name} ({ch.episodes.length})
                        </button>
                      ))}
                    </div>

                    {activeChannel && (
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                        {activeChannel.episodes.map((epItem) => (
                          <div
                            key={epItem.url}
                            className="flex items-center justify-between gap-1 rounded-lg border border-[var(--glass-border)] bg-black/25 px-2.5 py-1.5 text-xs"
                          >
                            <button
                              type="button"
                              disabled={Boolean(resolvingUrl)}
                              onClick={() => void handlePlayEpisode(epItem, false)}
                              className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-[var(--text-primary)] hover:text-[var(--accent-color)] disabled:opacity-50"
                              title="使用内置播放器播放"
                            >
                              <Play className="h-3 w-3 shrink-0" />
                              <span className="truncate">{epItem.title}</span>
                            </button>

                            <button
                              type="button"
                              disabled={Boolean(resolvingUrl)}
                              onClick={() => void handlePlayEpisode(epItem, true)}
                              className="rounded p-1 text-[var(--text-muted)] hover:bg-white/10 hover:text-[var(--text-primary)] disabled:opacity-50"
                              title="直接交由外部 MPV 播放"
                            >
                              <ExternalLink className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
