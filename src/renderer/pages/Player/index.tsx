import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import Hls from 'hls.js'
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  FastForward,
  FolderOpen,
  Layers,
  ListVideo,
  Loader2,
  Maximize,
  MessageSquare,
  MessageSquareOff,
  Minimize,
  Minimize2,
  Minus,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  PictureInPicture2,
  Play,
  Ratio,
  RefreshCw,
  Send,
  SkipBack,
  SkipForward,
  Square,
  Subtitles,
  Upload,
  Volume2,
  VolumeX,
  X
} from 'lucide-react'
import {
  DanmakuCanvas,
  type LiveDanmakuEvent
} from '@renderer/components/DanmakuCanvas'
import {
  PlayerSideDrawer,
  type PlayerDrawerTab
} from '@renderer/pages/Player/PlayerSideDrawer'
import { findEpisodeFile } from '@shared/utils/bt-files'
import { formatUserError } from '@shared/utils/error-message'
import {
  isSameSubgroup,
  mergeBtResourceItems,
  pickBestBtResourceForEpisode
} from '@shared/utils/bt-episode-matcher'
import {
  createSubtitleTrackUrl,
  type ParsedSubtitleTrack
} from '@renderer/pages/Player/subtitle-utils'
import { useAppStore } from '@renderer/stores/useAppStore'
import {
  usePlayerStore,
  type DanmakuSettings
} from '@renderer/stores/usePlayerStore'
import type {
  BtResourceItem,
  BtStreamStatus,
  DanmakuItem,
  DandanEpisodeMatch,
  PlayerMediaTarget,
  PlayerPlaylistItem
} from '@shared/types'

type AspectMode = 'fit' | 'fill' | '16:9' | '4:3'
type SubtitleSize = 'sm' | 'md' | 'lg'
type ActivePopover = 'speed' | 'subtitle' | null

const ASPECT_CYCLE: AspectMode[] = ['fit', 'fill', '16:9', '4:3']
const ASPECT_LABELS: Record<AspectMode, string> = {
  fit: '适应画面',
  fill: '铺满裁剪',
  '16:9': '强制 16:9',
  '4:3': '强制 4:3'
}
const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3]
const PARSE_FAILED = '无法解析当前视频，请尝试更换片源'

function releaseBtSession(sessionId: string): void {
  if (usePlayerStore.getState().mediaTarget?.btSessionId === sessionId) return
  void window.api.anime.stopBtStream(false, sessionId).catch(() => {})
}

function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '0 KB/s'
  if (bytesPerSec >= 1024 * 1024) {
    return `${(bytesPerSec / (1024 * 1024)).toFixed(2)} MB/s`
  }
  return `${Math.max(1, Math.round(bytesPerSec / 1024))} KB/s`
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

function formatClock(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  )
}

export function PlayerPage() {
  const queryClient = useQueryClient()
  const pushToast = useAppStore((s) => s.pushToast)
  const danmakuConfig = useAppStore((s) => s.danmaku)
  const updateDanmaku = useAppStore((s) => s.updateDanmaku)
  const openSettingsTab = useAppStore((s) => s.openSettingsTab)
  const mediaTarget = usePlayerStore((s) => s.mediaTarget)
  const playKey = usePlayerStore((s) => s.playKey)
  const isOpen = usePlayerStore((s) => s.isOpen)
  const openInPlayer = usePlayerStore((s) => s.openInPlayer)
  const updateMediaTarget = usePlayerStore((s) => s.updateMediaTarget)
  const minimizePlayer = usePlayerStore((s) => s.minimizePlayer)
  const closePlayer = usePlayerStore((s) => s.closePlayer)
  const danmakuTimeOffsetSec = usePlayerStore((s) => s.danmakuTimeOffsetSec)
  const setDanmakuTimeOffsetSec = usePlayerStore((s) => s.setDanmakuTimeOffsetSec)

  const danmakuSettings = useMemo<DanmakuSettings>(
    () => ({
      enabled: danmakuConfig.enabled,
      opacity: danmakuConfig.opacity,
      fontSize: danmakuConfig.fontSize,
      speed: danmakuConfig.speed,
      areaRatio: danmakuConfig.areaRatio,
      timeOffsetSec: danmakuTimeOffsetSec,
      showScroll: danmakuConfig.showScroll,
      showTop: danmakuConfig.showTop,
      showBottom: danmakuConfig.showBottom,
      blockRulesText: danmakuConfig.blockRulesText
    }),
    [danmakuConfig, danmakuTimeOffsetSec]
  )

  const updateDanmakuSettings = useCallback(
    (patch: Partial<DanmakuSettings>) => {
      if (typeof patch.timeOffsetSec === 'number') {
        setDanmakuTimeOffsetSec(patch.timeOffsetSec)
      }
      const { timeOffsetSec: _offset, ...persistentPatch } = patch
      if (Object.keys(persistentPatch).length > 0) {
        void updateDanmaku(persistentPatch)
      }
    },
    [setDanmakuTimeOffsetSec, updateDanmaku]
  )

  const handleOpenDanmakuSettings = useCallback(async () => {
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {})
    }
    minimizePlayer()
    openSettingsTab('danmaku')
  }, [minimizePlayer, openSettingsTab])

  const mediaTargetRef = useRef(mediaTarget)
  mediaTargetRef.current = mediaTarget

  const containerRef = useRef<HTMLDivElement | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const progressBarRef = useRef<HTMLDivElement | null>(null)
  const subtitleFileInputRef = useRef<HTMLInputElement | null>(null)
  const hlsRef = useRef<Hls | null>(null)
  const lastSavedAtRef = useRef<number>(0)
  const hasSeekedInitialRef = useRef<boolean>(false)
  const mpvTransfer = useRef<{
    playKey: number
    requestId: string
    active: boolean
    position: number
    duration: number
  } | null>(null)
  const hudHideTimerRef = useRef<number | null>(null)
  const osdTimerRef = useRef<number | null>(null)
  const clickTimerRef = useRef<number | null>(null)

  // 长按右方向键 2x 快进状态
  const rightHoldTimerRef = useRef<number | null>(null)
  const rightHoldTriggeredRef = useRef(false)
  const savedRateBeforeHoldRef = useRef(1)

  // 窗口与全屏状态
  const [isMaximized, setIsMaximized] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [clockText, setClockText] = useState(() => formatClock(new Date()))

  // 播放核心状态
  const [streamError, setStreamError] = useState<string | null>(null)
  const [mpvState, setMpvState] = useState<'playing' | 'stopped' | null>(null)
  const [streamReady, setStreamReady] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)
  const [isBuffering, setIsBuffering] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [bufferedEnd, setBufferedEnd] = useState(0)
  const [volume, setVolume] = useState(1)
  const [muted, setMuted] = useState(false)
  const [playbackRate, setPlaybackRate] = useState(1)
  const [holdSpeedActive, setHoldSpeedActive] = useState(false)
  const [aspectMode, setAspectMode] = useState<AspectMode>('fit')

  // 进度条拖拽与悬停时间预览
  const [isSeeking, setIsSeeking] = useState(false)
  const [seekPreviewSec, setSeekPreviewSec] = useState(0)
  const [hoverTimeSec, setHoverTimeSec] = useState<number | null>(null)
  const [hoverPercent, setHoverPercent] = useState(0)

  // HUD 显隐、弹出菜单、OSD 浮标
  const [hudVisible, setHudVisible] = useState(true)
  const [isHoveringHud, setIsHoveringHud] = useState(false)
  const [activePopover, setActivePopover] = useState<ActivePopover>(null)
  const [osdMessage, setOsdMessage] = useState<string | null>(null)

  // 右侧抽屉
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [drawerTab, setDrawerTab] = useState<PlayerDrawerTab>('episodes')
  const [switchingPlaylistIndex, setSwitchingPlaylistIndex] = useState<number | null>(null)
  const [switchingSourceId, setSwitchingSourceId] = useState<string | null>(null)
  // 切集和换源共享版本号，旧搜索结果也不能再启动 BT 会话。
  const switchVersion = useRef(0)
  const beginSwitch = useCallback(() => {
    const version = ++switchVersion.current
    const key = usePlayerStore.getState().playKey
    setSwitchingPlaylistIndex(null)
    setSwitchingSourceId(null)
    return () => version === switchVersion.current && key === usePlayerStore.getState().playKey
  }, [])

  // 弹幕状态
  const danmakuVersion = useRef(0)
  const [danmakuItems, setDanmakuItems] = useState<DanmakuItem[]>([])
  const [danmakuMatches, setDanmakuMatches] = useState<DandanEpisodeMatch[]>([])
  const [selectedDanmakuEpId, setSelectedDanmakuEpId] = useState<number | null>(null)
  const [danmakuSearchText, setDanmakuSearchText] = useState('')
  const [danmakuLoading, setDanmakuLoading] = useState(false)
  const [danmakuFromCache, setDanmakuFromCache] = useState(false)
  const [danmakuInput, setDanmakuInput] = useState('')
  const [isDanmakuInputFocused, setIsDanmakuInputFocused] = useState(false)
  const [liveDanmaku, setLiveDanmaku] = useState<LiveDanmakuEvent | null>(null)

  // 外挂字幕状态
  const [subtitleTrack, setSubtitleTrack] = useState<ParsedSubtitleTrack | null>(null)
  const [subtitleEnabled, setSubtitleEnabled] = useState(true)
  const [subtitleSize, setSubtitleSize] = useState<SubtitleSize>('md')

  // 本地观看完成状态
  const [markedWatched, setMarkedWatched] = useState(false)

  // 内置 BT 边下边播状态
  const [btStatus, setBtStatus] = useState<BtStreamStatus>({
    active: false,
    sessionId: null,
    state: 'idle',
    fileName: null,
    fileIndex: -1,
    fileSize: 0,
    downloadedBytes: 0,
    downloadSpeedBytesPerSec: 0,
    uploadSpeedBytesPerSec: 0,
    peers: 0,
    progress: 0,
    cacheDir: null,
    magnetUrl: null,
    files: []
  })

  const showOsd = useCallback((msg: string) => {
    setOsdMessage(msg)
    if (osdTimerRef.current) window.clearTimeout(osdTimerRef.current)
    osdTimerRef.current = window.setTimeout(() => {
      setOsdMessage(null)
    }, 1500)
  }, [])

  // 窗口最大化监听
  useEffect(() => {
    void window.api.window.isMaximized().then(setIsMaximized)
    return window.api.window.onMaximizedChange(setIsMaximized)
  }, [])

  // 全屏状态监听
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement))
    }
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  // 顶栏时钟（每 30 秒刷新）
  useEffect(() => {
    const id = window.setInterval(() => setClockText(formatClock(new Date())), 30000)
    return () => window.clearInterval(id)
  }, [])

  // 3 秒无操作自动隐藏 HUD
  const bumpHudActivity = useCallback(() => {
    setHudVisible(true)
    if (hudHideTimerRef.current) {
      window.clearTimeout(hudHideTimerRef.current)
    }
    hudHideTimerRef.current = window.setTimeout(() => {
      setHudVisible(false)
    }, 3000)
  }, [])

  useEffect(() => {
    bumpHudActivity()
    return () => {
      if (hudHideTimerRef.current) window.clearTimeout(hudHideTimerRef.current)
      if (osdTimerRef.current) window.clearTimeout(osdTimerRef.current)
      if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current)
    }
  }, [bumpHudActivity])

  const effectiveHudVisible =
    hudVisible ||
    !isPlaying ||
    isSeeking ||
    isHoveringHud ||
    isDanmakuInputFocused ||
    activePopover !== null ||
    Boolean(streamError || mpvState) ||
    !mediaTarget

  // 只接收本次播放的进度，避免切集后旧窗口的退出事件覆盖新状态。
  useEffect(() => {
    return window.api.player.onMpvStatusChanged((status) => {
      const transfer = mpvTransfer.current
      if (
        transfer &&
        transfer.requestId === status.requestId &&
        transfer.playKey === usePlayerStore.getState().playKey
      ) {
        transfer.active = status.running
        if (status.durationSec > 0) {
          transfer.position = status.positionSec
          transfer.duration = status.durationSec
          setCurrentTime(transfer.position)
          setDuration(transfer.duration)
        }
        if (status.error) {
          setMpvState(null)
          setStreamError(PARSE_FAILED)
        } else {
          setMpvState(status.running ? 'playing' : 'stopped')
        }
        if (!status.running && transfer.duration > 0) {
          const video = videoRef.current
          if (video && !video.error && Number.isFinite(video.duration)) {
            video.currentTime = Math.min(transfer.position, video.duration)
          }
        }
      }
      if (!status.running) {
        void queryClient.invalidateQueries({ queryKey: ['anime', 'history'] })
        void queryClient.invalidateQueries({ queryKey: ['dashboard', 'summary'] })
      }
    })
  }, [queryClient])

  // 监听在线片源缓冲状态推送
  useEffect(() => {
    if (typeof window.api?.anime?.getBtStreamStatus !== 'function') return
    void window.api.anime.getBtStreamStatus().then(setBtStatus)
    const unsubscribe = window.api.anime.onBtStatusChanged((status) => {
      setBtStatus(status)
    })
    return unsubscribe
  }, [])

  // 释放外挂字幕 Blob URL
  useEffect(() => {
    return () => {
      if (subtitleTrack?.url) {
        URL.revokeObjectURL(subtitleTrack.url)
      }
    }
  }, [subtitleTrack])

  // 切换视频时清理旧字幕与同步已看标记
  useEffect(() => {
    setSubtitleTrack((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url)
      return null
    })
    setSwitchingPlaylistIndex(null)
    setSwitchingSourceId(null)
    const curTarget = mediaTargetRef.current
    const curEpItem =
      curTarget?.playlist &&
      typeof curTarget.activePlaylistIndex === 'number' &&
      curTarget.activePlaylistIndex >= 0
        ? curTarget.playlist[curTarget.activePlaylistIndex]
        : undefined
    setMarkedWatched(Boolean(curEpItem?.watched))
    setCurrentTime(0)
    setDuration(0)
    setBufferedEnd(0)
    setIsPlaying(false)
    setIsBuffering(false)
  }, [playKey])

  // 控制 video 原生 textTrack 显隐
  useEffect(() => {
    const video = videoRef.current
    if (!video || !subtitleTrack) return
    const syncTrackMode = () => {
      for (let i = 0; i < video.textTracks.length; i++) {
        video.textTracks[i].mode = subtitleEnabled ? 'showing' : 'hidden'
      }
    }
    syncTrackMode()
    const id = window.setTimeout(syncTrackMode, 150)
    return () => window.clearTimeout(id)
  }, [subtitleTrack, subtitleEnabled, playKey])

  // 节流保存本地观看进度（每 10 秒，或切集/暂停/关闭时立即写入）
  const persistProgress = useCallback(
    async (
      force = false,
      override?: {
        positionSec?: number
        durationSec?: number
        target?: PlayerMediaTarget | null
      }
    ) => {
      // MPV 接管后，暂停、切集、卸载和关闭都不能再写回内置播放器的旧断点。
      if (mpvTransfer.current?.playKey === playKey) return
      const target = override?.target ?? mediaTargetRef.current
      if (!target?.bangumiSubjectId || !target?.episodeId) return
      const video = videoRef.current
      if (!override && (!video || !hasSeekedInitialRef.current)) return

      const pos =
        typeof override?.positionSec === 'number'
          ? override.positionSec
          : video?.currentTime || 0
      const dur =
        typeof override?.durationSec === 'number'
          ? override.durationSec
          : video?.duration || 0
      if (!Number.isFinite(dur) || dur <= 0) return

      const now = Date.now()
      if (!force && now - lastSavedAtRef.current < 10000) return
      lastSavedAtRef.current = now

      try {
        const { history } = await window.api.player.saveWatchProgress({
          bangumiSubjectId: target.bangumiSubjectId,
          episodeId: target.episodeId,
          episodeSort: target.episodeSort ?? null,
          lastSourceId: target.sourceId ?? null,
          lastChannel: target.channelName ?? null,
          positionSec: pos,
          durationSec: dur
        })

        void queryClient.invalidateQueries({ queryKey: ['anime', 'history'] })
        void queryClient.invalidateQueries({ queryKey: ['dashboard', 'summary'] })

        const latest = mediaTargetRef.current
        if (
          latest?.episodeId !== target.episodeId ||
          latest.bangumiSubjectId !== target.bangumiSubjectId
        ) return
        if (history.completed) setMarkedWatched(true)
        if (
          latest.playlist &&
          typeof latest.activePlaylistIndex === 'number' &&
          latest.activePlaylistIndex >= 0
        ) {
          const curItem = latest.playlist[latest.activePlaylistIndex]
          if (curItem && history.completed && !curItem.watched) {
            const nextList = latest.playlist.map((ep, i) =>
              i === latest.activePlaylistIndex
                ? { ...ep, watched: true, savedPositionSec: pos, savedDurationSec: dur }
                : ep
            )
            updateMediaTarget({ playlist: nextList })
          }
        }
      } catch {
        // 静默忽略单次写入错误
      }
    },
    [playKey, queryClient, updateMediaTarget]
  )

  // 加载视频流
  const mediaUrl = mediaTarget?.url
  useEffect(() => {
    const video = videoRef.current
    const target = mediaTargetRef.current
    if (!video || !target?.url) return

    const isHls = target.isHls ?? /\.m3u8(\?|#|$)/i.test(target.url)
    const localPlaylist = isHls && target.url.startsWith('local-media://')
      ? new URL(target.url)
      : null
    let disposed = false
    // HLS 和 video 可能先后报告同一次故障，只处理第一个致命错误。
    let failureHandled = false
    const tryExternal = () => {
      if (usePlayerStore.getState().playKey !== playKey) return
      setIsBuffering(false)
      if (
        // 直接交给 mpv 读取本地清单会绕过媒体库对每个分片的目录检查。
        localPlaylist ||
        !useAppStore.getState().tools.mpvPath.trim() ||
        (!target.localFilePath && !/^https?:\/\//i.test(target.url))
      ) {
        setStreamError(PARSE_FAILED)
        return
      }

      const transfer = {
        playKey,
        requestId: crypto.randomUUID(),
        active: true,
        position: hasSeekedInitialRef.current ? video.currentTime : target.startPositionSec ?? 0,
        duration: 0
      }
      mpvTransfer.current = transfer
      video.pause()
      setStreamReady(false)
      setStreamError(null)
      void window.api.player.launchMpv({
        requestId: transfer.requestId,
        urlOrPath: target.localFilePath || target.url,
        title: target.episodeTitle ? `${target.title} - ${target.episodeTitle}` : target.title,
        startPositionSec: transfer.position,
        headers: target.headers,
        bangumiSubjectId: target.bangumiSubjectId,
        episodeId: target.episodeId,
        episodeSort: target.episodeSort,
        sourceId: target.sourceId,
        channelName: target.channelName
      }).catch(() => {
        if (
          disposed ||
          mpvTransfer.current !== transfer ||
          usePlayerStore.getState().playKey !== playKey
        ) return
        mpvTransfer.current = null
        setStreamError(PARSE_FAILED)
      })
    }
    setMpvState(null)
    setStreamError(null)
    setStreamReady(false)
    setIsBuffering(true)
    hasSeekedInitialRef.current = false
    lastSavedAtRef.current = 0

    const startPlayback = async () => {
      if (target.headers && /^https?:\/\//i.test(target.url)) {
        await window.api.player.setStreamHeaders(target.url, target.headers)
      } else {
        await window.api.player.clearStreamHeaders()
      }

      if (disposed) return

      if (hlsRef.current) {
        hlsRef.current.destroy()
        hlsRef.current = null
      }

      const seekToStart = () => {
        if (disposed || failureHandled || hasSeekedInitialRef.current) return
        let initialPos = 0
        if (
          typeof target.startPositionSec === 'number' &&
          target.startPositionSec > 2 &&
          video.duration &&
          target.startPositionSec < video.duration - 5
        ) {
          video.currentTime = target.startPositionSec
          initialPos = target.startPositionSec
        }
        hasSeekedInitialRef.current = true
        video.volume = volume
        video.muted = muted
        video.playbackRate = playbackRate
        const validDur = Number.isFinite(video.duration) ? video.duration : 0
        setDuration(validDur)
        setStreamReady(true)
        setIsBuffering(false)
        if (validDur > 0) {
          void persistProgress(true, {
            positionSec: initialPos,
            durationSec: validDur,
            target
          })
        }
        void video.play().catch(() => {
          // 忽略自动播放策略限制
        })
      }

      // HLS 清单解析完时 video.duration 仍可能为空，等媒体元数据就绪再续播。
      video.onloadedmetadata = seekToStart
      video.onerror = () => {
        if (disposed || failureHandled || !video.error) return
        failureHandled = true
        const { code, message } = video.error
        if (code === MediaError.MEDIA_ERR_ABORTED) return
        if (code === MediaError.MEDIA_ERR_NETWORK || /network|ERR_HTTP|ERR_CONNECTION/i.test(message)) {
          setIsBuffering(false)
          setStreamError('视频加载失败，请检查网络或更换片源。')
        } else if (code === MediaError.MEDIA_ERR_DECODE || code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED) {
          tryExternal()
        }
      }
      if (isHls && Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          backBufferLength: 60,
          xhrSetup: localPlaylist ? (_xhr, url) => {
            const part = new URL(url)
            if (part.protocol !== localPlaylist.protocol || part.host !== localPlaylist.host) {
              throw new Error('分片地址超出已授权的本地媒体目录')
            }
          } : undefined
        })
        hlsRef.current = hls
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal || disposed || failureHandled) return
          failureHandled = true
          if (
            data.type === Hls.ErrorTypes.MEDIA_ERROR ||
            data.details === Hls.ErrorDetails.MANIFEST_INCOMPATIBLE_CODECS_ERROR
          ) {
            tryExternal()
          } else {
            setIsBuffering(false)
            setStreamError('当前线路加载失败，请检查网络或更换片源。')
          }
        })
        hls.loadSource(target.url)
        hls.attachMedia(video)
      } else {
        video.src = target.url
        video.load()
      }
    }

    void startPlayback()

    return () => {
      disposed = true
      const transfer = mpvTransfer.current
      // 最小化仍保留当前目标。改播非 BT 视频时等 mpv 交还旧流，显式关闭由关闭流程处理。
      const next = usePlayerStore.getState().mediaTarget
      const sessionId = target.btSessionId
      const stopPrevious = async () => {
        if (transfer?.playKey === playKey && transfer.active) {
          await window.api.player.stopMpv(transfer.requestId)
        }
        if (sessionId && next && !next.btSessionId) releaseBtSession(sessionId)
      }
      void stopPrevious().catch(() => {})
      if (hasSeekedInitialRef.current && video.duration > 0) {
        void persistProgress(true, {
          positionSec: video.currentTime || 0,
          durationSec: video.duration,
          target
        })
      }
      hasSeekedInitialRef.current = false
      if (hlsRef.current) {
        hlsRef.current.destroy()
        hlsRef.current = null
      }
      video.onloadedmetadata = null
      video.onerror = null
      video.pause()
      video.removeAttribute('src')
      video.load()
      void window.api.player.clearStreamHeaders()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaUrl, playKey, persistProgress])

  // 应用窗口关闭前兜底保存观看进度
  useEffect(() => {
    const onBeforeUnload = () => {
      void persistProgress(true)
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [persistProgress])

  // 同步倍速与音量
  useEffect(() => {
    if (videoRef.current && !holdSpeedActive) {
      videoRef.current.playbackRate = playbackRate
    }
  }, [playbackRate, holdSpeedActive])

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = volume
      videoRef.current.muted = muted
    }
  }, [volume, muted])

  // 搜索、自动匹配和手动选集共用序号。切换播放目标后立即丢弃旧响应。
  const beginDanmakuRequest = useCallback(() => {
    const version = ++danmakuVersion.current
    setDanmakuLoading(true)
    return () => version === danmakuVersion.current && playKey === usePlayerStore.getState().playKey
  }, [playKey])

  const loadDanmakuForEpisode = useCallback(
    async (episodeId: number, forceRefresh = false) => {
      const current = beginDanmakuRequest()
      try {
        const res = await window.api.player.getDanmakuComments(episodeId, forceRefresh)
        if (!current()) return
        setSelectedDanmakuEpId(episodeId)
        setDanmakuItems(res.items)
        setDanmakuFromCache(res.fromCache)
        if (forceRefresh) {
          pushToast(`已刷新 ${res.count} 条弹幕`, 'success')
        }
      } catch (err) {
        if (!current()) return
        pushToast(
          formatUserError(err, '获取弹幕失败，请检查网络连接', '获取弹幕失败'),
          'error'
        )
      } finally {
        if (current()) setDanmakuLoading(false)
      }
    },
    [beginDanmakuRequest, pushToast]
  )

  const searchDanmaku = useCallback(
    async (animeName: string, episodeHint?: string, autoSelectFirst = false) => {
      const q = animeName.trim()
      if (!q) return
      const current = beginDanmakuRequest()
      try {
        const matches = await window.api.player.searchDanmakuEpisodes(q, episodeHint)
        if (!current()) return
        setDanmakuMatches(matches)
        if (autoSelectFirst && matches.length > 0) {
          await loadDanmakuForEpisode(matches[0].episodeId)
        }
      } catch (err) {
        if (current() && !autoSelectFirst) {
          pushToast(
            formatUserError(err, '搜索弹幕失败，请检查网络连接', '搜索弹幕失败'),
            'error'
          )
        }
      } finally {
        if (current()) setDanmakuLoading(false)
      }
    },
    [beginDanmakuRequest, loadDanmakuForEpisode, pushToast]
  )

  // 当切换视频时自动匹配弹幕
  useEffect(() => {
    setDanmakuItems([])
    setDanmakuMatches([])
    setSelectedDanmakuEpId(null)
    setDanmakuLoading(false)
    setDanmakuFromCache(false)
    setLiveDanmaku(null)
    setDanmakuSearchText(mediaTarget?.title ?? '')
    if (mediaTarget?.title && useAppStore.getState().danmaku.autoMatch) {
      const epHint =
        typeof mediaTarget.episodeSort === 'number'
          ? String(mediaTarget.episodeSort)
          : mediaTarget.episodeTitle
      void searchDanmaku(mediaTarget.title, epHint, true)
    }
    return () => { danmakuVersion.current++ }
  }, [mediaTarget?.title, mediaTarget?.episodeSort, mediaTarget?.episodeTitle, searchDanmaku])

  // 播放列表上下文
  const playlist = useMemo(() => mediaTarget?.playlist || [], [mediaTarget?.playlist])
  const activePlaylistIndex = mediaTarget?.activePlaylistIndex ?? -1
  const hasPrevEpisode = playlist.length > 1 && activePlaylistIndex > 0
  const hasNextEpisode =
    playlist.length > 1 &&
    activePlaylistIndex >= 0 &&
    activePlaylistIndex < playlist.length - 1

  // 缓存换源面板新搜到的片源，供后续选集切集直接复用
  const handleCacheBtResources = useCallback(
    (incoming: BtResourceItem[]) => {
      const target = mediaTargetRef.current
      if (!target || incoming.length === 0) return
      const merged = mergeBtResourceItems(target.btSourceContext?.cachedItems, incoming)
      updateMediaTarget({
        btSourceContext: {
          keyword: target.btSourceContext?.keyword || target.title,
          ...target.btSourceContext,
          cachedItems: merged
        }
      })
    },
    [updateMediaTarget]
  )

  // 切换选集
  const handleSelectPlaylistItem = useCallback(
    async (index: number) => {
      if (!mediaTarget || index < 0 || index >= playlist.length) return
      if (index === activePlaylistIndex) return
      const item: PlayerPlaylistItem = playlist[index]
      const current = beginSwitch()
      setSwitchingPlaylistIndex(index)
      void persistProgress(true)

      // 记录当前集最新观看位置到分集列表，方便切回来时继续看
      const transfer = mpvTransfer.current
      const external = transfer?.playKey === playKey ? transfer : null
      const curPos = external ? external.position : videoRef.current?.currentTime || 0
      const curDur = external ? external.duration : videoRef.current?.duration || 0
      const updatedPlaylist =
        activePlaylistIndex >= 0 && Number.isFinite(curDur) && curDur > 0
          ? playlist.map((ep, i) =>
              i === activePlaylistIndex
                ? {
                    ...ep,
                    savedPositionSec: curPos,
                    savedDurationSec: curDur
                  }
                : ep
            )
          : playlist

      const resumeSec =
        typeof item.savedPositionSec === 'number' &&
        item.savedPositionSec > 2 &&
        (!item.savedDurationSec || item.savedPositionSec < item.savedDurationSec - 5)
          ? item.savedPositionSec
          : 0

      try {
        // 情况 A：同种子包内的多集文件
        if (typeof item.btFileIndex === 'number') {
          const res = await window.api.anime.selectBtStreamFile(item.btFileIndex)
          if (!current()) return
          openInPlayer({
            ...mediaTarget,
            episodeTitle: item.episodeTitle || res.fileName,
            episodeId: item.episodeId,
            episodeSort: item.episodeSort ?? undefined,
            url: res.streamUrl,
            btFileName: res.fileName,
            startPositionSec: resumeSec,
            playlist: updatedPlaylist,
            activePlaylistIndex: index
          })
          showOsd(`正在播放：${item.episodeTitle || res.fileName}`)
          return
        }

        // 情况 B：已知直链 / 本地视频
        if (item.url) {
          openInPlayer({
            ...mediaTarget,
            title: item.title || mediaTarget.title,
            episodeTitle: item.episodeTitle,
            url: item.url,
            localFilePath: item.localFilePath,
            isHls: item.isHls,
            headers: item.headers,
            bangumiSubjectId: item.bangumiSubjectId ?? mediaTarget.bangumiSubjectId,
            episodeId: item.episodeId,
            episodeSort: item.episodeSort,
            sourceId: item.sourceId ?? mediaTarget.sourceId,
            channelName: item.channelName ?? mediaTarget.channelName,
            startPositionSec: resumeSec,
            btSessionId: undefined,
            btMagnetUrl: undefined,
            btCacheDir: undefined,
            btFileName: undefined,
            playlist: updatedPlaylist,
            activePlaylistIndex: index
          })
          showOsd(`正在播放：${item.episodeTitle || item.title}`)
          return
        }

        // 情况 C：自定义在线源剧集，需要动态解析播放地址
        if (item.sourceId && item.sourcePageUrl) {
          pushToast(`正在准备 ${item.episodeTitle || item.title}...`, 'info')
          const resolved = await window.api.anime.resolveStream(
            item.sourceId,
            item.sourcePageUrl
          )
          if (!current()) return
          openInPlayer({
            ...mediaTarget,
            title: item.title || mediaTarget.title,
            episodeTitle: item.episodeTitle,
            url: resolved.url,
            isHls: resolved.isHls,
            headers: resolved.headers,
            bangumiSubjectId: item.bangumiSubjectId ?? mediaTarget.bangumiSubjectId,
            episodeId: item.episodeId,
            episodeSort: item.episodeSort,
            sourceId: item.sourceId,
            channelName: item.channelName ?? mediaTarget.channelName,
            startPositionSec: resumeSec,
            btSessionId: undefined,
            btMagnetUrl: undefined,
            btCacheDir: undefined,
            btFileName: undefined,
            playlist: updatedPlaylist,
            activePlaylistIndex: index
          })
          return
        }

        // 情况 D：在线追番字幕组片源（自动匹配当前字幕组与目标集数）
        if (item.btAutoResolve) {
          const targetSort = typeof item.episodeSort === 'number' ? item.episodeSort : null
          const epLabel = item.episodeTitle || (targetSort !== null ? `第 ${targetSort} 集` : item.title)

          // 优先 1：如果当前已经打开的是合集包且里面正好包含目标集，直接秒切内部文件
          if (btStatus.active && btStatus.sessionId === mediaTarget.btSessionId && targetSort !== null) {
            const btVideoFiles = btStatus.files.filter((f) => f.isVideo)
            if (btVideoFiles.length > 1) {
              const inPackFile = findEpisodeFile(btVideoFiles, targetSort)
              if (inPackFile) {
                const res = await window.api.anime.selectBtStreamFile(inPackFile.index)
                if (!current()) return
                openInPlayer({
                  ...mediaTarget,
                  episodeTitle: epLabel,
                  episodeId: item.episodeId,
                  episodeSort: targetSort,
                  url: res.streamUrl,
                  btFileName: res.fileName,
                  startPositionSec: resumeSec,
                  playlist: updatedPlaylist,
                  activePlaylistIndex: index
                })
                showOsd(`正在播放：${epLabel}`)
                return
              }
            }
          }

          // 优先 2：从已缓存的同番片源池按当前字幕组偏好挑选
          const ctx = mediaTarget.btSourceContext
          const prefs = {
            subgroup: ctx?.preferredSubgroup ?? mediaTarget.channelName ?? null,
            resolution: ctx?.preferredResolution ?? null,
            subtitleLang: ctx?.preferredSubtitleLang ?? null,
            formatHint: ctx?.preferredFormatHint
          }

          let mergedCache = ctx?.cachedItems ?? []
          let picked = pickBestBtResourceForEpisode(mergedCache, targetSort, prefs)

          // 优先 3：缓存里没命中目标集时，自动在线补搜一次
          if (!picked) {
            const baseKw = (ctx?.keyword || mediaTarget.title || '').trim()
            if (baseKw) {
              pushToast(`正在为「${epLabel}」查找可用片源...`, 'info')
              const epStr =
                targetSort !== null
                  ? targetSort < 10
                    ? `0${targetSort}`
                    : String(targetSort)
                  : ''
              const searchKw =
                mergedCache.length > 0 && epStr ? `${baseKw} ${epStr}` : baseKw
              const searchAltKw =
                ctx?.altKeyword && mergedCache.length > 0 && epStr
                  ? `${ctx.altKeyword} ${epStr}`
                  : ctx?.altKeyword

              const searchRes = await window.api.anime.searchBtResources({
                keyword: searchKw,
                altKeyword: searchAltKw,
                episodeSort: targetSort
              })
              if (!current()) return
              if (searchRes.items.length > 0) {
                mergedCache = mergeBtResourceItems(mergedCache, searchRes.items)
                updateMediaTarget({
                  btSourceContext: {
                    keyword: baseKw,
                    ...ctx,
                    cachedItems: mergedCache
                  }
                })
                picked = pickBestBtResourceForEpisode(mergedCache, targetSort, prefs)
              }
            }
          }

          if (!picked) {
            pushToast(
              `暂未找到「${epLabel}」的可用片源，可在右侧「换源」中手动搜索`,
              'info'
            )
            if (!drawerOpen) {
              setDrawerTab('sources')
              setDrawerOpen(true)
            }
            return
          }

          const targetUrl = picked.torrentUrl || picked.magnetUrl
          if (!targetUrl) {
            pushToast('找到的片源缺少有效地址，请尝试在「换源」中挑选其他片源', 'error')
            return
          }

          const res = await window.api.anime.startBtStream({
            magnetOrTorrentUrl: targetUrl,
            title: picked.title,
            preferredEpisodeSort: targetSort ?? picked.episodeSort ?? null
          })

          if (!current()) return releaseBtSession(res.sessionId)
          const usedChannel = picked.subgroup ?? picked.sourceName
          const switchedSubgroup =
            Boolean(prefs.subgroup) && !isSameSubgroup(picked.subgroup, prefs.subgroup)

          openInPlayer({
            ...mediaTarget,
            title: item.title || mediaTarget.title,
            episodeTitle: epLabel,
            url: res.streamUrl,
            isHls: false,
            bangumiSubjectId: item.bangumiSubjectId ?? mediaTarget.bangumiSubjectId,
            episodeId: item.episodeId,
            episodeSort: targetSort ?? picked.episodeSort ?? undefined,
            sourceId: `bt:${picked.sourceId}`,
            channelName: usedChannel,
            startPositionSec: resumeSec,
            btSessionId: res.sessionId,
            btMagnetUrl: res.magnetUrl ?? picked.magnetUrl,
            btCacheDir: res.cacheDir,
            btFileName: res.fileName,
            playlist: updatedPlaylist,
            activePlaylistIndex: index,
            btSourceContext: {
              keyword: ctx?.keyword || mediaTarget.title,
              ...ctx,
              cachedItems: mergedCache
            }
          })

          if (switchedSubgroup) {
            pushToast(
              `当前字幕组暂无本集，已自动切换至「${usedChannel}」播放`,
              'info'
            )
          } else {
            showOsd(`正在播放：${epLabel}`)
          }
        }
      } catch (err) {
        if (!current()) return
        pushToast(
          formatUserError(err, '切换剧集失败，请稍后重试', '切换剧集失败'),
          'error'
        )
      } finally {
        if (current()) setSwitchingPlaylistIndex(null)
      }
    },
    [
      mediaTarget,
      playlist,
      playKey,
      beginSwitch,
      activePlaylistIndex,
      persistProgress,
      openInPlayer,
      updateMediaTarget,
      showOsd,
      btStatus.active,
      btStatus.files,
      btStatus.sessionId,
      drawerOpen,
      pushToast
    ]
  )

  // 播放器内直接换源（同集保留当前观看进度，并记住新的字幕组偏好）
  const handleSwitchBtSource = useCallback(
    async (item: BtResourceItem) => {
      const targetUrl = item.torrentUrl || item.magnetUrl
      if (!targetUrl) {
        pushToast('该片源缺少有效地址', 'error')
        return
      }
      const transfer = mpvTransfer.current
      const resumePos = transfer?.playKey === playKey
        ? transfer.position
        : videoRef.current?.currentTime || 0
      const current = beginSwitch()
      setSwitchingSourceId(item.id)
      try {
        // 原始种子内的文件索引只对当前引擎有效，换源后重新生成。
        const existingPlaylist = mediaTarget?.playlist?.some((ep) => ep.btFileIndex != null)
          ? undefined
          : mediaTarget?.playlist
        const matchedPlaylistIdx =
          existingPlaylist &&
          existingPlaylist.length > 0 &&
          item.episodeSort !== null
            ? existingPlaylist.findIndex((p) => p.episodeSort === item.episodeSort)
            : -1

        const switchingToDifferentEp =
          matchedPlaylistIdx >= 0 &&
          typeof mediaTarget?.activePlaylistIndex === 'number' &&
          matchedPlaylistIdx !== mediaTarget.activePlaylistIndex

        const targetEpFromPlaylist =
          matchedPlaylistIdx >= 0 ? existingPlaylist![matchedPlaylistIdx] : undefined

        const targetEpSort = switchingToDifferentEp
          ? targetEpFromPlaylist?.episodeSort ?? item.episodeSort
          : mediaTarget?.episodeSort ?? item.episodeSort ?? null

        const res = await window.api.anime.startBtStream({
          magnetOrTorrentUrl: targetUrl,
          title: item.title || mediaTarget?.title || '在线番剧',
          preferredEpisodeSort: targetEpSort
        })

        if (!current()) return releaseBtSession(res.sessionId)
        const videoFiles = res.files.filter((f) => f.isVideo)
        const btPlaylist: PlayerPlaylistItem[] | undefined =
          existingPlaylist && existingPlaylist.length > 0
            ? existingPlaylist
            : videoFiles.length > 1
              ? videoFiles.map((f) => ({
                  id: `bt-${res.sessionId}-${f.index}`,
                  title: mediaTarget?.title || item.title,
                  episodeTitle: f.name,
                  episodeSort: f.episodeGuess ?? undefined,
                  btFileIndex: f.index
                }))
              : undefined

        const btActiveIndex =
          existingPlaylist && existingPlaylist.length > 0
            ? matchedPlaylistIdx >= 0
              ? matchedPlaylistIdx
              : mediaTarget?.activePlaylistIndex
            : btPlaylist?.findIndex((p) => p.btFileIndex === res.fileIndex)

        const startPos = switchingToDifferentEp
          ? targetEpFromPlaylist?.savedPositionSec ?? 0
          : resumePos > 3
            ? resumePos
            : 0

        const prevCtx = mediaTarget?.btSourceContext
        const mergedCache = mergeBtResourceItems(prevCtx?.cachedItems, [item])

        openInPlayer({
          title: mediaTarget?.title || item.title,
          episodeTitle: switchingToDifferentEp
            ? targetEpFromPlaylist?.episodeTitle || `第 ${item.episodeSort} 集`
            : mediaTarget?.episodeTitle || res.fileName,
          url: res.streamUrl,
          isHls: false,
          bangumiSubjectId: mediaTarget?.bangumiSubjectId,
          episodeId: switchingToDifferentEp
            ? targetEpFromPlaylist?.episodeId
            : mediaTarget?.episodeId,
          episodeSort: targetEpSort ?? undefined,
          sourceId: `bt:${item.sourceId}`,
          channelName: item.subgroup || item.sourceName,
          startPositionSec: startPos,
          btSessionId: res.sessionId,
          btMagnetUrl: res.magnetUrl ?? item.magnetUrl,
          btCacheDir: res.cacheDir,
          btFileName: res.fileName,
          subjectCoverUrl: mediaTarget?.subjectCoverUrl,
          btSourceContext: {
            keyword: prevCtx?.keyword || mediaTarget?.title || item.title,
            altKeyword: prevCtx?.altKeyword,
            subjectId: prevCtx?.subjectId ?? mediaTarget?.bangumiSubjectId,
            preferredSubgroup: item.subgroup ?? prevCtx?.preferredSubgroup ?? null,
            preferredResolution: item.resolution ?? prevCtx?.preferredResolution ?? null,
            preferredSubtitleLang:
              item.subtitleLang ?? prevCtx?.preferredSubtitleLang ?? null,
            preferredFormatHint:
              item.formatHint !== 'unknown'
                ? item.formatHint
                : prevCtx?.preferredFormatHint,
            cachedItems: mergedCache
          },
          playlist: btPlaylist,
          activePlaylistIndex:
            typeof btActiveIndex === 'number' && btActiveIndex >= 0
              ? btActiveIndex
              : undefined
        })
        pushToast(
          !switchingToDifferentEp && resumePos > 3
            ? `已切换片源，将从 ${formatTime(resumePos)} 继续播放`
            : `已切换至「${item.subgroup || item.sourceName}」播放`,
          'success'
        )
      } catch (err) {
        if (!current()) return
        pushToast(
          formatUserError(err, '切换片源失败，请尝试其他片源', '切换片源失败'),
          'error'
        )
      } finally {
        if (current()) setSwitchingSourceId(null)
      }
    },
    [mediaTarget, playKey, beginSwitch, openInPlayer, pushToast]
  )

  // 播放/暂停
  const togglePlay = useCallback(() => {
    const video = videoRef.current
    if (!video || !mediaTarget) return
    if (video.paused || video.ended) {
      void video.play().catch(() => {})
    } else {
      video.pause()
    }
    bumpHudActivity()
  }, [mediaTarget, bumpHudActivity])

  // 跳转指定秒数
  const seekTo = useCallback(
    (targetSec: number, osdLabel?: string) => {
      const video = videoRef.current
      if (!video) return
      const maxDur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : duration
      const clamped = Math.max(0, maxDur > 0 ? Math.min(maxDur, targetSec) : targetSec)
      video.currentTime = clamped
      setCurrentTime(clamped)
      if (osdLabel) showOsd(osdLabel)
      bumpHudActivity()
    },
    [duration, showOsd, bumpHudActivity]
  )

  // 跳过片头 +85s
  const handleSkipOp = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    seekTo((video.currentTime || 0) + 85, '跳过片头 +85 秒')
  }, [seekTo])

  // 全屏切换
  const toggleFullscreen = useCallback(async () => {
    const el = containerRef.current
    if (!el) return
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen()
      } else {
        await el.requestFullscreen()
      }
    } catch {
      // 忽略系统限制
    }
  }, [])

  // 画中画
  const togglePiP = useCallback(async () => {
    const video = videoRef.current
    if (!video) return
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture()
      } else if (typeof video.requestPictureInPicture === 'function') {
        await video.requestPictureInPicture()
      } else {
        pushToast('当前环境不支持画中画', 'info')
      }
    } catch {
      pushToast('请先开始播放视频后再开启画中画', 'info')
    }
  }, [pushToast])

  // 截图保存 PNG
  const handleScreenshot = useCallback(() => {
    const video = videoRef.current
    if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) {
      pushToast('画面尚未就绪，暂无法截图', 'info')
      return
    }
    try {
      const canvas = document.createElement('canvas')
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      const dataUrl = canvas.toDataURL('image/png')
      const a = document.createElement('a')
      const safeName = (mediaTarget?.title || 'kohaku').replace(/[\\/:*?"<>|]/g, '_')
      a.href = dataUrl
      a.download = `${safeName}-${formatTime(video.currentTime).replace(/:/g, '-')}.png`
      a.click()
      showOsd('已保存画面截图')
    } catch {
      pushToast('当前在线片源受保护限制，暂不支持直接截图', 'info')
    }
  }, [mediaTarget?.title, pushToast, showOsd])

  // 循环画面比例
  const handleCycleAspect = useCallback(() => {
    setAspectMode((prev) => {
      const next = ASPECT_CYCLE[(ASPECT_CYCLE.indexOf(prev) + 1) % ASPECT_CYCLE.length]
      showOsd(`画面比例：${ASPECT_LABELS[next]}`)
      return next
    })
  }, [showOsd])

  // 发送本地实时弹幕
  const handleSendDanmaku = useCallback(() => {
    const text = danmakuInput.trim()
    if (!text) return
    const videoTime = videoRef.current?.currentTime || 0
    const item: DanmakuItem = {
      time: Math.max(0, videoTime - (danmakuSettings.timeOffsetSec || 0)),
      mode: 'scroll',
      color: '#ffffff',
      text
    }
    if (!danmakuSettings.enabled) {
      updateDanmakuSettings({ enabled: true })
    }
    setDanmakuItems((prev) => [...prev, item])
    setLiveDanmaku({ id: Date.now(), item })
    setDanmakuInput('')
    showOsd('弹幕已发送')
  }, [danmakuInput, danmakuSettings, updateDanmakuSettings, showOsd])

  // 加载本地字幕文件 (.srt / .ass / .vtt)
  const handleSubtitleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const parsed = await createSubtitleTrackUrl(file)
      if (parsed.cueCount === 0) {
        URL.revokeObjectURL(parsed.url)
        pushToast('未能识别该字幕文件内容，请确认是有效的 .srt / .ass / .vtt 文件', 'error')
        return
      }
      setSubtitleTrack((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url)
        return parsed
      })
      setSubtitleEnabled(true)
      setActivePopover(null)
      pushToast(`已加载外挂字幕：${parsed.label}（${parsed.cueCount} 条）`, 'success')
    } catch {
      pushToast('读取字幕文件失败', 'error')
    }
  }

  const handlePickLocalVideo = async () => {
    try {
      const picked = await window.api.player.pickLocalVideo()
      if (!picked) return
      beginSwitch()
      const cleanTitle = picked.fileName.replace(/\.[^.]+$/, '') || '本地视频'
      openInPlayer({
        title: cleanTitle,
        url: picked.playUrl,
        localFilePath: picked.filePath,
        isHls: /\.m3u8$/i.test(picked.fileName)
      })
    } catch (err) {
      pushToast(formatUserError(err, '打开本地视频失败，请重试'), 'error')
    }
  }

  const handleOpenCustomUrl = async (input: {
    url: string
    title: string
    referer: string
  }) => {
    const url = input.url.trim()
    const current = beginSwitch()
    if (/^magnet:\?/i.test(url) || /\.torrent(\?|#|$)/i.test(url)) {
      try {
        const res = await window.api.anime.startBtStream({
          magnetOrTorrentUrl: url,
          title: input.title.trim() || '在线视频'
        })
        if (!current()) return releaseBtSession(res.sessionId)
        openInPlayer({
          title: input.title.trim() || res.fileName,
          episodeTitle: res.fileName,
          url: res.streamUrl,
          isHls: false,
          btSessionId: res.sessionId,
          btMagnetUrl: res.magnetUrl,
          btCacheDir: res.cacheDir,
          btFileName: res.fileName
        })
        pushToast(`已开始缓冲：${res.fileName}`, 'success')
      } catch (err) {
        if (!current()) return
        pushToast(formatUserError(err, '解析视频链接失败，请检查链接是否有效'), 'error')
      }
      return
    }

    if (!/^https?:\/\//i.test(url)) {
      pushToast('请输入有效的视频链接或磁力链接', 'error')
      return
    }
    openInPlayer({
      title: input.title.trim() || '在线视频',
      url,
      isHls: /\.m3u8(\?|#|$)/i.test(url),
      headers: input.referer.trim() ? { referer: input.referer.trim() } : undefined
    })
  }

  const handleCloseVideo = useCallback(async (removeCache = false) => {
    const current = beginSwitch()
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {})
      if (!current()) return
    }
    const video = videoRef.current
    const closingTarget = mediaTargetRef.current
    const closingPos = video?.currentTime || 0
    const closingDur = video?.duration || 0
    const shouldSave = hasSeekedInitialRef.current && Number.isFinite(closingDur) && closingDur > 0
    hasSeekedInitialRef.current = false

    if (hlsRef.current) {
      hlsRef.current.destroy()
      hlsRef.current = null
    }
    if (video) {
      video.onloadedmetadata = null
      video.onerror = null
      video.pause()
      video.removeAttribute('src')
      video.load()
    }
    if (shouldSave) {
      await persistProgress(true, {
        positionSec: closingPos,
        durationSec: closingDur,
        target: closingTarget
      })
    }
    if (!current()) return
    setStreamError(null)
    setStreamReady(false)
    setDanmakuItems([])
    setDanmakuMatches([])
    setSelectedDanmakuEpId(null)
    closePlayer()
    void window.api.player.clearStreamHeaders()

    if (btStatus.active) {
      setBtStatus((prev) => ({
        ...prev,
        active: false,
        state: 'idle',
        downloadSpeedBytesPerSec: 0,
        uploadSpeedBytesPerSec: 0,
        peers: 0
      }))
    }
    // HTTP 种子仍在请求时还没有 active 会话，也要取消。
    try {
      await window.api.anime.stopBtStream(removeCache)
      if (removeCache) pushToast('已停止并清理视频缓存', 'info')
    } catch (err) {
      pushToast(formatUserError(err, '停止播放失败，请稍后重试'), 'error')
    }
  }, [beginSwitch, persistProgress, closePlayer, btStatus.active, pushToast])

  const handleSelectBtFile = async (fileIndex: number) => {
    if (!mediaTarget) return
    const current = beginSwitch()
    try {
      const res = await window.api.anime.selectBtStreamFile(fileIndex)
      if (!current()) return
      openInPlayer({
        ...mediaTarget,
        episodeTitle: res.fileName,
        episodeSort: res.files[fileIndex]?.episodeGuess ?? undefined,
        episodeId: undefined,
        url: res.streamUrl,
        btFileName: res.fileName,
        startPositionSec: 0
      })
      pushToast(`已切换视频：${res.fileName}`, 'success')
    } catch (err) {
      if (!current()) return
      pushToast(formatUserError(err, '切换视频失败，请稍后重试'), 'error')
    }
  }

  const handleStopBtStream = async (removeCache: boolean) => {
    if (mediaTarget?.btSessionId) {
      return handleCloseVideo(removeCache)
    }
    beginSwitch()
    setBtStatus((prev) => ({
      ...prev,
      active: false,
      state: 'idle',
      downloadSpeedBytesPerSec: 0,
      uploadSpeedBytesPerSec: 0,
      peers: 0
    }))

    try {
      await window.api.anime.stopBtStream(removeCache)
      pushToast(removeCache ? '已停止并清理视频缓存' : '已停止播放', 'info')
    } catch (err) {
      pushToast(formatUserError(err, '停止播放失败，请稍后重试'), 'error')
    }
  }

  // 全套快捷键（仅当播放器浮层处于展开态时响应）
  useEffect(() => {
    if (!isOpen) return

    const restoreHoldSpeed = () => {
      if (rightHoldTimerRef.current) {
        window.clearTimeout(rightHoldTimerRef.current)
        rightHoldTimerRef.current = null
      }
      if (rightHoldTriggeredRef.current) {
        rightHoldTriggeredRef.current = false
        setHoldSpeedActive(false)
        if (videoRef.current) {
          videoRef.current.playbackRate = savedRateBeforeHoldRef.current
        }
      }
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableElement(e.target)) return

      if (e.key === 'Escape') {
        e.preventDefault()
        if (document.fullscreenElement) {
          void document.exitFullscreen()
        } else if (activePopover) {
          setActivePopover(null)
        } else {
          void handleCloseVideo()
        }
        return
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return

      switch (e.key) {
        case ' ':
        case 'k':
        case 'K':
          e.preventDefault()
          togglePlay()
          break
        case 'ArrowLeft':
          e.preventDefault()
          seekTo((videoRef.current?.currentTime || 0) - 5, '快退 5 秒')
          break
        case 'ArrowRight':
          e.preventDefault()
          if (e.repeat) break
          rightHoldTriggeredRef.current = false
          savedRateBeforeHoldRef.current = playbackRate
          rightHoldTimerRef.current = window.setTimeout(() => {
            rightHoldTriggeredRef.current = true
            setHoldSpeedActive(true)
            if (videoRef.current) {
              videoRef.current.playbackRate = 2.0
            }
          }, 260)
          break
        case 'ArrowUp': {
          e.preventDefault()
          const nextVol = Math.min(1, Number((volume + 0.05).toFixed(2)))
          setMuted(false)
          setVolume(nextVol)
          showOsd(`音量 ${Math.round(nextVol * 100)}%`)
          break
        }
        case 'ArrowDown': {
          e.preventDefault()
          const nextVol = Math.max(0, Number((volume - 0.05).toFixed(2)))
          setVolume(nextVol)
          if (nextVol === 0) setMuted(true)
          showOsd(`音量 ${Math.round(nextVol * 100)}%`)
          break
        }
        case 'm':
        case 'M':
          e.preventDefault()
          setMuted((prev) => {
            showOsd(!prev ? '已静音' : `音量 ${Math.round(volume * 100)}%`)
            return !prev
          })
          break
        case 'f':
        case 'F':
          e.preventDefault()
          void toggleFullscreen()
          break
        case 'd':
        case 'D':
          e.preventDefault()
          updateDanmakuSettings({ enabled: !danmakuSettings.enabled })
          showOsd(danmakuSettings.enabled ? '弹幕已关闭' : '弹幕已开启')
          break
        case 's':
        case 'S':
          e.preventDefault()
          handleSkipOp()
          break
        case 'n':
        case 'N':
          if (hasNextEpisode) {
            e.preventDefault()
            void handleSelectPlaylistItem(activePlaylistIndex + 1)
          }
          break
        case 'p':
        case 'P':
          if (hasPrevEpisode) {
            e.preventDefault()
            void handleSelectPlaylistItem(activePlaylistIndex - 1)
          }
          break
      }
    }

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowRight') return
      if (rightHoldTimerRef.current) {
        window.clearTimeout(rightHoldTimerRef.current)
        rightHoldTimerRef.current = null
      }
      if (rightHoldTriggeredRef.current) {
        restoreHoldSpeed()
      } else if (!isEditableElement(e.target)) {
        seekTo((videoRef.current?.currentTime || 0) + 5, '快进 5 秒')
      }
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', restoreHoldSpeed)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', restoreHoldSpeed)
      restoreHoldSpeed()
    }
  }, [
    isOpen,
    activePopover,
    handleCloseVideo,
    togglePlay,
    seekTo,
    playbackRate,
    volume,
    showOsd,
    toggleFullscreen,
    danmakuSettings.enabled,
    updateDanmakuSettings,
    handleSkipOp,
    hasNextEpisode,
    hasPrevEpisode,
    handleSelectPlaylistItem,
    activePlaylistIndex
  ])

  // 进度条指针计算
  const computeTimeFromPointer = (clientX: number): { sec: number; pct: number } => {
    const bar = progressBarRef.current
    if (!bar || duration <= 0) return { sec: 0, pct: 0 }
    const rect = bar.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)))
    return { sec: ratio * duration, pct: ratio * 100 }
  }

  const handleProgressPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (duration <= 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const { sec } = computeTimeFromPointer(e.clientX)
    setIsSeeking(true)
    setSeekPreviewSec(sec)
  }

  const handleProgressPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const { sec, pct } = computeTimeFromPointer(e.clientX)
    setHoverTimeSec(sec)
    setHoverPercent(pct)
    if (isSeeking) {
      setSeekPreviewSec(sec)
    }
  }

  const handleProgressPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isSeeking) return
    const { sec } = computeTimeFromPointer(e.clientX)
    setIsSeeking(false)
    seekTo(sec)
  }

  // 单击暂停/播放，双击全屏
  const handleStageClick = () => {
    if (activePopover) {
      setActivePopover(null)
      return
    }
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current)
      clickTimerRef.current = null
      void toggleFullscreen()
      return
    }
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null
      togglePlay()
    }, 210)
  }

  const displayTime = isSeeking ? seekPreviewSec : currentTime
  const playedPercent = duration > 0 ? Math.min(100, (displayTime / duration) * 100) : 0
  const bufferedPercent = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0

  const videoClassName =
    aspectMode === 'fill'
      ? 'h-full w-full object-cover'
      : aspectMode === '16:9'
        ? 'aspect-video max-h-full max-w-full object-fill'
        : aspectMode === '4:3'
          ? 'aspect-[4/3] max-h-full max-w-full object-fill'
          : 'h-full w-full object-contain'

  const subtitleClassName =
    subtitleSize === 'sm'
      ? 'kohaku-sub-sm'
      : subtitleSize === 'lg'
        ? 'kohaku-sub-lg'
        : 'kohaku-sub-md'

  const openDrawerTo = (tab: PlayerDrawerTab) => {
    if (drawerOpen && drawerTab === tab) {
      setDrawerOpen(false)
    } else {
      setDrawerTab(tab)
      setDrawerOpen(true)
    }
    bumpHudActivity()
  }

  return (
    <div
      ref={containerRef}
      onMouseMove={bumpHudActivity}
      className="relative flex h-full w-full flex-col overflow-hidden bg-black text-white select-none"
    >
      {/* 外挂字幕样式 */}
      <style>{`
        .kohaku-sub-sm::cue { font-size: 16px; background: rgba(0,0,0,0.62); color: #fff; text-shadow: 0 1px 3px rgba(0,0,0,0.9); }
        .kohaku-sub-md::cue { font-size: 21px; background: rgba(0,0,0,0.62); color: #fff; text-shadow: 0 1px 3px rgba(0,0,0,0.9); }
        .kohaku-sub-lg::cue { font-size: 27px; background: rgba(0,0,0,0.62); color: #fff; text-shadow: 0 1px 3px rgba(0,0,0,0.9); }
      `}</style>

      {/* 隐藏的本地字幕选择器 */}
      <input
        ref={subtitleFileInputRef}
        type="file"
        accept=".srt,.ass,.ssa,.vtt"
        onChange={(e) => void handleSubtitleFilePicked(e)}
        className="hidden"
      />

      {/* 主舞台：左侧剧场视频区 + 右侧可折叠功能抽屉 */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* 左侧视频画布区域 */}
        <div
          className={`@container relative flex min-w-0 flex-1 items-center justify-center overflow-hidden bg-black ${
            !effectiveHudVisible && isPlaying ? 'cursor-none' : ''
          }`}
        >
          {/* 顶部浮动剧场顶栏（支持拖拽窗口） */}
          <header
            onMouseEnter={() => setIsHoveringHud(true)}
            onMouseLeave={() => setIsHoveringHud(false)}
            className={`app-drag absolute inset-x-0 top-0 z-30 flex h-14 items-center justify-between gap-3 bg-gradient-to-b from-black/85 via-black/45 to-transparent px-4 transition-opacity duration-300 ${
              effectiveHudVisible
                ? 'opacity-100 pointer-events-auto'
                : 'opacity-0 pointer-events-none'
            }`}
          >
            <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
              <button
                type="button"
                onClick={() => void handleCloseVideo()}
                title="停止播放并返回"
                className="app-no-drag flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-white/10 px-2.5 text-xs font-medium text-white backdrop-blur-md transition hover:bg-white/20 cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" />
                <span>返回</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  void persistProgress(true)
                  minimizePlayer()
                }}
                title="收起到侧边栏继续播放"
                className="app-no-drag flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/15 bg-black/30 px-2.5 text-xs text-zinc-200 backdrop-blur-md transition hover:bg-white/15 hover:text-white cursor-pointer"
              >
                <Minimize2 className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden @[680px]:inline">收起小窗</span>
              </button>

              <div className="ml-1 flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
                <h1
                  title={
                    mediaTarget
                      ? `${mediaTarget.title}${mediaTarget.episodeTitle ? ` · ${mediaTarget.episodeTitle}` : ''}`
                      : '播放器'
                  }
                  className="app-no-drag min-w-0 truncate text-sm font-semibold text-white drop-shadow"
                >
                  {mediaTarget
                    ? `${mediaTarget.title}${mediaTarget.episodeTitle ? ` · ${mediaTarget.episodeTitle}` : ''}`
                    : '播放器'}
                </h1>
                {mediaTarget?.channelName && (
                  <span
                    title={mediaTarget.channelName}
                    className="app-no-drag hidden max-w-[136px] shrink-0 truncate whitespace-nowrap rounded-full bg-white/15 px-2.5 py-0.5 text-xs text-zinc-200 backdrop-blur-md @[820px]:inline-block"
                  >
                    {mediaTarget.channelName}
                  </span>
                )}
                {markedWatched && (
                  <span className="hidden shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-emerald-500/25 px-2 py-0.5 text-xs text-emerald-200 @[620px]:inline-flex">
                    <CheckCircle2 className="h-3 w-3 shrink-0" /> 已看
                  </span>
                )}
              </div>
            </div>

            <div className="app-no-drag flex shrink-0 items-center gap-1.5 whitespace-nowrap">
              <span className="mr-1.5 hidden shrink-0 font-mono text-xs text-zinc-300/90 @[720px]:inline">
                {clockText}
              </span>

              <button
                type="button"
                onClick={() => {
                  setDrawerOpen((v) => !v)
                  bumpHudActivity()
                }}
                title={drawerOpen ? '收起右侧功能栏' : '展开选集 / 换源 / 弹幕'}
                className={`flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium backdrop-blur-md transition cursor-pointer ${
                  drawerOpen
                    ? 'border-[var(--accent-color)] bg-[var(--accent-color)]/25 text-white'
                    : 'border-white/15 bg-black/35 text-zinc-200 hover:bg-white/15 hover:text-white'
                }`}
              >
                {drawerOpen ? (
                  <PanelRightClose className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <PanelRightOpen className="h-3.5 w-3.5 shrink-0" />
                )}
                <span className="hidden @[600px]:inline">选集 / 换源</span>
              </button>

              {!isFullscreen && (
                <div className="ml-1 flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    aria-label="最小化"
                    onClick={() => void window.api.window.minimize()}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-zinc-300 transition hover:bg-white/15 hover:text-white cursor-pointer"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={isMaximized ? '还原窗口' : '最大化'}
                    onClick={() => void window.api.window.toggleMaximize().then(setIsMaximized)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-zinc-300 transition hover:bg-white/15 hover:text-white cursor-pointer"
                  >
                    {isMaximized ? (
                      <Copy className="h-3.5 w-3.5" />
                    ) : (
                      <Square className="h-3 w-3" />
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label="关闭窗口"
                    onClick={() => void window.api.window.close()}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-zinc-300 transition hover:bg-red-500/85 hover:text-white cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          </header>

          {/* 视频元素 + 弹幕层 */}
          {mediaTarget ? (
            <>
              <video
                key={playKey}
                ref={videoRef}
                playsInline
                onClick={handleStageClick}
                onPlay={(event) => {
                  const transfer = mpvTransfer.current
                  if (transfer?.playKey === playKey) {
                    if (transfer.active) {
                      event.currentTarget.pause()
                      return
                    }
                    mpvTransfer.current = null
                    setMpvState(null)
                    setStreamError(null)
                  }
                  setIsPlaying(true)
                  setIsBuffering(false)
                }}
                onPause={() => {
                  setIsPlaying(false)
                  void persistProgress(true)
                }}
                onWaiting={() => setIsBuffering(true)}
                onPlaying={() => {
                  setIsBuffering(false)
                  setStreamReady(true)
                }}
                onCanPlay={() => setIsBuffering(false)}
                onDurationChange={() => {
                  const v = videoRef.current
                  if (v && Number.isFinite(v.duration)) setDuration(v.duration)
                }}
                onTimeUpdate={() => {
                  const v = videoRef.current
                  if (!v || mpvTransfer.current?.playKey === playKey) return
                  if (!isSeeking) setCurrentTime(v.currentTime || 0)
                  void persistProgress(false)
                }}
                onProgress={() => {
                  const v = videoRef.current
                  if (!v || v.buffered.length === 0) return
                  setBufferedEnd(v.buffered.end(v.buffered.length - 1))
                }}
                onEnded={() => {
                  setIsPlaying(false)
                  void persistProgress(true)
                  if (hasNextEpisode) {
                    pushToast('本集已播完，自动为您切换下一集', 'info')
                    void handleSelectPlaylistItem(activePlaylistIndex + 1)
                  }
                }}
                className={`${videoClassName} ${subtitleClassName}`}
              >
                {subtitleTrack && (
                  <track
                    key={subtitleTrack.url}
                    kind="subtitles"
                    src={subtitleTrack.url}
                    label={subtitleTrack.label}
                    default
                  />
                )}
              </video>

              <DanmakuCanvas
                videoRef={videoRef}
                items={danmakuItems}
                settings={danmakuSettings}
                liveDanmaku={liveDanmaku}
              />

              {/* 长按 2x 快进提示徽标 */}
              {holdSpeedActive && (
                <div className="pointer-events-none absolute top-16 left-1/2 z-30 -translate-x-1/2">
                  <div className="flex items-center gap-1.5 rounded-full bg-black/75 px-4 py-1.5 text-xs font-medium text-white shadow-lg ring-1 ring-white/15 backdrop-blur-md">
                    <FastForward className="h-3.5 w-3.5 text-[var(--accent-color)]" />
                    2.0x 倍速快进中
                  </div>
                </div>
              )}

              {/* 操作即时提示 OSD */}
              {osdMessage && !holdSpeedActive && (
                <div className="pointer-events-none absolute top-16 left-1/2 z-30 -translate-x-1/2">
                  <div className="rounded-full bg-black/75 px-4 py-1.5 text-xs font-medium text-white shadow-lg ring-1 ring-white/15 backdrop-blur-md">
                    {osdMessage}
                  </div>
                </div>
              )}

              {/* 暂停中央播放按钮 */}
              {!isPlaying && streamReady && !isBuffering && !streamError && !mpvState && (
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label="继续播放"
                  className="absolute z-20 flex h-16 w-16 items-center justify-center rounded-full bg-black/55 text-white shadow-2xl ring-1 ring-white/25 backdrop-blur-md transition hover:scale-105 hover:bg-[var(--accent-color)] cursor-pointer"
                >
                  <Play className="ml-1 h-7 w-7 fill-current" />
                </button>
              )}

              {/* 缓冲加载浮标 */}
              {(!streamReady || isBuffering) && !streamError && !mpvState && (
                <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/25">
                  <div className="flex max-w-[calc(100%-2rem)] items-center gap-2.5 rounded-full bg-black/75 px-4 py-2 text-xs text-white shadow-xl ring-1 ring-white/15 backdrop-blur-md">
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--accent-color)]" />
                    <span className="truncate">
                      {btStatus.active
                        ? `正在缓冲 · ${formatSpeed(btStatus.downloadSpeedBytesPerSec)} · ${btStatus.peers} 人连接`
                        : '正在缓冲视频画面...'}
                    </span>
                  </div>
                </div>
              )}

              {/* 播放状态与错误提示 */}
              {mpvState === 'playing' && (
                <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/85 text-sm text-white">
                  正在新窗口播放
                </div>
              )}
              {(streamError || mpvState === 'stopped') && (
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-black/85 p-8 text-center backdrop-blur-sm">
                  <p className={`max-w-md text-sm leading-relaxed ${streamError ? 'text-rose-200' : 'text-white'}`}>
                    {streamError || '播放已停止'}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setDrawerTab('sources')
                        setDrawerOpen(true)
                      }}
                      className="flex items-center gap-1.5 rounded-[var(--r-sm)] bg-[var(--accent-color)] px-4 py-2 text-[length:var(--fs-label)] font-medium text-[var(--accent-fg)] transition hover:brightness-110 cursor-pointer"
                    >
                      <Layers className="h-3.5 w-3.5" /> 一键换源
                    </button>
                    {(mediaTarget.btCacheDir || btStatus.cacheDir) && (
                      <button
                        type="button"
                        onClick={() =>
                          void window.api.shell.openPath(
                            (mediaTarget.btCacheDir || btStatus.cacheDir)!
                          )
                        }
                        className="flex items-center gap-1.5 rounded-[var(--r-sm)] border border-white/15 bg-white/5 px-4 py-2 text-[length:var(--fs-label)] text-zinc-200 transition hover:bg-white/15 cursor-pointer"
                      >
                        <FolderOpen className="h-3.5 w-3.5" /> 打开缓存目录
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const transfer = mpvTransfer.current
                        openInPlayer({
                          ...mediaTarget,
                          startPositionSec: transfer?.playKey === playKey
                            ? transfer.position
                            : mediaTarget.startPositionSec
                        })
                      }}
                      className="flex items-center gap-1.5 rounded-[var(--r-sm)] border border-white/15 bg-white/5 px-4 py-2 text-[length:var(--fs-label)] text-zinc-200 transition hover:bg-white/15 cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" /> 重新加载
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="flex flex-col items-center justify-center gap-4 p-8 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-[var(--r-md)] bg-white/10 text-[var(--accent-color)]">
                <Play className="h-8 w-8" />
              </div>
              <div>
                <p className="text-base font-medium text-white">当前未加载视频</p>
                <p className="mt-1 text-sm text-zinc-400">
                  从追番页挑选想看的番剧，或直接打开本地视频文件
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={closePlayer}
                  className="rounded-[var(--r-sm)] bg-[var(--accent-color)] px-4 py-2 text-[length:var(--fs-label)] font-medium text-[var(--accent-fg)] hover:brightness-110 cursor-pointer"
                >
                  返回追番
                </button>
                <button
                  type="button"
                  onClick={() => void handlePickLocalVideo()}
                  className="rounded-[var(--r-sm)] border border-white/15 bg-white/10 px-4 py-2 text-[length:var(--fs-label)] text-white hover:bg-white/20 cursor-pointer"
                >
                  打开本地视频
                </button>
              </div>
            </div>
          )}

          {/* 底部浮动剧场控制栏 */}
          {mediaTarget && (
            <div
              onMouseEnter={() => setIsHoveringHud(true)}
              onMouseLeave={() => setIsHoveringHud(false)}
              className={`absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/90 via-black/60 to-transparent px-4 pt-8 pb-3.5 transition-opacity duration-300 ${
                effectiveHudVisible
                  ? 'opacity-100 pointer-events-auto'
                  : 'opacity-0 pointer-events-none'
              }`}
            >
              {/* 自定义进度条（缓冲条 + 悬停时间预览） */}
              <div
                ref={progressBarRef}
                onPointerDown={handleProgressPointerDown}
                onPointerMove={handleProgressPointerMove}
                onPointerUp={handleProgressPointerUp}
                onPointerLeave={() => {
                  if (!isSeeking) setHoverTimeSec(null)
                }}
                className="group relative mb-3 flex h-4 cursor-pointer items-center"
              >
                {hoverTimeSec !== null && duration > 0 && (
                  <div
                    className="pointer-events-none absolute -top-7 -translate-x-1/2 rounded-[var(--r-sm)] bg-black/85 px-2 py-0.5 font-mono text-xs text-white shadow ring-1 ring-white/15"
                    style={{
                      left: `${Math.max(4, Math.min(96, hoverPercent))}%`
                    }}
                  >
                    {formatTime(hoverTimeSec)}
                  </div>
                )}

                <div className="relative h-1 w-full rounded-full bg-white/20 transition-all group-hover:h-1.5">
                  <div
                    className="absolute inset-y-0 left-0 rounded-full bg-white/35"
                    style={{ width: `${bufferedPercent}%` }}
                  />
                  <div
                    className="absolute inset-y-0 left-0 rounded-full bg-[var(--accent-color)]"
                    style={{ width: `${playedPercent}%` }}
                  />
                  <div
                    className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-md ring-2 ring-[var(--accent-color)] transition-transform group-hover:scale-110"
                    style={{ left: `${playedPercent}%` }}
                  />
                </div>
              </div>

              {/* 底部主控制行 */}
              <div className="flex items-center justify-between gap-2">
                {/* 左侧：播放控制、切集、跳过片头、音量、时间 */}
                <div className="flex shrink-0 items-center gap-1 whitespace-nowrap @[640px]:gap-1.5">
                  <button
                    type="button"
                    onClick={togglePlay}
                    title={isPlaying ? '暂停（空格）' : '播放（空格）'}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white transition hover:bg-white/15 cursor-pointer"
                  >
                    {isPlaying ? (
                      <Pause className="h-4 w-4 fill-current" />
                    ) : (
                      <Play className="h-4 w-4 fill-current" />
                    )}
                  </button>

                  {playlist.length > 1 && (
                    <>
                      <button
                        type="button"
                        disabled={!hasPrevEpisode || switchingPlaylistIndex !== null}
                        onClick={() => void handleSelectPlaylistItem(activePlaylistIndex - 1)}
                        title="上一集 (P)"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-200 transition hover:bg-white/15 disabled:opacity-35 cursor-pointer"
                      >
                        <SkipBack className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={!hasNextEpisode || switchingPlaylistIndex !== null}
                        onClick={() => void handleSelectPlaylistItem(activePlaylistIndex + 1)}
                        title="下一集 (N)"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-200 transition hover:bg-white/15 disabled:opacity-35 cursor-pointer"
                      >
                        <SkipForward className="h-4 w-4" />
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={handleSkipOp}
                    title="跳过片头 +85 秒 (S)"
                    className="flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-[var(--r-sm)] border border-white/15 bg-white/[0.08] px-2 text-xs font-medium text-zinc-100 transition hover:bg-white/20 cursor-pointer"
                  >
                    <FastForward className="h-3 w-3 shrink-0" />
                    <span>+85s</span>
                  </button>

                  {/* 音量控制 */}
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setMuted((v) => !v)}
                      title={muted ? '取消静音 (M)' : '静音 (M)'}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-200 transition hover:bg-white/15 cursor-pointer"
                    >
                      {muted || volume === 0 ? (
                        <VolumeX className="h-4 w-4 text-zinc-400" />
                      ) : (
                        <Volume2 className="h-4 w-4" />
                      )}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={muted ? 0 : volume}
                      onChange={(e) => {
                        const v = Number(e.target.value)
                        setVolume(v)
                        setMuted(v === 0)
                      }}
                      className="hidden h-1 w-16 accent-[var(--accent-color)] @[620px]:block cursor-pointer"
                    />
                  </div>

                  {/* 时间显示 */}
                  <span className="ml-1 shrink-0 whitespace-nowrap font-mono text-xs text-zinc-200">
                    {formatTime(displayTime)}
                    <span className="mx-1 text-zinc-500">/</span>
                    <span className="text-zinc-400">{formatTime(duration)}</span>
                  </span>
                </div>

                {/* 中间：内联弹幕开关与发弹幕输入框 */}
                <div className="hidden min-w-0 max-w-[340px] flex-1 items-center gap-1.5 @[880px]:flex">
                  <button
                    type="button"
                    onClick={() => {
                      updateDanmakuSettings({ enabled: !danmakuSettings.enabled })
                      showOsd(danmakuSettings.enabled ? '弹幕已关闭' : '弹幕已开启')
                    }}
                    title="开关弹幕 (D)"
                    className={`flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 text-xs transition cursor-pointer ${
                      danmakuSettings.enabled
                        ? 'bg-[var(--accent-color)]/25 text-white ring-1 ring-[var(--accent-color)]/60'
                        : 'bg-white/10 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {danmakuSettings.enabled ? (
                      <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <MessageSquareOff className="h-3.5 w-3.5 shrink-0" />
                    )}
                    {danmakuItems.length > 0 && (
                      <span className="text-xs">{danmakuItems.length}</span>
                    )}
                  </button>

                  <div className="flex min-w-0 flex-1 items-center overflow-hidden rounded-full border border-white/15 bg-white/10 pl-3 pr-1 backdrop-blur-md focus-within:border-[var(--accent-color)]">
                    <input
                      type="text"
                      value={danmakuInput}
                      onFocus={() => setIsDanmakuInputFocused(true)}
                      onBlur={() => setIsDanmakuInputFocused(false)}
                      onChange={(e) => setDanmakuInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          handleSendDanmaku()
                        }
                      }}
                      placeholder="发一条友善的弹幕..."
                      className="h-7 min-w-0 w-full bg-transparent text-xs text-white placeholder-zinc-400 outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleSendDanmaku}
                      title="发送弹幕"
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent-color)] text-[var(--accent-fg)] transition hover:brightness-110 cursor-pointer"
                    >
                      <Send className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                {/* 右侧：弹幕开关(窄屏)、倍速、字幕、画面比例、截图、画中画、选集、全屏 */}
                <div className="relative flex shrink-0 items-center gap-1 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => {
                      updateDanmakuSettings({ enabled: !danmakuSettings.enabled })
                      showOsd(danmakuSettings.enabled ? '弹幕已关闭' : '弹幕已开启')
                    }}
                    title="开关弹幕 (D)"
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition @[880px]:hidden cursor-pointer ${
                      danmakuSettings.enabled
                        ? 'bg-[var(--accent-color)]/25 text-white'
                        : 'text-zinc-400 hover:bg-white/15 hover:text-zinc-200'
                    }`}
                  >
                    {danmakuSettings.enabled ? (
                      <MessageSquare className="h-4 w-4" />
                    ) : (
                      <MessageSquareOff className="h-4 w-4" />
                    )}
                  </button>

                  {/* 倍速弹出菜单 */}
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setActivePopover((p) => (p === 'speed' ? null : 'speed'))
                      }
                      className="flex h-8 shrink-0 items-center justify-center whitespace-nowrap rounded-lg px-2 text-xs font-medium text-zinc-100 transition hover:bg-white/15 cursor-pointer"
                    >
                      {playbackRate === 1 ? '倍速' : `${playbackRate}x`}
                    </button>
                    {activePopover === 'speed' && (
                      <div className="absolute right-0 bottom-11 z-40 w-24 rounded-xl border border-white/15 bg-[#151720]/95 p-1.5 shadow-2xl backdrop-blur-xl">
                        {SPEED_OPTIONS.map((rate) => (
                          <button
                            key={rate}
                            type="button"
                            onClick={() => {
                              setPlaybackRate(rate)
                              setActivePopover(null)
                              showOsd(`倍速 ${rate}x`)
                            }}
                            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition cursor-pointer ${
                              playbackRate === rate
                                ? 'bg-[var(--accent-color)] font-medium text-[var(--accent-fg)]'
                                : 'text-zinc-200 hover:bg-white/10'
                            }`}
                          >
                            <span>{rate}x</span>
                            {playbackRate === rate && <Check className="h-3 w-3" />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* 外挂字幕弹出菜单 */}
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setActivePopover((p) => (p === 'subtitle' ? null : 'subtitle'))
                      }
                      title="外挂字幕"
                      className={`flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs transition cursor-pointer ${
                        subtitleTrack && subtitleEnabled
                          ? 'bg-[var(--accent-color)]/25 text-white'
                          : 'text-zinc-200 hover:bg-white/15'
                      }`}
                    >
                      <Subtitles className="h-4 w-4 shrink-0" />
                      <span className="hidden @[1040px]:inline">字幕</span>
                    </button>
                    {activePopover === 'subtitle' && (
                      <div className="absolute right-0 bottom-11 z-40 w-60 space-y-2.5 rounded-xl border border-white/15 bg-[#151720]/95 p-3 shadow-2xl backdrop-blur-xl">
                        <div className="flex items-center justify-between text-xs font-medium text-white">
                          <span>外挂字幕</span>
                          {subtitleTrack && (
                            <button
                              type="button"
                              onClick={() => setSubtitleEnabled((v) => !v)}
                              className="text-xs text-[var(--accent-color)] hover:underline cursor-pointer"
                            >
                              {subtitleEnabled ? '隐藏字幕' : '显示字幕'}
                            </button>
                          )}
                        </div>

                        {subtitleTrack ? (
                          <div className="flex items-center justify-between rounded-[var(--r-sm)] bg-white/[0.06] px-2.5 py-1.5 text-xs text-zinc-200">
                            <span className="truncate">{subtitleTrack.label}</span>
                            <button
                              type="button"
                              onClick={() => {
                                setSubtitleTrack((prev) => {
                                  if (prev?.url) URL.revokeObjectURL(prev.url)
                                  return null
                                })
                              }}
                              className="ml-2 shrink-0 text-zinc-400 hover:text-rose-300 cursor-pointer"
                            >
                              移除
                            </button>
                          </div>
                        ) : (
                          <p className="text-xs text-zinc-400">
                            支持导入本地 .srt / .ass / .vtt 字幕文件
                          </p>
                        )}

                        <button
                          type="button"
                          onClick={() => subtitleFileInputRef.current?.click()}
                          className="flex w-full items-center justify-center gap-1.5 rounded-[var(--r-sm)] bg-[var(--accent-color)] py-1.5 text-[length:var(--fs-label)] font-medium text-[var(--accent-fg)] hover:brightness-110 cursor-pointer"
                        >
                          <Upload className="h-3.5 w-3.5" /> 选择字幕文件
                        </button>

                        <div className="space-y-1 pt-1">
                          <div className="text-xs text-zinc-400">字幕字号</div>
                          <div className="grid grid-cols-3 gap-1.5">
                            {(
                              [
                                ['sm', '小'],
                                ['md', '中'],
                                ['lg', '大']
                              ] as const
                            ).map(([sz, label]) => (
                              <button
                                key={sz}
                                type="button"
                                onClick={() => setSubtitleSize(sz)}
                                className={`rounded-lg py-1 text-xs transition cursor-pointer ${
                                  subtitleSize === sz
                                    ? 'bg-white/20 font-medium text-white'
                                    : 'bg-white/[0.05] text-zinc-400 hover:text-white'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 画面比例 */}
                  <button
                    type="button"
                    onClick={handleCycleAspect}
                    title={`画面比例：${ASPECT_LABELS[aspectMode]}`}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-200 transition hover:bg-white/15 cursor-pointer"
                  >
                    <Ratio className="h-4 w-4" />
                  </button>

                  {/* 截图 */}
                  <button
                    type="button"
                    onClick={handleScreenshot}
                    title="截取当前画面"
                    className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-200 transition hover:bg-white/15 @[640px]:flex cursor-pointer"
                  >
                    <Camera className="h-4 w-4" />
                  </button>

                  {/* 画中画 */}
                  <button
                    type="button"
                    onClick={() => void togglePiP()}
                    title="画中画"
                    className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-200 transition hover:bg-white/15 @[640px]:flex cursor-pointer"
                  >
                    <PictureInPicture2 className="h-4 w-4" />
                  </button>

                  {/* 快捷打开选集抽屉 */}
                  <button
                    type="button"
                    onClick={() => openDrawerTo('episodes')}
                    title="选集"
                    className={`hidden h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs transition @[760px]:flex cursor-pointer ${
                      drawerOpen && drawerTab === 'episodes'
                        ? 'bg-[var(--accent-color)]/25 text-white'
                        : 'text-zinc-200 hover:bg-white/15'
                    }`}
                  >
                    <ListVideo className="h-4 w-4 shrink-0" />
                    <span>选集</span>
                  </button>

                  {/* 全屏 */}
                  <button
                    type="button"
                    onClick={() => void toggleFullscreen()}
                    title={isFullscreen ? '退出全屏 (F)' : '全屏 (F)'}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-200 transition hover:bg-white/15 cursor-pointer"
                  >
                    {isFullscreen ? (
                      <Minimize className="h-4 w-4" />
                    ) : (
                      <Maximize className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 右侧仿 Animeko 可折叠剧场抽屉 */}
        <PlayerSideDrawer
          open={drawerOpen}
          activeTab={drawerTab}
          onTabChange={setDrawerTab}
          onClose={() => setDrawerOpen(false)}
          mediaTarget={mediaTarget}
          switchingPlaylistIndex={switchingPlaylistIndex}
          onSelectPlaylistItem={(idx) => void handleSelectPlaylistItem(idx)}
          onSelectBtFile={(idx) => void handleSelectBtFile(idx)}
          onSwitchBtSource={handleSwitchBtSource}
          onCacheBtResources={handleCacheBtResources}
          switchingSourceId={switchingSourceId}
          onPickLocalVideo={handlePickLocalVideo}
          onOpenCustomUrl={handleOpenCustomUrl}
          danmakuConfig={danmakuConfig}
          danmakuSettings={danmakuSettings}
          onUpdateDanmakuSettings={updateDanmakuSettings}
          onOpenDanmakuSettings={() => void handleOpenDanmakuSettings()}
          danmakuCount={danmakuItems.length}
          danmakuFromCache={danmakuFromCache}
          danmakuLoading={danmakuLoading}
          danmakuSearchText={danmakuSearchText}
          onDanmakuSearchTextChange={setDanmakuSearchText}
          danmakuMatches={danmakuMatches}
          selectedDanmakuEpId={selectedDanmakuEpId}
          onSearchDanmaku={(q) => void searchDanmaku(q)}
          onSelectDanmakuEpisode={(epId, force) =>
            void loadDanmakuForEpisode(epId, force)
          }
          btStatus={btStatus}
          markedWatched={markedWatched}
          onStopBtStream={handleStopBtStream}
          onCopyText={(text, label) => {
            void navigator.clipboard.writeText(text)
            pushToast(label, 'success')
          }}
          onOpenFolder={(path) => void window.api.shell.openPath(path)}
        />
      </div>
    </div>
  )
}
