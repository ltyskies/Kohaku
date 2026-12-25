import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  EyeOff,
  Film,
  FolderOpen,
  Loader2,
  Magnet,
  Play,
  Radio,
  RefreshCw,
  Search,
  Star,
  Tv
} from 'lucide-react'
import { GlassCard } from '@renderer/components/GlassCard'
import { useAppStore } from '@renderer/stores/useAppStore'
import { useDownloadStore } from '@renderer/stores/useDownloadStore'
import { usePlayerStore } from '@renderer/stores/usePlayerStore'
import {
  mergeBtResourceItems,
  pickBestBtResourceForEpisode
} from '@shared/utils/bt-episode-matcher'
import { formatUserError } from '@shared/utils/error-message'
import type {
  AnimeSourceDetailResult,
  AnimeSourceEpisode,
  AnimeSourceSearchItem,
  AnimeWatchHistoryRecord,
  BgmCollectionType,
  BgmEpisode,
  BtResourceItem,
  BtSourceId,
  PlayerPlaylistItem
} from '@shared/types'
import { BatchDownloadModal } from './BatchDownloadModal'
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

const DEFAULT_BT_SOURCES: BtSourceId[] = ['mikan', 'dmhy', 'acgrip', 'nyaa']

function formatDurationClock(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '00:00'
  const total = Math.floor(sec)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function formatEpisodeLabel(ep: BgmEpisode): string {
  return ep.type === 0 ? `第 ${ep.sort} 集` : `SP ${ep.sort}`
}

function isHistoryAtVeryEnd(hist: AnimeWatchHistoryRecord | undefined): boolean {
  if (!hist || !Number.isFinite(hist.durationSec) || hist.durationSec <= 30) return false
  return (
    hist.durationSec - hist.positionSec <= 15 ||
    hist.positionSec / hist.durationSec >= 0.96
  )
}

function getResumeSecondsForEpisode(
  hist: AnimeWatchHistoryRecord | undefined
): number {
  if (!hist || hist.positionSec <= 2) return 0
  if (isHistoryAtVeryEnd(hist)) return 0
  return hist.positionSec
}

export function AnimeDetailDrawer({ subjectId, onClose }: AnimeDetailDrawerProps) {
  const queryClient = useQueryClient()
  const pushToast = useAppStore((s) => s.pushToast)
  const nsfwSafeMode = useAppStore((s) => s.general.nsfwSafeMode)
  const openInPlayer = usePlayerStore((s) => s.openInPlayer)
  const downloadTasks = useDownloadStore((s) => s.tasks)
  const openDownloadManager = useDownloadStore((s) => s.openManager)

  const episodesSectionRef = useRef<HTMLDivElement | null>(null)
  const sourceSectionRef = useRef<HTMLDivElement | null>(null)
  const lastClickedEpIndexRef = useRef<number | null>(null)

  const [epFilter, setEpFilter] = useState<'main' | 'all'>('main')
  const [showAllEps, setShowAllEps] = useState(false)
  const [expandSummary, setExpandSummary] = useState(false)

  // 批量下载勾选模式
  const [downloadSelectMode, setDownloadSelectMode] = useState(false)
  const [selectedDownloadEpIds, setSelectedDownloadEpIds] = useState<Set<number>>(
    () => new Set()
  )
  const [showBatchDownloadModal, setShowBatchDownloadModal] = useState(false)

  // 片源区状态（默认折叠）
  const [sourcePanelExpanded, setSourcePanelExpanded] = useState(false)
  const [sourceTab, setSourceTab] = useState<'bt' | 'rules'>('bt')
  const [btFilterEp, setBtFilterEp] = useState<BgmEpisode | null>(null)
  const [btQueryText, setBtQueryText] = useState('')
  const [btEnabledSources, setBtEnabledSources] = useState<BtSourceId[]>(DEFAULT_BT_SOURCES)
  const [btItems, setBtItems] = useState<BtResourceItem[]>([])
  const [btErrors, setBtErrors] = useState<string[]>([])
  const [btSearching, setBtSearching] = useState(false)
  const [btHasSearched, setBtHasSearched] = useState(false)
  const btItemsRef = useRef<BtResourceItem[]>([])
  btItemsRef.current = btItems
  const btSearchPromiseRef = useRef<Promise<BtResourceItem[]> | null>(null)

  // 正在启动播放状态
  const [startingEpId, setStartingEpId] = useState<number | null>(null)
  const [startingSourceTrigger, setStartingSourceTrigger] = useState<
    'hero' | 'episode' | 'panel' | null
  >(null)
  const [startingBtItemId, setStartingBtItemId] = useState<string | null>(null)

  // 自定义在线源状态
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

  const {
    data: detail,
    isLoading,
    isFetching,
    refetch
  } = useQuery({
    queryKey: ['anime', 'bgm-detail', subjectId],
    queryFn: () => window.api.anime.getBgmSubjectDetail(subjectId)
  })

  const { data: watchHistory = [] } = useQuery({
    queryKey: ['anime', 'history', subjectId],
    queryFn: () => window.api.player.listWatchHistory(subjectId)
  })

  const historyByEp = useMemo(() => {
    const map = new Map<number, AnimeWatchHistoryRecord>()
    for (const h of watchHistory) {
      map.set(h.episodeId, h)
    }
    return map
  }, [watchHistory])

  const mainEpisodes = useMemo(
    () => (detail?.episodes ?? []).filter((e) => e.type === 0),
    [detail]
  )
  const hasSpecialEpisodes = useMemo(
    () => (detail?.episodes ?? []).some((e) => e.type !== 0),
    [detail]
  )
  const filteredEpisodes = useMemo(
    () =>
      epFilter === 'main' && mainEpisodes.length > 0
        ? mainEpisodes
        : (detail?.episodes ?? []),
    [detail, epFilter, mainEpisodes]
  )
  const visibleEpisodes = useMemo(
    () => (showAllEps ? filteredEpisodes : filteredEpisodes.slice(0, 48)),
    [filteredEpisodes, showAllEps]
  )
  const totalVisibleCount = filteredEpisodes.length

  // 本地观看统计与「继续观看 / 立即观看」目标计算
  const localWatchStats = useMemo(() => {
    const allEps = detail?.episodes ?? []
    const epById = new Map(allEps.map((e) => [e.id, e]))

    let watchedMainCount = 0
    for (const ep of mainEpisodes) {
      if (historyByEp.get(ep.id)?.completed) {
        watchedMainCount += 1
      }
    }

    let latestRecord: AnimeWatchHistoryRecord | null = null
    let latestEpisode: BgmEpisode | null = null
    for (const rec of watchHistory) {
      const matched =
        epById.get(rec.episodeId) ??
        (rec.episodeSort !== null
          ? mainEpisodes.find((e) => e.sort === rec.episodeSort) ??
            allEps.find((e) => e.sort === rec.episodeSort)
          : undefined)
      if (matched) {
        latestRecord = rec
        latestEpisode = matched
        break
      }
    }

    const fallbackFirstEp = mainEpisodes[0] ?? allEps[0] ?? null
    let targetEpisode: BgmEpisode | null = fallbackFirstEp
    let startPositionSec = 0
    let heroLabel = fallbackFirstEp
      ? `立即观看 ${formatEpisodeLabel(fallbackFirstEp)}`
      : '立即观看'

    if (latestEpisode && latestRecord) {
      if (isHistoryAtVeryEnd(latestRecord)) {
        const list = latestEpisode.type === 0 ? mainEpisodes : allEps
        const idx = list.findIndex((e) => e.id === latestEpisode.id)
        const nextEp = idx >= 0 ? list[idx + 1] : undefined
        if (nextEp) {
          targetEpisode = nextEp
          startPositionSec = 0
          heroLabel = `继续观看 ${formatEpisodeLabel(nextEp)}`
        } else {
          targetEpisode = latestEpisode
          startPositionSec = 0
          heroLabel = `重新观看 ${formatEpisodeLabel(latestEpisode)}`
        }
      } else {
        targetEpisode = latestEpisode
        startPositionSec = Math.max(0, latestRecord.positionSec)
        heroLabel =
          startPositionSec >= 5
            ? `继续观看 ${formatEpisodeLabel(latestEpisode)} · ${formatDurationClock(startPositionSec)}`
            : `继续观看 ${formatEpisodeLabel(latestEpisode)}`
      }
    }

    return {
      watchedMainCount,
      latestRecord,
      latestEpisode,
      targetEpisode,
      startPositionSec,
      heroLabel,
      preferredSubgroup: latestRecord?.lastChannel ?? null
    }
  }, [detail, mainEpisodes, watchHistory, historyByEp])

  // 本番剧相关的后台批量下载任务
  const subjectDownloads = useMemo(
    () => downloadTasks.filter((t) => t.subjectId === subjectId),
    [downloadTasks, subjectId]
  )
  const subjectActiveDownloads = useMemo(
    () =>
      subjectDownloads.filter(
        (t) =>
          t.state === 'queued' ||
          t.state === 'fetching_metadata' ||
          t.state === 'downloading'
      ),
    [subjectDownloads]
  )
  const subjectCompletedDownloads = useMemo(
    () => subjectDownloads.filter((t) => t.state === 'completed'),
    [subjectDownloads]
  )

  // 运行 BT 片源搜索（详情页与批量选源弹窗共享片源池）
  const runBtSearch = useCallback(
    (
      kw: string,
      sources: BtSourceId[],
      altKw?: string,
      episodeSort?: number | null
    ): Promise<BtResourceItem[]> => {
      const trimmed = kw.trim()
      if (!trimmed || sources.length === 0) return Promise.resolve([])
      setBtSearching(true)
      setBtErrors([])

      const promise = window.api.anime
        .searchBtResources({
          keyword: trimmed,
          altKeyword: altKw && altKw !== trimmed ? altKw : undefined,
          episodeSort: episodeSort ?? null,
          sources
        })
        .then((res) => {
          setBtItems(res.items)
          setBtErrors(
            res.errors.map(
              (e) =>
                `${e.sourceName}：${formatUserError(e.message, '暂时无法访问该片源')}`
            )
          )
          setBtHasSearched(true)
          return res.items
        })
        .catch((err) => {
          pushToast(formatUserError(err, '搜索片源失败，请稍后重试'), 'error')
          return [] as BtResourceItem[]
        })
        .finally(() => {
          setBtSearching(false)
          if (btSearchPromiseRef.current === promise) {
            btSearchPromiseRef.current = null
          }
        })

      btSearchPromiseRef.current = promise
      return promise
    },
    [pushToast]
  )

  const handleMergeBtItems = useCallback((incoming: BtResourceItem[]) => {
    if (incoming.length === 0) return
    setBtItems((prev) => mergeBtResourceItems(prev, incoming))
  }, [])

  // 切换番剧时初始化关键词并自动搜索一次 BT 片源
  useEffect(() => {
    setDownloadSelectMode(false)
    setSelectedDownloadEpIds(new Set())
    setShowBatchDownloadModal(false)
    setSourcePanelExpanded(false)
    setBtFilterEp(null)
    setBtItems([])
    setBtErrors([])
    setBtHasSearched(false)
    lastClickedEpIndexRef.current = null
  }, [subjectId])

  const detailSubjectId = detail?.subject.id
  const detailNameCn = detail?.subject.nameCn
  const detailName = detail?.subject.name

  useEffect(() => {
    if (!detailSubjectId) return
    const defaultKw = (detailNameCn || detailName || '').trim()
    setSourceQuery(defaultKw)
    setBtQueryText(defaultKw)
    if (defaultKw) {
      void runBtSearch(defaultKw, DEFAULT_BT_SOURCES, detailName)
    }
  }, [detailSubjectId, detailNameCn, detailName, runBtSearch])

  const handleToggleBtSource = (id: BtSourceId) => {
    setBtEnabledSources((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((x) => x !== id) : prev
      }
      return [...prev, id]
    })
  }

  // 用指定 BT 片源打开播放器播放目标集
  const launchBtPlayback = useCallback(
    async (
      item: BtResourceItem,
      targetEp: BgmEpisode | null,
      explicitStartSec?: number
    ) => {
      if (!detail) return
      const targetUrl = item.torrentUrl || item.magnetUrl
      if (!targetUrl) {
        pushToast('该条片源缺少可用的播放地址', 'error')
        return
      }

      const targetEpSort = targetEp?.type === 0 ? targetEp.sort : item.episodeSort ?? null
      const result = await window.api.anime.startBtStream({
        magnetOrTorrentUrl: targetUrl,
        title: item.title,
        preferredEpisodeSort: targetEpSort
      })

      const savedHistory = targetEp ? historyByEp.get(targetEp.id) : undefined
      const startPos =
        typeof explicitStartSec === 'number'
          ? explicitStartSec
          : getResumeSecondsForEpisode(savedHistory)
      const title = detail.subject.nameCn || detail.subject.name
      const epTitle = targetEp
        ? `${formatEpisodeLabel(targetEp)} ${targetEp.nameCn || ''}`.trim()
        : item.episodeSort !== null
          ? `第 ${item.episodeSort} 集`
          : result.fileName

      const videoFiles = result.files.filter((f) => f.isVideo)
      const playlistSourceEps =
        targetEp && targetEp.type !== 0
          ? detail.episodes
          : mainEpisodes.length > 0
            ? mainEpisodes
            : detail.episodes

      let playlist: PlayerPlaylistItem[] = []
      let activeIdx = -1

      if (playlistSourceEps.length > 0) {
        playlist = playlistSourceEps.map((ep) => {
          const hist = historyByEp.get(ep.id)
          const labelPrefix = formatEpisodeLabel(ep)
          const nameTail = ep.nameCn || ep.name || ''
          return {
            id: `bgm-ep-${ep.id}`,
            title,
            episodeTitle: nameTail ? `${labelPrefix} ${nameTail}` : labelPrefix,
            bangumiSubjectId: detail.subject.id,
            episodeId: ep.id,
            episodeSort: ep.sort,
            sourceId: `bt:${item.sourceId}`,
            channelName: item.subgroup ?? item.sourceName,
            btAutoResolve: true,
            watched: Boolean(hist?.completed),
            savedPositionSec: hist?.positionSec,
            savedDurationSec: hist?.durationSec
          }
        })

        const playingSort =
          targetEp?.sort ??
          item.episodeSort ??
          videoFiles.find((f) => f.index === result.fileIndex)?.episodeGuess ??
          null

        activeIdx = targetEp
          ? playlist.findIndex((p) => p.episodeId === targetEp.id)
          : -1
        if (activeIdx < 0 && playingSort !== null) {
          activeIdx = playlist.findIndex((p) => p.episodeSort === playingSort)
        }
      } else if (videoFiles.length > 1) {
        playlist = videoFiles.map((f) => ({
          id: `bt-${result.sessionId}-${f.index}`,
          title,
          episodeTitle:
            f.episodeGuess !== null ? `第 ${f.episodeGuess} 集 · ${f.name}` : f.name,
          bangumiSubjectId: detail.subject.id,
          episodeSort: f.episodeGuess ?? undefined,
          sourceId: `bt:${item.sourceId}`,
          channelName: item.subgroup ?? item.sourceName,
          btFileIndex: f.index
        }))
        activeIdx = videoFiles.findIndex((f) => f.index === result.fileIndex)
      }

      openInPlayer({
        title,
        episodeTitle: epTitle,
        url: result.streamUrl,
        isHls: false,
        bangumiSubjectId: detail.subject.id,
        episodeId: targetEp?.id,
        episodeSort: targetEp?.sort ?? item.episodeSort ?? undefined,
        sourceId: `bt:${item.sourceId}`,
        channelName: item.subgroup ?? item.sourceName,
        startPositionSec: startPos,
        btSessionId: result.sessionId,
        btMagnetUrl: result.magnetUrl ?? item.magnetUrl,
        btCacheDir: result.cacheDir,
        btFileName: result.fileName,
        subjectCoverUrl: detail.subject.coverUrl,
        playlist: playlist.length > 0 ? playlist : undefined,
        activePlaylistIndex: activeIdx >= 0 ? activeIdx : undefined,
        btSourceContext: {
          keyword: detail.subject.nameCn || detail.subject.name,
          altKeyword:
            detail.subject.name && detail.subject.name !== detail.subject.nameCn
              ? detail.subject.name
              : undefined,
          subjectId: detail.subject.id,
          preferredSubgroup: item.subgroup ?? null,
          preferredResolution: item.resolution ?? null,
          preferredSubtitleLang: item.subtitleLang ?? null,
          preferredFormatHint: item.formatHint,
          cachedItems: btItemsRef.current
        }
      })

      pushToast(
        startPos >= 5
          ? `正在续播：${epTitle} (${formatDurationClock(startPos)})`
          : `正在播放：${epTitle}`,
        'success'
      )
    },
    [detail, historyByEp, mainEpisodes, openInPlayer, pushToast]
  )

  const activeChannel = sourceDetail?.channels[activeChannelIdx]

  // 自定义在线源播放
  const handlePlayRuleEpisode = useCallback(
    async (
      epItem: AnimeSourceEpisode,
      overrideBgmEp?: BgmEpisode | null,
      explicitStartSec?: number
    ) => {
      if (!activeSourceItem || !detail) return
      setResolvingUrl(epItem.url)

      try {
        const stream = await window.api.anime.resolveStream(
          activeSourceItem.sourceId,
          epItem.url
        )

        const matchedBgmEp =
          overrideBgmEp ??
          (epItem.sortGuess !== null
            ? detail.episodes.find((e) => e.sort === epItem.sortGuess && e.type === 0)
            : undefined) ??
          localWatchStats.targetEpisode

        const savedHistory = matchedBgmEp ? historyByEp.get(matchedBgmEp.id) : undefined
        const startPos =
          typeof explicitStartSec === 'number'
            ? explicitStartSec
            : getResumeSecondsForEpisode(savedHistory)
        const channel = sourceDetail?.channels[activeChannelIdx]
        const channelName = channel?.name
        const title = detail.subject.nameCn || detail.subject.name

        const playlist = (channel?.episodes ?? []).map((ep, idx) => {
          const bgmEp =
            ep.sortGuess !== null
              ? detail.episodes.find((e) => e.sort === ep.sortGuess && e.type === 0)
              : undefined
          const epHist = bgmEp ? historyByEp.get(bgmEp.id) : undefined
          return {
            id: `${activeSourceItem.sourceId}-${idx}-${ep.url}`,
            title,
            episodeTitle: ep.title,
            bangumiSubjectId: subjectId,
            episodeId: bgmEp?.id,
            episodeSort: bgmEp?.sort ?? ep.sortGuess ?? undefined,
            sourceId: activeSourceItem.sourceId,
            sourcePageUrl: ep.url,
            channelName,
            watched: Boolean(epHist?.completed),
            savedPositionSec: epHist?.positionSec,
            savedDurationSec: epHist?.durationSec
          }
        })
        const activeIdx = (channel?.episodes ?? []).findIndex(
          (ep) => ep.url === epItem.url
        )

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
          startPositionSec: startPos,
          subjectCoverUrl: detail.subject.coverUrl,
          playlist: playlist.length > 0 ? playlist : undefined,
          activePlaylistIndex: activeIdx >= 0 ? activeIdx : undefined,
          btSourceContext: {
            keyword: detail.subject.nameCn || detail.subject.name,
            altKeyword:
              detail.subject.name && detail.subject.name !== detail.subject.nameCn
                ? detail.subject.name
                : undefined,
            subjectId
          }
        })
      } catch (err) {
        pushToast(
          formatUserError(err, '解析播放地址失败，请尝试切换其他线路'),
          'error'
        )
      } finally {
        setResolvingUrl(null)
      }
    },
    [
      activeSourceItem,
      detail,
      localWatchStats.targetEpisode,
      historyByEp,
      sourceDetail,
      activeChannelIdx,
      subjectId,
      pushToast,
      openInPlayer
    ]
  )

  // 点击顶部主按钮或下方任意集数：直接打开播放那一集
  const handleDirectPlayEpisode = useCallback(
    async (
      ep: BgmEpisode | null,
      trigger: 'hero' | 'episode',
      explicitStartSec?: number
    ) => {
      if (!detail || startingEpId !== null || startingBtItemId !== null) return
      if (!ep) {
        setSourcePanelExpanded(true)
        setTimeout(() => {
          sourceSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }, 50)
        return
      }

      // 若用户当前切到自定义在线源且已加载匹配集，直接播放该在线源
      if (sourceTab === 'rules' && activeChannel && ep.type === 0) {
        const matchedRuleEp = activeChannel.episodes.find(
          (item) => item.sortGuess === ep.sort
        )
        if (matchedRuleEp) {
          await handlePlayRuleEpisode(matchedRuleEp, ep, explicitStartSec)
          return
        }
      }

      setStartingEpId(ep.id)
      setStartingSourceTrigger(trigger)

      try {
        // 如果初始片源搜索正在进行，等待它完成
        let pool = btItemsRef.current
        if (pool.length === 0 && btSearchPromiseRef.current) {
          pool = await btSearchPromiseRef.current
        }

        const targetSort = ep.type === 0 ? ep.sort : null
        const prefs = {
          subgroup: localWatchStats.preferredSubgroup
        }
        let candidate = pickBestBtResourceForEpisode(pool, targetSort, prefs)

        // 缓存里没命中目标集时自动在线补搜一次
        if (!candidate && targetSort !== null) {
          const baseKw = (
            btQueryText.trim() ||
            detail.subject.nameCn ||
            detail.subject.name
          ).trim()
          if (baseKw) {
            const epStr = targetSort < 10 ? `0${targetSort}` : String(targetSort)
            const res = await window.api.anime.searchBtResources({
              keyword: `${baseKw} ${epStr}`,
              altKeyword:
                detail.subject.name && detail.subject.name !== baseKw
                  ? `${detail.subject.name} ${epStr}`
                  : undefined,
              episodeSort: targetSort,
              sources: btEnabledSources
            })
            if (res.items.length > 0) {
              const merged = mergeBtResourceItems(pool, res.items)
              setBtItems(merged)
              btItemsRef.current = merged
              candidate = pickBestBtResourceForEpisode(merged, targetSort, prefs)
            }
          }
        }

        if (!candidate) {
          setBtFilterEp(ep)
          setSourcePanelExpanded(true)
          pushToast(
            `暂未自动匹配到 ${formatEpisodeLabel(ep)} 的片源，请在下方片源列表手动搜索或挑选`,
            'info'
          )
          setTimeout(() => {
            sourceSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }, 50)
          return
        }

        await launchBtPlayback(candidate, ep, explicitStartSec)
      } catch (err) {
        pushToast(formatUserError(err, '开始播放失败，请尝试切换其他片源'), 'error')
      } finally {
        setStartingEpId(null)
        setStartingSourceTrigger(null)
      }
    },
    [
      detail,
      startingEpId,
      startingBtItemId,
      sourceTab,
      activeChannel,
      handlePlayRuleEpisode,
      localWatchStats.preferredSubgroup,
      btQueryText,
      btEnabledSources,
      pushToast,
      launchBtPlayback
    ]
  )

  // 从下方片源列表手动点击某条片源的「播放」
  const handleManualPlayBtItem = useCallback(
    async (item: BtResourceItem) => {
      if (!detail || startingEpId !== null || startingBtItemId !== null) return
      setStartingBtItemId(item.id)
      setStartingSourceTrigger('panel')
      try {
        const matchedEp =
          (item.episodeSort !== null
            ? detail.episodes.find((e) => e.sort === item.episodeSort && e.type === 0) ??
              detail.episodes.find((e) => e.sort === item.episodeSort)
            : undefined) ??
          btFilterEp ??
          localWatchStats.targetEpisode
        await launchBtPlayback(item, matchedEp ?? null)
      } catch (err) {
        pushToast(formatUserError(err, '开始播放失败，请尝试切换其他片源'), 'error')
      } finally {
        setStartingBtItemId(null)
        setStartingSourceTrigger(null)
      }
    },
    [
      detail,
      startingEpId,
      startingBtItemId,
      btFilterEp,
      localWatchStats.targetEpisode,
      launchBtPlayback,
      pushToast
    ]
  )

  const handleChangeCollection = async (type: BgmCollectionType) => {
    try {
      await window.api.anime.updateBgmCollectionType(subjectId, type)
      void queryClient.invalidateQueries({
        queryKey: ['anime', 'bgm-detail', subjectId]
      })
      void queryClient.invalidateQueries({ queryKey: ['anime', 'bgm-collections'] })
      pushToast('已更新追番状态', 'success')
    } catch (err) {
      pushToast(formatUserError(err, '更新追番状态失败，请稍后重试'), 'error')
    }
  }

  // 批量下载按钮点击：切换勾选模式
  const handleToggleDownloadSelectMode = () => {
    setDownloadSelectMode((prev) => {
      const next = !prev
      if (!next) {
        setSelectedDownloadEpIds(new Set())
        lastClickedEpIndexRef.current = null
      } else {
        setTimeout(() => {
          episodesSectionRef.current?.scrollIntoView({
            behavior: 'smooth',
            block: 'nearest'
          })
        }, 50)
      }
      return next
    })
  }

  const handleToggleDownloadEpisode = (
    ep: BgmEpisode,
    indexInVisible: number,
    shiftKey: boolean
  ) => {
    setSelectedDownloadEpIds((prev) => {
      const next = new Set(prev)
      if (
        shiftKey &&
        lastClickedEpIndexRef.current !== null &&
        lastClickedEpIndexRef.current >= 0 &&
        lastClickedEpIndexRef.current < visibleEpisodes.length
      ) {
        const start = Math.min(lastClickedEpIndexRef.current, indexInVisible)
        const end = Math.max(lastClickedEpIndexRef.current, indexInVisible)
        const shouldSelect = !prev.has(ep.id)
        for (let i = start; i <= end; i++) {
          const item = visibleEpisodes[i]
          if (!item) continue
          if (shouldSelect) next.add(item.id)
          else next.delete(item.id)
        }
      } else {
        if (next.has(ep.id)) next.delete(ep.id)
        else next.add(ep.id)
      }
      return next
    })
    lastClickedEpIndexRef.current = indexInVisible
  }

  const allFilteredSelected =
    filteredEpisodes.length > 0 &&
    filteredEpisodes.every((ep) => selectedDownloadEpIds.has(ep.id))

  const handleToggleSelectAllDownload = () => {
    if (allFilteredSelected) {
      setSelectedDownloadEpIds(new Set())
    } else {
      setSelectedDownloadEpIds(new Set(filteredEpisodes.map((e) => e.id)))
    }
  }

  const selectedDownloadEpisodes = useMemo(
    () => (detail?.episodes ?? []).filter((e) => selectedDownloadEpIds.has(e.id)),
    [detail, selectedDownloadEpIds]
  )

  const handleSearchSources = async () => {
    const kw = sourceQuery.trim()
    if (!kw) return
    setSearchingSources(true)
    setActiveSourceItem(null)
    setSourceDetail(null)
    try {
      const res = await window.api.anime.searchSources(kw)
      setSourceResults(res.items)
      setSourceErrors(
        res.errors.map(
          (e) =>
            `${e.sourceName}：${formatUserError(e.message, '暂时无法访问该片源')}`
        )
      )
      if (res.items.length === 0 && res.errors.length === 0) {
        pushToast('暂未在自定义在线源中搜到相关番剧', 'info')
      }
    } catch (err) {
      pushToast(formatUserError(err, '搜索在线源失败，请稍后重试'), 'error')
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
      pushToast(formatUserError(err, '读取线路与剧集失败，请稍后重试'), 'error')
    } finally {
      setLoadingDetail(false)
    }
  }

  const handleCancelSniff = () => {
    void window.api.anime.cancelSniff()
    setResolvingUrl(null)
  }

  const blurred = Boolean(nsfwSafeMode && detail?.subject.isNsfw)
  const totalEpDisplay =
    detail?.subject.totalEpisodes || mainEpisodes.length || detail?.episodes.length || 0
  const primaryTitle = detail?.subject.nameCn || detail?.subject.name || '番剧详情'
  const summaryText = detail?.subject.summary?.trim() ?? ''
  const isAnyPlaybackStarting = startingEpId !== null || startingBtItemId !== null

  // Hero 统计文案（完全基于本地统计）
  const localStatBadgeText = useMemo(() => {
    const totalLabel = totalEpDisplay || '?'
    const { watchedMainCount, latestEpisode } = localWatchStats
    if (latestEpisode) {
      const latestCompleted = historyByEp.get(latestEpisode.id)?.completed
      if (!latestCompleted) {
        if (watchedMainCount > 0) {
          return `本地已看 ${watchedMainCount} / ${totalLabel} 集 · 看到${formatEpisodeLabel(latestEpisode)}`
        }
        return `看到${formatEpisodeLabel(latestEpisode)} · 共 ${totalLabel} 集`
      }
    }
    return `本地已看 ${watchedMainCount} / ${totalLabel} 集`
  }, [totalEpDisplay, localWatchStats, historyByEp])

  return (
    <div className="flex w-full flex-col gap-[var(--space-block)] pb-10">
      {isLoading || !detail ? (
        <>
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onClose}
              className="ui-btn-secondary inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-3.5 text-[length:var(--fs-label)] font-medium"
            >
              <ArrowLeft className="h-4 w-4" />
              返回追番列表
            </button>
          </div>
          <GlassCard
            padding="lg"
            className="flex items-center justify-center py-24 text-sm text-[var(--text-muted)]"
          >
            <Loader2 className="mr-2.5 h-5 w-5 animate-spin text-[var(--accent-color)]" />
            正在加载番剧信息与选集列表...
          </GlassCard>
        </>
      ) : (
        <>
          {/* 沉浸式主视觉区（与 Galgame 详情页保持一致结构） */}
          <section className="relative overflow-hidden rounded-[var(--r-lg)]">
            {detail.subject.coverUrl ? (
              <div className="pointer-events-none absolute inset-0 overflow-hidden">
                <img
                  src={detail.subject.coverUrl}
                  alt=""
                  aria-hidden="true"
                  className={`h-full w-full object-cover object-center ${
                    blurred
                      ? 'scale-125 opacity-35 blur-3xl'
                      : 'scale-110 opacity-60 blur-2xl'
                  }`}
                />
                <div className="detail-hero-scrim absolute inset-0" />
              </div>
            ) : (
              <div className="hero-empty-bg pointer-events-none absolute inset-0" />
            )}

            <div className="relative z-10 flex flex-col gap-6 px-6 pt-5 pb-7 sm:px-8 sm:pt-6 sm:pb-8">
              {/* 顶部返回与轻量操作 */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="detail-hero-control inline-flex h-9 cursor-pointer items-center gap-1.5 px-3.5 text-[length:var(--fs-label)] font-medium"
                >
                  <ArrowLeft className="h-4 w-4" />
                  返回追番列表
                </button>

                <div className="flex items-center gap-2">
                  {subjectDownloads.length > 0 && (
                    <button
                      type="button"
                      onClick={openDownloadManager}
                      className="detail-hero-control inline-flex h-9 cursor-pointer items-center gap-1.5 px-3 text-[length:var(--fs-label)] font-medium"
                    >
                      <Download
                        className={`h-3.5 w-3.5 ${
                          subjectActiveDownloads.length > 0
                            ? 'text-[var(--accent-color)]'
                            : 'text-[var(--success-text)]'
                        }`}
                      />
                      {subjectActiveDownloads.length > 0
                        ? `下载中 (${subjectActiveDownloads.length})`
                        : `已下载 (${subjectCompletedDownloads.length})`}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void refetch()}
                    disabled={isFetching}
                    className="detail-hero-control inline-flex h-9 cursor-pointer items-center gap-1.5 px-3 text-[length:var(--fs-label)] font-medium"
                    title="刷新番剧信息与进度"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
                    刷新
                  </button>
                </div>
              </div>

              {/* 封面 + 标题 + 信息 + 操作栏 */}
              <div className="flex flex-col gap-6 sm:flex-row sm:items-stretch sm:gap-7">
                {/* 左侧 2:3 竖版海报 */}
                <div className="poster-cover relative aspect-[2/3] w-[152px] shrink-0 self-start overflow-hidden rounded-[var(--r-md)] bg-[var(--surface-subtle)] sm:w-[168px]">
                  {detail.subject.coverUrl ? (
                    <img
                      src={detail.subject.coverUrl}
                      alt={primaryTitle}
                      className={`h-full w-full object-cover ${
                        blurred ? 'scale-110 blur-xl' : ''
                      }`}
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-[var(--text-muted)]">
                      <Tv className="h-10 w-10 opacity-40" />
                    </div>
                  )}

                  {blurred && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/40">
                      <span className="flex items-center gap-1 rounded-[var(--r-sm)] bg-black/75 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
                        <EyeOff className="h-3.5 w-3.5" />
                        隐私模糊
                      </span>
                    </div>
                  )}
                </div>

                {/* 右侧标题、元数据与行动区（顶部与封面齐平，行动栏贴底对齐） */}
                <div className="flex min-w-0 flex-1 flex-col justify-between gap-4">
                  <div className="flex flex-col gap-3">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h1 className="text-[length:var(--fs-h1)] leading-[1.2] font-bold tracking-tight text-[var(--text-primary)]">
                          {primaryTitle}
                        </h1>
                        {detail.subject.isNsfw && (
                          <span className="ui-badge-danger rounded-full px-2.5 py-0.5 text-xs font-medium">
                            隐私保护
                          </span>
                        )}
                      </div>
                      {detail.subject.name && detail.subject.name !== primaryTitle && (
                        <p className="text-sm leading-snug text-[var(--text-muted)]">
                          {detail.subject.name}
                        </p>
                      )}
                    </div>

                    {/* 评分 · 开播日 · 本地集数统计 */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[length:var(--fs-label)] text-[var(--text-secondary)]">
                      {detail.subject.score !== null && (
                        <span className="ui-badge-warning inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold">
                          <Star className="h-3.5 w-3.5 fill-current" />
                          {detail.subject.score.toFixed(1)}
                        </span>
                      )}
                      {detail.subject.date && (
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                          {detail.subject.date} 开播
                        </span>
                      )}
                      {detail.subject.date && (
                        <span className="text-[var(--text-muted)]/60">·</span>
                      )}
                      <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                        <Film className="h-3.5 w-3.5 text-[var(--accent-color)]" />
                        {localStatBadgeText}
                      </span>
                    </div>

                    {/* 作品标签 */}
                    {detail.subject.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {detail.subject.tags.slice(0, 8).map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full bg-[var(--surface-chip)] px-2.5 py-1 text-xs leading-none text-[var(--text-secondary)]"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* 简介 */}
                    {summaryText && (
                      <div className="space-y-1">
                        <p
                          className={`text-sm leading-6 text-[var(--text-secondary)] ${
                            expandSummary ? '' : 'line-clamp-2'
                          }`}
                        >
                          {summaryText}
                        </p>
                        {summaryText.length > 90 && (
                          <button
                            type="button"
                            onClick={() => setExpandSummary((v) => !v)}
                            className="inline-flex cursor-pointer items-center gap-1 text-[length:var(--fs-label)] font-medium text-[var(--accent-text)] hover:underline"
                          >
                            {expandSummary ? (
                              <>
                                收起简介 <ChevronUp className="h-3.5 w-3.5" />
                              </>
                            ) : (
                              <>
                                展开全部简介 <ChevronDown className="h-3.5 w-3.5" />
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 主行动行：唯一醒目播放按钮 + 下载 + 追番状态切换 */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={isAnyPlaybackStarting}
                      onClick={() =>
                        void handleDirectPlayEpisode(
                          localWatchStats.targetEpisode,
                          'hero',
                          localWatchStats.startPositionSec
                        )
                      }
                      className="accent-btn inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--r-sm)] px-5 text-sm font-semibold shadow-sm"
                    >
                      {startingSourceTrigger === 'hero' && startingEpId !== null ? (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                      ) : (
                        <Play className="h-4 w-4 shrink-0 fill-current" />
                      )}
                      {startingSourceTrigger === 'hero' && startingEpId !== null
                        ? '正在准备播放...'
                        : localWatchStats.heroLabel}
                    </button>

                    <button
                      type="button"
                      disabled={detail.episodes.length === 0}
                      onClick={handleToggleDownloadSelectMode}
                      className={`inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--r-sm)] px-4 text-[length:var(--fs-label)] font-medium transition ${
                        downloadSelectMode
                          ? 'accent-pill shadow-xs'
                          : 'detail-hero-control'
                      }`}
                      title={
                        downloadSelectMode
                          ? '退出勾选下载模式'
                          : '勾选下方剧集并选择片源批量下载'
                      }
                    >
                      <Download className="h-3.5 w-3.5 shrink-0" />
                      {downloadSelectMode ? '取消勾选' : '下载'}
                    </button>

                    <div className="detail-hero-control inline-flex h-10 shrink-0 items-center p-1">
                      {COLLECTION_OPTIONS.map((opt) => {
                        const active = detail.collectionType === opt.type
                        return (
                          <button
                            key={opt.type}
                            type="button"
                            onClick={() => void handleChangeCollection(opt.type)}
                            className={`inline-flex h-full cursor-pointer items-center justify-center whitespace-nowrap rounded-[var(--r-sm)] px-3 text-[length:var(--fs-label)] font-medium transition ${
                              active
                                ? 'accent-pill font-semibold'
                                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 当前番剧的批量下载状态条（仅当本番剧存在下载任务时展示） */}
          {subjectDownloads.length > 0 && (
            <GlassCard
              padding="md"
              className="flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex min-w-0 items-center gap-2.5 text-[length:var(--fs-label)]">
                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--r-sm)] ${
                    subjectActiveDownloads.length > 0
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-color)]'
                      : 'bg-[var(--success-bg)] text-[var(--success-text)]'
                  }`}
                >
                  {subjectActiveDownloads.length > 0 ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-[var(--text-primary)]">
                    {subjectActiveDownloads.length > 0
                      ? `正在批量下载：进行中 ${subjectActiveDownloads.length} 项，已完成 ${subjectCompletedDownloads.length} / ${subjectDownloads.length} 项`
                      : `批量下载已结束：已完成 ${subjectCompletedDownloads.length} / ${subjectDownloads.length} 项`}
                  </div>
                  <div className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                    保存目录：{subjectDownloads[0].saveDir}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void window.api.shell.openPath(subjectDownloads[0].saveDir)
                  }
                  className="ui-btn-secondary inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--r-sm)] px-3 text-[length:var(--fs-label)] font-medium"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  打开文件夹
                </button>
                <button
                  type="button"
                  onClick={openDownloadManager}
                  className="accent-btn inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--r-sm)] px-3.5 text-[length:var(--fs-label)]"
                >
                  查看进度
                </button>
              </div>
            </GlassCard>
          )}

          {/* 舒展对称的选集与进度 */}
          <div ref={episodesSectionRef}>
            <GlassCard padding="lg" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-base font-bold text-[var(--text-primary)]">
                    选集与进度
                  </h2>

                  {hasSpecialEpisodes && (
                    <div className="flex items-center gap-1 rounded-[var(--r-sm)] bg-[var(--surface-subtle)] p-0.5 text-[length:var(--fs-label)]">
                      <button
                        type="button"
                        onClick={() => setEpFilter('main')}
                        className={`cursor-pointer rounded-[var(--r-sm)] px-2.5 py-1 font-medium transition ${
                          epFilter === 'main'
                            ? 'accent-pill'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        正片 ({mainEpisodes.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setEpFilter('all')}
                        className={`cursor-pointer rounded-[var(--r-sm)] px-2.5 py-1 font-medium transition ${
                          epFilter === 'all'
                            ? 'accent-pill'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        全部 ({detail.episodes.length})
                      </button>
                    </div>
                  )}
                </div>

                {downloadSelectMode ? (
                  <div className="flex flex-wrap items-center gap-2 text-[length:var(--fs-label)]">
                    <span className="text-[var(--text-secondary)]">
                      已选{' '}
                      <strong className="font-semibold text-[var(--accent-text)]">
                        {selectedDownloadEpIds.size}
                      </strong>{' '}
                      集（支持 Shift 连选）
                    </span>

                    <button
                      type="button"
                      onClick={handleToggleSelectAllDownload}
                      className="ui-btn-secondary inline-flex h-8 cursor-pointer items-center justify-center whitespace-nowrap rounded-[var(--r-sm)] px-2.5 text-[length:var(--fs-label)] font-medium"
                    >
                      {allFilteredSelected ? '取消全选' : `全选 (${filteredEpisodes.length})`}
                    </button>

                    <button
                      type="button"
                      onClick={handleToggleDownloadSelectMode}
                      className="ui-btn-secondary inline-flex h-8 cursor-pointer items-center justify-center whitespace-nowrap rounded-[var(--r-sm)] px-2.5 text-[length:var(--fs-label)] font-medium"
                    >
                      取消
                    </button>

                    <button
                      type="button"
                      disabled={selectedDownloadEpIds.size === 0}
                      onClick={() => setShowBatchDownloadModal(true)}
                      className="accent-btn inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--r-sm)] px-3.5 text-[length:var(--fs-label)] font-semibold shadow-xs"
                    >
                      <Download className="h-3.5 w-3.5" />
                      确认下载 ({selectedDownloadEpIds.size})
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-[length:var(--fs-label)] text-[var(--text-muted)]">
                    {startingSourceTrigger === 'episode' && startingEpId !== null ? (
                      <span className="inline-flex items-center gap-1.5 text-[var(--accent-text)]">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        正在匹配片源并打开播放器...
                      </span>
                    ) : (
                      <span>点击任意集数即可直接打开播放</span>
                    )}
                  </div>
                )}
              </div>

              {visibleEpisodes.length === 0 ? (
                <div className="rounded-[var(--r-md)] bg-[var(--surface-subtle)] py-8 text-center text-sm text-[var(--text-muted)]">
                  暂无分集信息
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-[var(--space-item)] sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                    {visibleEpisodes.map((ep, idx) => {
                      const hist = historyByEp.get(ep.id)
                      const locallyWatched = Boolean(hist?.completed)
                      const isLatestLocal = localWatchStats.latestEpisode?.id === ep.id
                      const progressPct =
                        hist && hist.durationSec > 0
                          ? Math.min(
                              100,
                              Math.round((hist.positionSec / hist.durationSec) * 100)
                            )
                          : 0
                      const isCheckedForDownload =
                        downloadSelectMode && selectedDownloadEpIds.has(ep.id)
                      const isStartingThis =
                        !downloadSelectMode &&
                        startingSourceTrigger === 'episode' &&
                        startingEpId === ep.id
                      const subLabel =
                        ep.nameCn || ep.name || (ep.airdate ? ep.airdate : '正片')

                      return (
                        <div
                          key={ep.id}
                          role="button"
                          tabIndex={0}
                          onClick={(e) => {
                            if (downloadSelectMode) {
                              handleToggleDownloadEpisode(ep, idx, e.shiftKey)
                            } else {
                              void handleDirectPlayEpisode(ep, 'episode')
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              if (downloadSelectMode) {
                                handleToggleDownloadEpisode(ep, idx, e.shiftKey)
                              } else {
                                void handleDirectPlayEpisode(ep, 'episode')
                              }
                            }
                          }}
                          title={`${formatEpisodeLabel(ep)} ${ep.nameCn || ep.name || ''}${ep.airdate ? ` (${ep.airdate})` : ''}`}
                          className={`group relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-[var(--r-md)] transition ${
                            isCheckedForDownload
                              ? 'bg-[var(--accent-soft)] ring-2 ring-[var(--accent-color)] shadow-xs'
                              : isStartingThis
                                ? 'bg-[var(--accent-soft)] ring-2 ring-[var(--accent-color)]'
                                : isLatestLocal && !downloadSelectMode
                                  ? 'bg-[var(--accent-soft)]/70 ring-1 ring-[var(--accent-border)] hover:bg-[var(--accent-soft)]'
                                  : locallyWatched && !downloadSelectMode
                                    ? 'bg-[var(--success-bg)] hover:bg-[var(--surface-hover)]'
                                    : 'bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)]'
                          }`}
                        >
                          <div className="p-3">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`text-[length:var(--fs-label)] font-semibold ${
                                  isCheckedForDownload || isStartingThis || (isLatestLocal && !downloadSelectMode)
                                    ? 'text-[var(--accent-text)]'
                                    : 'text-[var(--text-primary)]'
                                }`}
                              >
                                {formatEpisodeLabel(ep)}
                              </span>

                              {downloadSelectMode ? (
                                <span
                                  aria-hidden="true"
                                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                                    isCheckedForDownload
                                      ? 'border-[var(--accent-color)] bg-[var(--accent-color)] text-[var(--accent-fg)]'
                                      : 'border-[var(--glass-border-strong)] bg-[var(--surface-base)] text-transparent'
                                  }`}
                                >
                                  <Check className="h-3 w-3 stroke-[2.5]" />
                                </span>
                              ) : isStartingThis ? (
                                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--accent-color)]" />
                              ) : locallyWatched ? (
                                <span className="shrink-0 text-xs font-medium text-[var(--success-text)]">
                                  已看
                                </span>
                              ) : hist && hist.positionSec >= 5 ? (
                                <span className="shrink-0 font-mono text-xs text-[var(--accent-text)]">
                                  {formatDurationClock(hist.positionSec)}
                                </span>
                              ) : null}
                            </div>

                            <p className="mt-1.5 truncate text-xs text-[var(--text-muted)]">
                              {subLabel}
                            </p>
                          </div>

                          <div className="h-1 w-full bg-[var(--surface-chip)]">
                            {progressPct > 0 && (
                              <div
                                className={`h-full transition-all ${
                                  locallyWatched
                                    ? 'bg-[var(--success-text)]'
                                    : 'bg-[var(--accent-color)]'
                                }`}
                                style={{ width: `${progressPct}%` }}
                              />
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  {totalVisibleCount > 48 && (
                    <div className="flex justify-center pt-1">
                      <button
                        type="button"
                        onClick={() => setShowAllEps((v) => !v)}
                        className="ui-btn-secondary flex cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-4 py-1.5 text-[length:var(--fs-label)]"
                      >
                        {showAllEps ? (
                          <>
                            收起部分剧集 <ChevronUp className="h-3.5 w-3.5" />
                          </>
                        ) : (
                          <>
                            展开全部 {totalVisibleCount} 集{' '}
                            <ChevronDown className="h-3.5 w-3.5" />
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </>
              )}
            </GlassCard>
          </div>

          {/* 下方独立片源切换区（默认折叠） */}
          <div ref={sourceSectionRef}>
            <GlassCard padding="none" className="overflow-hidden">
              {/* 固定高度顶部栏：展开与收起前后高度、内边距、文案与按钮尺寸保持完全一致 */}
              <button
                type="button"
                aria-expanded={sourcePanelExpanded}
                onClick={() => setSourcePanelExpanded((v) => !v)}
                className="flex h-16 w-full cursor-pointer items-center justify-between gap-4 px-6 text-left transition-colors hover:bg-[var(--surface-subtle)]"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span className="inline-flex shrink-0 items-center gap-1.5 text-base font-bold text-[var(--text-primary)]">
                    <Magnet className="h-4 w-4 text-[var(--accent-color)]" />
                    片源选择
                  </span>
                  <span className="min-w-0 truncate text-[length:var(--fs-label)] text-[var(--text-muted)]">
                    {btSearching
                      ? '正在搜索可用片源...'
                      : btItems.length > 0
                        ? `已获取 ${btItems.length} 条字幕组片源 · 手动切源或使用自定义在线源`
                        : '字幕组片源 / 自定义在线源'}
                  </span>
                </div>

                <span className="ui-btn-secondary inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-[var(--r-sm)] px-3 text-[length:var(--fs-label)] font-medium">
                  {sourcePanelExpanded ? (
                    <>
                      收起选源
                      <ChevronUp className="h-3.5 w-3.5" />
                    </>
                  ) : (
                    <>
                      展开选源
                      <ChevronDown className="h-3.5 w-3.5" />
                    </>
                  )}
                </span>
              </button>

              {sourcePanelExpanded && (
                <div className="space-y-5 border-t border-[var(--glass-border)] px-6 pt-5 pb-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-1 rounded-[var(--r-sm)] bg-[var(--surface-subtle)] p-1">
                      <button
                        type="button"
                        onClick={() => setSourceTab('bt')}
                        className={`flex cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-3.5 py-1.5 text-[length:var(--fs-label)] font-medium transition ${
                          sourceTab === 'bt'
                            ? 'accent-pill font-semibold'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <Magnet className="h-3.5 w-3.5" />
                        字幕组片源
                      </button>
                      <button
                        type="button"
                        onClick={() => setSourceTab('rules')}
                        className={`flex cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-3.5 py-1.5 text-[length:var(--fs-label)] font-medium transition ${
                          sourceTab === 'rules'
                            ? 'accent-pill font-semibold'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <Radio className="h-3.5 w-3.5" />
                        自定义在线源
                      </button>
                    </div>

                    {sourceTab === 'rules' && resolvingUrl ? (
                      <button
                        type="button"
                        onClick={handleCancelSniff}
                        className="ui-badge-warning flex cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-3.5 py-1.5 text-[length:var(--fs-label)] font-medium"
                      >
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        正在解析播放地址... 点击取消
                      </button>
                    ) : (
                      <span className="text-[length:var(--fs-label)] text-[var(--text-muted)]">
                        点击任意片源即可自动打开播放器观看，并自动加载弹幕
                      </span>
                    )}
                  </div>

                  {sourceTab === 'bt' ? (
                    <BtSourcePanel
                      episodes={detail.episodes}
                      filterEp={btFilterEp}
                      onSelectFilterEp={setBtFilterEp}
                      items={btItems}
                      errors={btErrors}
                      searching={btSearching}
                      hasSearched={btHasSearched}
                      queryText={btQueryText}
                      onQueryTextChange={setBtQueryText}
                      enabledSources={btEnabledSources}
                      onToggleSource={handleToggleBtSource}
                      onRunSearch={(kw, sources) =>
                        void runBtSearch(
                          kw,
                          sources,
                          detail.subject.name,
                          btFilterEp?.type === 0 ? btFilterEp.sort : null
                        )
                      }
                      startingItemId={startingBtItemId}
                      busy={isAnyPlaybackStarting}
                      onPlayItem={(item) => void handleManualPlayBtItem(item)}
                    />
                  ) : (
                    <div className="space-y-4">
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <div className="relative flex-1">
                          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                          <input
                            type="text"
                            value={sourceQuery}
                            onChange={(e) => setSourceQuery(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleSearchSources()
                            }}
                            placeholder="输入番剧名，在已启用的自定义在线源中搜索..."
                            className="ui-input w-full py-2 pr-3 pl-9 text-sm"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={searchingSources}
                          onClick={() => void handleSearchSources()}
                          className="accent-btn flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[var(--r-sm)] px-5 py-2 text-[length:var(--fs-label)]"
                        >
                          {searchingSources ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Search className="h-3.5 w-3.5" />
                          )}
                          搜索在线源
                        </button>
                      </div>

                      {sourceErrors.length > 0 && (
                        <div className="ui-badge-danger space-y-1 rounded-[var(--r-md)] px-4 py-3 text-xs">
                          {sourceErrors.map((err, i) => (
                            <div key={i}>{err}</div>
                          ))}
                        </div>
                      )}

                      {sourceResults.length > 0 && (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                          {sourceResults.map((item) => {
                            const active = activeSourceItem?.pageUrl === item.pageUrl
                            return (
                              <button
                                key={`${item.sourceId}-${item.pageUrl}`}
                                type="button"
                                onClick={() => void handleSelectSourceItem(item)}
                                className={`flex cursor-pointer items-center justify-between gap-2 rounded-[var(--r-md)] px-3.5 py-3 text-left transition ${
                                  active
                                    ? 'accent-pill'
                                    : 'glass-subtle'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
                                    {item.title}
                                  </div>
                                  <div className="mt-1 text-xs text-[var(--text-muted)]">
                                    {item.sourceName} · 优先级 {item.tier}
                                  </div>
                                </div>
                              </button>
                            )
                          })}
                        </div>
                      )}

                      {loadingDetail && (
                        <div className="flex items-center gap-2 py-4 text-sm text-[var(--text-muted)]">
                          <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-color)]" />
                          正在读取线路与剧集列表...
                        </div>
                      )}

                      {sourceDetail && sourceDetail.channels.length > 0 && (
                        <div className="space-y-3.5 border-t border-[var(--glass-border)] pt-4">
                          <div className="flex flex-wrap gap-2">
                            {sourceDetail.channels.map((ch, idx) => (
                              <button
                                key={ch.name + idx}
                                type="button"
                                onClick={() => setActiveChannelIdx(idx)}
                                className={`cursor-pointer rounded-[var(--r-sm)] px-3 py-1.5 text-[length:var(--fs-label)] font-medium transition ${
                                  activeChannelIdx === idx ? 'accent-btn' : 'ui-btn-secondary'
                                }`}
                              >
                                {ch.name} ({ch.episodes.length})
                              </button>
                            ))}
                          </div>

                          {activeChannel && (
                            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                              {activeChannel.episodes.map((epItem) => (
                                <button
                                  key={epItem.url}
                                  type="button"
                                  disabled={Boolean(resolvingUrl)}
                                  onClick={() => void handlePlayRuleEpisode(epItem)}
                                  className="glass-subtle flex min-w-0 cursor-pointer items-center gap-1.5 px-3 py-2 text-left text-[length:var(--fs-label)] font-medium text-[var(--text-primary)] hover:text-[var(--accent-text)] disabled:opacity-50"
                                  title={epItem.title}
                                >
                                  <Play className="h-3 w-3 shrink-0 fill-current" />
                                  <span className="truncate">{epItem.title}</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </GlassCard>
          </div>

          {/* 批量下载选源弹窗 */}
          {showBatchDownloadModal && selectedDownloadEpisodes.length > 0 && (
            <BatchDownloadModal
              subject={detail.subject}
              selectedEpisodes={selectedDownloadEpisodes}
              initialBtItems={btItems}
              onMergeBtItems={handleMergeBtItems}
              onClose={() => setShowBatchDownloadModal(false)}
              onStarted={(startedCount) => {
                setShowBatchDownloadModal(false)
                setDownloadSelectMode(false)
                setSelectedDownloadEpIds(new Set())
                lastClickedEpIndexRef.current = null
                pushToast(
                  `已将 ${startedCount} 集加入后台批量下载队列`,
                  'success'
                )
              }}
            />
          )}
        </>
      )}
    </div>
  )
}
