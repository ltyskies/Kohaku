import { useCallback, useEffect, useRef, useState } from 'react'
import Hls from 'hls.js'
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  FolderOpen,
  Link2,
  Loader2,
  Magnet,
  MessageSquare,
  MessageSquareOff,
  Play,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Square,
  Trash2,
  Tv,
  X
} from 'lucide-react'
import { DanmakuCanvas } from '@renderer/components/DanmakuCanvas'
import { GlassCard } from '@renderer/components/GlassCard'
import { useAppStore } from '@renderer/stores/useAppStore'
import { usePlayerStore } from '@renderer/stores/usePlayerStore'
import type {
  BtStreamStatus,
  DanmakuItem,
  DandanEpisodeMatch,
  MpvStatusEvent
} from '@shared/types'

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

export function PlayerPage() {
  const pushToast = useAppStore((s) => s.pushToast)
  const mediaTarget = usePlayerStore((s) => s.mediaTarget)
  const playKey = usePlayerStore((s) => s.playKey)
  const openInPlayer = usePlayerStore((s) => s.openInPlayer)
  const clearMediaTarget = usePlayerStore((s) => s.clearMediaTarget)
  const danmakuSettings = usePlayerStore((s) => s.danmakuSettings)
  const updateDanmakuSettings = usePlayerStore((s) => s.updateDanmakuSettings)

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const hlsRef = useRef<Hls | null>(null)
  const lastSavedAtRef = useRef<number>(0)
  const syncedNotifiedRef = useRef<boolean>(false)

  const [streamError, setStreamError] = useState<string | null>(null)
  const [streamReady, setStreamReady] = useState(false)
  const [playbackRate, setPlaybackRate] = useState(1)

  // 弹幕状态
  const [danmakuItems, setDanmakuItems] = useState<DanmakuItem[]>([])
  const [danmakuMatches, setDanmakuMatches] = useState<DandanEpisodeMatch[]>([])
  const [selectedDanmakuEpId, setSelectedDanmakuEpId] = useState<number | null>(null)
  const [danmakuSearchText, setDanmakuSearchText] = useState('')
  const [danmakuLoading, setDanmakuLoading] = useState(false)
  const [danmakuFromCache, setDanmakuFromCache] = useState(false)
  const [showDanmakuPanel, setShowDanmakuPanel] = useState(false)
  const [showDanmakuSettings, setShowDanmakuSettings] = useState(false)

  // 外部 MPV 状态
  const [mpvStatus, setMpvStatus] = useState<MpvStatusEvent>({
    running: false,
    positionSec: 0,
    durationSec: 0
  })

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
  const [btStartingCustom, setBtStartingCustom] = useState(false)

  // 快速直链 / 本地文件打开面板
  const [showQuickOpen, setShowQuickOpen] = useState(false)
  const [customUrl, setCustomUrl] = useState('')
  const [customReferer, setCustomReferer] = useState('')
  const [customTitle, setCustomTitle] = useState('')

  // 监听 MPV 状态推送
  useEffect(() => {
    void window.api.player.getMpvStatus().then(setMpvStatus)
    const unsubscribe = window.api.player.onMpvStatusChanged((status) => {
      setMpvStatus(status)
      if (status.error) {
        pushToast(status.error, 'error')
      }
      if (status.autoSyncedToBgm && !syncedNotifiedRef.current) {
        syncedNotifiedRef.current = true
        pushToast('MPV 观看进度已达阈值，已自动同步标记 Bangumi 已看', 'success')
      }
    })
    return unsubscribe
  }, [pushToast])

  // 监听内置 BT 边下边播状态推送
  useEffect(() => {
    if (typeof window.api?.anime?.getBtStreamStatus !== 'function') return
    void window.api.anime.getBtStreamStatus().then(setBtStatus)
    const unsubscribe = window.api.anime.onBtStatusChanged((status) => {
      setBtStatus(status)
    })
    return unsubscribe
  }, [])

  // 节流保存观看进度（每 10 秒）
  const persistProgress = useCallback(
    async (force = false) => {
      if (!mediaTarget?.bangumiSubjectId || !mediaTarget?.episodeId) return
      const video = videoRef.current
      if (!video) return
      const pos = video.currentTime || 0
      const dur = video.duration || 0
      if (!Number.isFinite(dur) || dur <= 0) return

      const now = Date.now()
      if (!force && now - lastSavedAtRef.current < 10000) return
      lastSavedAtRef.current = now

      try {
        const res = await window.api.player.saveWatchProgress({
          bangumiSubjectId: mediaTarget.bangumiSubjectId,
          episodeId: mediaTarget.episodeId,
          episodeSort: mediaTarget.episodeSort ?? null,
          lastSourceId: mediaTarget.sourceId ?? null,
          lastChannel: mediaTarget.channelName ?? null,
          positionSec: pos,
          durationSec: dur
        })
        if (res.autoSyncedToBgm && !syncedNotifiedRef.current) {
          syncedNotifiedRef.current = true
          pushToast('已达观看阈值，已自动同步标记 Bangumi 本话已看', 'success')
        } else if (res.syncError) {
          pushToast(res.syncError, 'error')
        }
      } catch {
        // 静默忽略单次写入错误
      }
    },
    [mediaTarget, pushToast]
  )

  // 加载视频流（hls.js / 原生 <video> + 防盗链 Header 注入）
  useEffect(() => {
    const video = videoRef.current
    if (!video || !mediaTarget?.url) return

    let disposed = false
    setStreamError(null)
    setStreamReady(false)
    syncedNotifiedRef.current = false
    lastSavedAtRef.current = 0

    const startPlayback = async () => {
      if (mediaTarget.headers && /^https?:\/\//i.test(mediaTarget.url)) {
        await window.api.player.setStreamHeaders(mediaTarget.url, mediaTarget.headers)
      } else {
        await window.api.player.clearStreamHeaders()
      }

      if (disposed) return

      if (hlsRef.current) {
        hlsRef.current.destroy()
        hlsRef.current = null
      }

      const isHls =
        mediaTarget.isHls ?? /\.m3u8(\?|#|$)/i.test(mediaTarget.url)

      const seekToStart = () => {
        if (
          typeof mediaTarget.startPositionSec === 'number' &&
          mediaTarget.startPositionSec > 2 &&
          video.duration &&
          mediaTarget.startPositionSec < video.duration - 5
        ) {
          video.currentTime = mediaTarget.startPositionSec
        }
        setStreamReady(true)
        void video.play().catch(() => {
          // 忽略自动播放策略限制
        })
      }

      if (isHls && Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          backBufferLength: 60
        })
        hlsRef.current = hls
        hls.loadSource(mediaTarget.url)
        hls.attachMedia(video)
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (!disposed) seekToStart()
        })
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (data.fatal && !disposed) {
            setStreamError(
              `HLS 播放出错 (${data.details})，可尝试切换其他线路或改用外部 MPV 播放`
            )
          }
        })
      } else {
        video.src = mediaTarget.url
        video.load()
        video.onloadedmetadata = () => {
          if (!disposed) seekToStart()
        }
        video.onerror = () => {
          if (!disposed) {
            setStreamError(
              mediaTarget.btSessionId
                ? '内置播放器无法直接解码该视频编码（常见于 10bit HEVC MKV）。你可以选择同番的 MP4 字幕组源、或打开缓存目录用系统播放器观看。'
                : '内置浏览器无法直接解码该流或容器格式（如 MKV/HEVC），可尝试切换 MP4 源或使用外部播放器打开。'
            )
          }
        }
      }
    }

    void startPlayback()

    return () => {
      disposed = true
      void persistProgress(true)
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
  }, [mediaTarget, playKey, persistProgress])

  // 应用窗口关闭前兜底保存当前观看进度
  useEffect(() => {
    const onBeforeUnload = () => {
      void persistProgress(true)
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [persistProgress])

  // 播放倍速同步
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackRate
    }
  }, [playbackRate])

  // 加载弹幕
  const loadDanmakuForEpisode = useCallback(
    async (episodeId: number, forceRefresh = false) => {
      setDanmakuLoading(true)
      try {
        const res = await window.api.player.getDanmakuComments(episodeId, forceRefresh)
        setSelectedDanmakuEpId(episodeId)
        setDanmakuItems(res.items)
        setDanmakuFromCache(res.fromCache)
        pushToast(
          `已加载 ${res.count} 条弹幕${res.fromCache ? '（本地缓存）' : ''}`,
          'success'
        )
      } catch (err) {
        pushToast(
          err instanceof Error ? `拉取弹幕失败：${err.message}` : '拉取弹幕失败',
          'error'
        )
      } finally {
        setDanmakuLoading(false)
      }
    },
    [pushToast]
  )

  const searchDanmaku = useCallback(
    async (animeName: string, episodeHint?: string, autoSelectFirst = false) => {
      const q = animeName.trim()
      if (!q) return
      setDanmakuLoading(true)
      try {
        const matches = await window.api.player.searchDanmakuEpisodes(q, episodeHint)
        setDanmakuMatches(matches)
        if (autoSelectFirst && matches.length > 0) {
          await loadDanmakuForEpisode(matches[0].episodeId)
        }
      } catch (err) {
        if (!autoSelectFirst) {
          pushToast(
            err instanceof Error ? `搜索弹幕失败：${err.message}` : '搜索弹幕失败',
            'error'
          )
        }
      } finally {
        setDanmakuLoading(false)
      }
    },
    [loadDanmakuForEpisode, pushToast]
  )

  // 当切换媒体目标时自动尝试匹配弹弹play 弹幕
  useEffect(() => {
    setDanmakuItems([])
    setDanmakuMatches([])
    setSelectedDanmakuEpId(null)
    if (!mediaTarget?.title) return

    setDanmakuSearchText(mediaTarget.title)
    const epHint =
      typeof mediaTarget.episodeSort === 'number'
        ? String(mediaTarget.episodeSort)
        : mediaTarget.episodeTitle
    void searchDanmaku(mediaTarget.title, epHint, true)
  }, [mediaTarget, searchDanmaku])

  // 一键切换外部 MPV
  const handleSwitchToMpv = async () => {
    if (!mediaTarget) return
    const currentPos = videoRef.current?.currentTime ?? mediaTarget.startPositionSec ?? 0
    videoRef.current?.pause()

    try {
      const fullTitle = mediaTarget.episodeTitle
        ? `${mediaTarget.title} - ${mediaTarget.episodeTitle}`
        : mediaTarget.title
      const status = await window.api.player.launchMpv({
        urlOrPath: mediaTarget.localFilePath || mediaTarget.url,
        title: fullTitle,
        startPositionSec: currentPos,
        headers: mediaTarget.headers,
        bangumiSubjectId: mediaTarget.bangumiSubjectId,
        episodeId: mediaTarget.episodeId,
        episodeSort: mediaTarget.episodeSort,
        sourceId: mediaTarget.sourceId,
        channelName: mediaTarget.channelName
      })
      setMpvStatus(status)
      pushToast('已移交外部 MPV 播放，主进程正在实时监听进度', 'success')
    } catch (err) {
      setMpvStatus({ running: false, positionSec: 0, durationSec: 0 })
      const msg =
        err instanceof Error
          ? err.message.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, '')
          : '启动 MPV 失败'
      pushToast(msg, 'error')
    }
  }

  const handlePickLocalVideo = async () => {
    try {
      const picked = await window.api.player.pickLocalVideo()
      if (!picked) return

      if (btStatus.active) {
        setBtStatus((prev) => ({
          ...prev,
          active: false,
          state: 'idle',
          downloadSpeedBytesPerSec: 0,
          uploadSpeedBytesPerSec: 0,
          peers: 0
        }))
        void window.api.anime.stopBtStream(false).catch(() => {})
      }

      const cleanTitle = picked.fileName.replace(/\.[^.]+$/, '') || '本地视频'
      openInPlayer({
        title: cleanTitle,
        url: picked.playUrl,
        localFilePath: picked.filePath,
        isHls: false
      })
      setShowQuickOpen(false)
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, '')
          : '打开本地视频失败'
      pushToast(msg, 'error')
    }
  }

  const handleOpenCustomUrl = async () => {
    const url = customUrl.trim()
    if (/^magnet:\?/i.test(url) || /\.torrent(\?|#|$)/i.test(url)) {
      setBtStartingCustom(true)
      try {
        const res = await window.api.anime.startBtStream({
          magnetOrTorrentUrl: url,
          title: customTitle.trim() || 'BT 磁力视频'
        })
        openInPlayer({
          title: customTitle.trim() || res.fileName,
          episodeTitle: res.fileName,
          url: res.streamUrl,
          isHls: false,
          btSessionId: res.sessionId,
          btMagnetUrl: res.magnetUrl,
          btCacheDir: res.cacheDir,
          btFileName: res.fileName
        })
        setShowQuickOpen(false)
        pushToast(`已建立 BT 流：${res.fileName}`, 'success')
      } catch (err) {
        pushToast(err instanceof Error ? err.message : '解析磁力/种子失败', 'error')
      } finally {
        setBtStartingCustom(false)
      }
      return
    }

    if (!/^https?:\/\//i.test(url)) {
      pushToast('请输入有效的视频流 URL（.m3u8 / .mp4）或磁力链接（magnet:?）', 'error')
      return
    }
    if (btStatus.active) {
      setBtStatus((prev) => ({
        ...prev,
        active: false,
        state: 'idle',
        downloadSpeedBytesPerSec: 0,
        uploadSpeedBytesPerSec: 0,
        peers: 0
      }))
      void window.api.anime.stopBtStream(false).catch(() => {})
    }
    openInPlayer({
      title: customTitle.trim() || '在线视频流',
      url,
      isHls: /\.m3u8(\?|#|$)/i.test(url),
      headers: customReferer.trim() ? { referer: customReferer.trim() } : undefined
    })
    setShowQuickOpen(false)
  }

  const handleCloseVideo = async () => {
    void persistProgress(true)
    if (hlsRef.current) {
      hlsRef.current.destroy()
      hlsRef.current = null
    }
    const video = videoRef.current
    if (video) {
      video.onloadedmetadata = null
      video.onerror = null
      video.pause()
      video.removeAttribute('src')
      video.load()
    }
    const wasBt = Boolean(mediaTarget?.btSessionId)
    setStreamError(null)
    setStreamReady(false)
    setDanmakuItems([])
    setDanmakuMatches([])
    setSelectedDanmakuEpId(null)
    clearMediaTarget()
    void window.api.player.clearStreamHeaders()

    if (wasBt || btStatus.active) {
      setBtStatus((prev) => ({
        ...prev,
        active: false,
        state: 'idle',
        downloadSpeedBytesPerSec: 0,
        uploadSpeedBytesPerSec: 0,
        peers: 0
      }))
      try {
        await window.api.anime.stopBtStream(false)
      } catch {
        // 忽略后台已停止的情况
      }
    }
  }

  const handleSelectBtFile = async (fileIndex: number) => {
    if (!mediaTarget) return
    try {
      const res = await window.api.anime.selectBtStreamFile(fileIndex)
      openInPlayer({
        ...mediaTarget,
        episodeTitle: res.fileName,
        url: res.streamUrl,
        btFileName: res.fileName,
        startPositionSec: 0
      })
      pushToast(`已切换至种子内文件：${res.fileName}`, 'success')
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '切换文件失败', 'error')
    }
  }

  const handleStopBtStream = async (removeCache: boolean) => {
    // 若当前正在播放该 BT 流，立即中断 <video> 解析并清空播放状态，避免流关闭后误触发解码失败提示
    if (mediaTarget?.btSessionId) {
      const video = videoRef.current
      if (video) {
        video.onerror = null
        video.onloadedmetadata = null
        video.pause()
        video.removeAttribute('src')
        video.load()
      }
      setStreamError(null)
      setStreamReady(false)
      clearMediaTarget()
    }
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
      pushToast(removeCache ? '已停止 BT 流并清理缓存' : '已停止 BT 流', 'info')
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '停止 BT 失败', 'error')
    }
  }

  return (
    <div className="flex w-full flex-col gap-5 pb-8">
      {/* 顶部标题与操作栏 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-bold text-[var(--text-primary)]">
            {mediaTarget
              ? `${mediaTarget.title}${mediaTarget.episodeTitle ? ` · ${mediaTarget.episodeTitle}` : ''}`
              : '播放器'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowQuickOpen((v) => !v)
              setShowDanmakuPanel(false)
              setShowDanmakuSettings(false)
            }}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition cursor-pointer ${
              showQuickOpen
                ? 'border-[var(--accent-color)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                : 'border-[var(--glass-border)] bg-[var(--glass-surface-strong)] text-[var(--text-primary)] hover:border-[var(--accent-color)]'
            }`}
          >
            <Link2 className="h-3.5 w-3.5" />
            打开流 / 本地视频
          </button>

          <button
            type="button"
            onClick={() => updateDanmakuSettings({ enabled: !danmakuSettings.enabled })}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition cursor-pointer ${
              danmakuSettings.enabled
                ? 'border-[var(--accent-color)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                : 'border-[var(--glass-border)] bg-[var(--glass-surface)] text-[var(--text-muted)]'
            }`}
          >
            {danmakuSettings.enabled ? (
              <MessageSquare className="h-3.5 w-3.5" />
            ) : (
              <MessageSquareOff className="h-3.5 w-3.5" />
            )}
            弹幕 {danmakuItems.length > 0 ? `(${danmakuItems.length})` : ''}
          </button>

          <button
            type="button"
            onClick={() => {
              setShowDanmakuPanel((v) => !v)
              setShowDanmakuSettings(false)
              setShowQuickOpen(false)
            }}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition cursor-pointer ${
              showDanmakuPanel
                ? 'border-[var(--accent-color)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                : 'border-[var(--glass-border)] bg-[var(--glass-surface)] text-[var(--text-primary)] hover:border-[var(--accent-color)]'
            }`}
          >
            <Search className="h-3.5 w-3.5" />
            匹配弹幕
          </button>

          <button
            type="button"
            onClick={() => {
              setShowDanmakuSettings((v) => !v)
              setShowDanmakuPanel(false)
              setShowQuickOpen(false)
            }}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition cursor-pointer ${
              showDanmakuSettings
                ? 'border-[var(--accent-color)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                : 'border-[var(--glass-border)] bg-[var(--glass-surface)] text-[var(--text-primary)] hover:border-[var(--accent-color)]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            弹幕设置
          </button>

          {mediaTarget && (
            <>
              <button
                type="button"
                onClick={() => void handleSwitchToMpv()}
                className="flex items-center gap-1.5 rounded-lg bg-[var(--accent-color)] px-3.5 py-1.5 text-xs font-medium text-white shadow-sm transition hover:brightness-110 cursor-pointer"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                切换至 MPV 播放
              </button>
              <button
                type="button"
                onClick={() => void handleCloseVideo()}
                className="flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-300 transition hover:bg-rose-500/20 cursor-pointer"
                title="关闭当前视频并返回空白播放器"
              >
                <X className="h-3.5 w-3.5" />
                关闭视频
              </button>
            </>
          )}
        </div>
      </div>

      {/* 外部 MPV 运行状态横幅 */}
      {mpvStatus.running && (
        <GlassCard className="flex flex-wrap items-center justify-between gap-3 border-[var(--accent-color)]/60 bg-[var(--accent-soft)] px-4 py-3">
          <div className="flex items-center gap-3">
            <Tv className="h-4 w-4 text-[var(--accent-color)]" />
            <div className="text-xs">
              <div className="font-medium text-[var(--text-primary)]">
                外部 MPV 正在播放：{mpvStatus.title || '未知标题'}
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-[var(--text-secondary)]">
                <span>
                  实时进度：{formatTime(mpvStatus.positionSec)} /{' '}
                  {formatTime(mpvStatus.durationSec)}
                </span>
                {mpvStatus.autoSyncedToBgm && (
                  <span className="inline-flex items-center gap-1 text-emerald-400">
                    <CheckCircle2 className="h-3 w-3" /> 已同步 Bangumi
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              void window.api.player.stopMpv().finally(() => {
                setMpvStatus({ running: false, positionSec: 0, durationSec: 0 })
              })
            }}
            className="flex items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-1 text-xs text-rose-200 transition hover:bg-rose-500/25 cursor-pointer"
          >
            <Square className="h-3 w-3" /> 结束 MPV
          </button>
        </GlassCard>
      )}

      {/* 播放器主区域（位置与宽度保持固定，避免展开下方配置面板时跳动或缩放） */}
      <GlassCard className="overflow-hidden p-0">
            <div className="relative aspect-video w-full bg-black">
              {mediaTarget ? (
                <>
                  <video
                    key={playKey}
                    ref={videoRef}
                    controls
                    playsInline
                    onTimeUpdate={() => void persistProgress(false)}
                    onPause={() => void persistProgress(true)}
                    onEnded={() => void persistProgress(true)}
                    className="h-full w-full bg-black"
                  />
                  <DanmakuCanvas
                    videoRef={videoRef}
                    items={danmakuItems}
                    settings={danmakuSettings}
                  />

                  {!streamReady && !streamError && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/45">
                      <div className="flex items-center gap-2 rounded-full bg-black/70 px-4 py-2 text-xs text-white">
                        <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-color)]" />
                        正在缓冲视频流...
                      </div>
                    </div>
                  )}

                  {streamError && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/80 p-6 text-center">
                      <p className="max-w-md text-sm text-rose-300">{streamError}</p>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        {(mediaTarget.btCacheDir || btStatus.cacheDir) && (
                          <button
                            type="button"
                            onClick={() =>
                              void window.api.shell.openPath(
                                (mediaTarget.btCacheDir || btStatus.cacheDir)!
                              )
                            }
                            className="flex items-center gap-1.5 rounded-lg bg-[var(--accent-color)] px-4 py-2 text-xs font-medium text-white"
                          >
                            <FolderOpen className="h-3.5 w-3.5" /> 打开缓存目录
                          </button>
                        )}
                        {(mediaTarget.btMagnetUrl || btStatus.magnetUrl) && (
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard.writeText(
                                (mediaTarget.btMagnetUrl || btStatus.magnetUrl)!
                              )
                              pushToast('已复制磁力链接', 'success')
                            }}
                            className="flex items-center gap-1.5 rounded-lg border border-[var(--glass-border)] bg-white/10 px-4 py-2 text-xs font-medium text-white"
                          >
                            <Copy className="h-3.5 w-3.5" /> 复制磁力链接
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleSwitchToMpv()}
                          className="flex items-center gap-1.5 rounded-lg border border-[var(--glass-border)] bg-white/5 px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-white/10"
                        >
                          <ExternalLink className="h-3.5 w-3.5" /> 外部 MPV 打开
                        </button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-color)]">
                    <Play className="h-7 w-7" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      当前未加载播放流
                    </p>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      请从「追番」页面选择番剧与集数，或直接打开在线流 URL / 本地视频
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => useAppStore.getState().setActivePage('anime')}
                      className="rounded-lg bg-[var(--accent-color)] px-4 py-2 text-xs font-medium text-white hover:brightness-110"
                    >
                      前往追番页选集
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowQuickOpen(true)}
                      className="rounded-lg border border-[var(--glass-border)] bg-[var(--glass-surface)] px-4 py-2 text-xs text-[var(--text-primary)] hover:border-[var(--accent-color)]"
                    >
                      输入视频流 URL
                    </button>
                    <button
                      type="button"
                      onClick={() => void handlePickLocalVideo()}
                      className="rounded-lg border border-[var(--glass-border)] bg-[var(--glass-surface)] px-4 py-2 text-xs text-[var(--text-primary)] hover:border-[var(--accent-color)]"
                    >
                      本地视频
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 底部快捷倍速与状态条 */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--glass-border)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
              <div className="flex items-center gap-2">
                <span>倍速：</span>
                {[0.75, 1, 1.25, 1.5, 2].map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => setPlaybackRate(rate)}
                    className={`rounded px-2 py-0.5 transition ${
                      playbackRate === rate
                        ? 'bg-[var(--accent-color)] text-white'
                        : 'hover:bg-white/10'
                    }`}
                  >
                    {rate}x
                  </button>
                ))}
              </div>

            <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
              {mediaTarget?.bangumiSubjectId && mediaTarget?.episodeId ? (
                <span>已关联 Bangumi · 播放达阈值自动同步已看</span>
              ) : (
                <span>未关联 Bangumi 集数</span>
              )}
            </div>
          </div>
      </GlassCard>

      {/* 内置 BT 缓冲进度条 */}
      {btStatus.active && (
        <GlassCard className="space-y-2 border-emerald-400/40 bg-emerald-500/10 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <Magnet className="h-4 w-4 shrink-0 text-emerald-300" />
              <div className="min-w-0 text-xs">
                <div className="truncate font-medium text-[var(--text-primary)]">
                  {btStatus.fileName || '正在获取种子元数据...'}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-secondary)]">
                  <span>
                    状态：
                    {btStatus.state === 'fetching_metadata'
                      ? '解析元数据'
                      : btStatus.state === 'ready'
                        ? '已完整缓存'
                        : btStatus.state === 'streaming'
                          ? '播放中'
                          : '缓冲中'}
                  </span>
                  <span className="text-emerald-300">
                    ↓ {formatSpeed(btStatus.downloadSpeedBytesPerSec)}
                  </span>
                  <span>节点 {btStatus.peers} Peers</span>
                  <span>
                    已缓冲 {formatSize(btStatus.downloadedBytes)} /{' '}
                    {formatSize(btStatus.fileSize)} ({Math.round(btStatus.progress * 100)}%)
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {btStatus.files.filter((f) => f.isVideo).length > 1 && (
                <select
                  value={btStatus.fileIndex}
                  onChange={(e) => void handleSelectBtFile(Number(e.target.value))}
                  className="max-w-[200px] rounded-lg border border-[var(--glass-border)] bg-black/40 px-2 py-1 text-[11px] text-[var(--text-primary)] outline-none"
                >
                  {btStatus.files
                    .filter((f) => f.isVideo)
                    .map((f) => (
                      <option key={f.index} value={f.index} className="bg-zinc-900">
                        {f.name}
                      </option>
                    ))}
                </select>
              )}

              {btStatus.magnetUrl && (
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(btStatus.magnetUrl!)
                    pushToast('已复制磁力链接', 'success')
                  }}
                  className="flex items-center gap-1 rounded-lg border border-[var(--glass-border)] bg-white/5 px-2.5 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-white/10"
                >
                  <Copy className="h-3 w-3" /> 复制磁力
                </button>
              )}

              {btStatus.cacheDir && (
                <button
                  type="button"
                  onClick={() => void window.api.shell.openPath(btStatus.cacheDir!)}
                  className="flex items-center gap-1 rounded-lg border border-[var(--glass-border)] bg-white/5 px-2.5 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-white/10"
                >
                  <FolderOpen className="h-3 w-3" /> 缓存目录
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleStopBtStream(true)}
                className="flex items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 text-[11px] text-rose-200 hover:bg-rose-500/25"
              >
                <Trash2 className="h-3 w-3" /> 停止并清缓存
              </button>
            </div>
          </div>

          <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full bg-emerald-400 transition-all duration-500"
              style={{ width: `${Math.min(100, Math.round(btStatus.progress * 100))}%` }}
            />
          </div>
        </GlassCard>
      )}

      {/* 下方配置面板：快速打开流 / 本地文件 */}
      {showQuickOpen && (
        <GlassCard className="p-4">
          <h2 className="mb-3 text-sm font-semibold text-[var(--text-primary)]">
            打开在线流 / 本地视频
          </h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <input
              type="text"
              value={customUrl}
              onChange={(e) => setCustomUrl(e.target.value)}
              placeholder="输入 .m3u8 / .mp4 视频流 URL 或 magnet:? 磁力链接"
              className="rounded-lg border border-[var(--glass-border)] bg-black/25 px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-color)] md:col-span-2"
            />
            <input
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="标题（可选，用于自动匹配弹幕）"
              className="rounded-lg border border-[var(--glass-border)] bg-black/25 px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-color)]"
            />
            <input
              type="text"
              value={customReferer}
              onChange={(e) => setCustomReferer(e.target.value)}
              placeholder="防盗链 Referer（可选，主进程自动注入）"
              className="rounded-lg border border-[var(--glass-border)] bg-black/25 px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-color)] md:col-span-2"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={btStartingCustom}
                onClick={() => void handleOpenCustomUrl()}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--accent-color)] px-3 py-2 text-xs font-medium text-white hover:brightness-110 disabled:opacity-50"
              >
                {btStartingCustom ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}{' '}
                播放
              </button>
              <button
                type="button"
                onClick={() => void handlePickLocalVideo()}
                className="flex items-center gap-1.5 rounded-lg border border-[var(--glass-border)] bg-[var(--glass-surface)] px-3 py-2 text-xs text-[var(--text-primary)] hover:border-[var(--accent-color)]"
                title="选择本地视频并在内置播放器播放"
              >
                <FolderOpen className="h-3.5 w-3.5" /> 本地视频
              </button>
            </div>
          </div>
        </GlassCard>
      )}

      {/* 下方配置面板：弹弹play 弹幕匹配 */}
      {showDanmakuPanel && (
        <GlassCard className="flex flex-col gap-3 p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              弹弹play 弹幕匹配
            </h2>
            {selectedDanmakuEpId && (
              <button
                type="button"
                onClick={() => void loadDanmakuForEpisode(selectedDanmakuEpId, true)}
                className="flex items-center gap-1 text-xs text-[var(--accent-color)] hover:underline"
              >
                <RefreshCw className="h-3 w-3" /> 刷新缓存
              </button>
            )}
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={danmakuSearchText}
              onChange={(e) => setDanmakuSearchText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void searchDanmaku(danmakuSearchText)
              }}
              placeholder="输入番剧名检索弹弹play..."
              className="flex-1 rounded-lg border border-[var(--glass-border)] bg-black/25 px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-color)]"
            />
            <button
              type="button"
              onClick={() => void searchDanmaku(danmakuSearchText)}
              disabled={danmakuLoading}
              className="rounded-lg bg-[var(--accent-color)] px-4 py-1.5 text-xs font-medium text-white disabled:opacity-50"
            >
              {danmakuLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : '搜索'}
            </button>
          </div>

          {selectedDanmakuEpId && (
            <div className="rounded-lg bg-white/5 px-3 py-2 text-[11px] text-[var(--text-secondary)]">
              当前弹幕池 #{selectedDanmakuEpId} · 共 {danmakuItems.length} 条
              {danmakuFromCache ? '（来自本地缓存）' : ''}
            </div>
          )}

          <div className="max-h-72 overflow-y-auto pr-1">
            {danmakuMatches.length === 0 ? (
              <p className="py-5 text-center text-xs text-[var(--text-muted)]">
                输入番剧中文/日文名并搜索，点击对应集数即可挂载弹幕
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {danmakuMatches.map((m) => (
                  <button
                    key={m.episodeId}
                    type="button"
                    onClick={() => void loadDanmakuForEpisode(m.episodeId)}
                    className={`w-full rounded-lg border px-3 py-2 text-left text-xs transition ${
                      selectedDanmakuEpId === m.episodeId
                        ? 'border-[var(--accent-color)] bg-[var(--accent-soft)]'
                        : 'border-[var(--glass-border)] bg-black/15 hover:border-[var(--accent-color)]/60'
                    }`}
                  >
                    <div className="truncate font-medium text-[var(--text-primary)]">
                      {m.animeTitle}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]">
                      {m.episodeTitle}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </GlassCard>
      )}

      {/* 下方配置面板：弹幕显示与屏蔽词设置 */}
      {showDanmakuSettings && (
        <GlassCard className="flex flex-col gap-4 p-4">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Canvas 弹幕外观与屏蔽
          </h2>

          <div className="grid grid-cols-1 gap-5 text-xs md:grid-cols-2">
            <div className="space-y-3">
              <div>
                <div className="mb-1 flex justify-between text-[var(--text-secondary)]">
                  <span>不透明度</span>
                  <span>{Math.round(danmakuSettings.opacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={1}
                  step={0.05}
                  value={danmakuSettings.opacity}
                  onChange={(e) =>
                    updateDanmakuSettings({ opacity: Number(e.target.value) })
                  }
                  className="w-full accent-[var(--accent-color)]"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-[var(--text-secondary)]">
                  <span>字号大小</span>
                  <span>{danmakuSettings.fontSize}px</span>
                </div>
                <input
                  type="range"
                  min={16}
                  max={34}
                  step={1}
                  value={danmakuSettings.fontSize}
                  onChange={(e) =>
                    updateDanmakuSettings({ fontSize: Number(e.target.value) })
                  }
                  className="w-full accent-[var(--accent-color)]"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-[var(--text-secondary)]">
                  <span>滚动速度</span>
                  <span>{danmakuSettings.speed.toFixed(1)}x</span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={2.0}
                  step={0.1}
                  value={danmakuSettings.speed}
                  onChange={(e) =>
                    updateDanmakuSettings({ speed: Number(e.target.value) })
                  }
                  className="w-full accent-[var(--accent-color)]"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-[var(--text-secondary)]">
                  <span>显示区域</span>
                  <span>{Math.round(danmakuSettings.areaRatio * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={1}
                  step={0.05}
                  value={danmakuSettings.areaRatio}
                  onChange={(e) =>
                    updateDanmakuSettings({ areaRatio: Number(e.target.value) })
                  }
                  className="w-full accent-[var(--accent-color)]"
                />
              </div>
            </div>

            <div className="flex flex-col">
              <label className="mb-1 block text-[var(--text-secondary)]">
                关键词 / 正则屏蔽（每行一条，正则请使用 /pattern/）
              </label>
              <textarea
                rows={6}
                value={danmakuSettings.blockRulesText}
                onChange={(e) =>
                  updateDanmakuSettings({ blockRulesText: e.target.value })
                }
                placeholder={'剧透\n/刷屏+/'}
                className="flex-1 rounded-lg border border-[var(--glass-border)] bg-black/25 p-2.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-color)]"
              />
            </div>
          </div>
        </GlassCard>
      )}
    </div>
  )
}
