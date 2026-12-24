import { randomUUID } from 'crypto'
import type { BrowserWindow } from 'electron'
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'fs'
import http, { type IncomingMessage, type ServerResponse } from 'http'
import path from 'path'
import torrentStream, {
  type TorrentStreamEngine,
  type TorrentStreamFile
} from 'torrent-stream'
import { fetchBuffer } from '@main/services/api/http'
import { resolveInstallSubdir } from '@main/services/paths'
import { formatUserError } from '@shared/utils/error-message'
import { getSettingsBundle } from '@main/services/settings'
import { IPC_CHANNELS } from '@shared/ipc-channels'
import type {
  BtCacheStats,
  BtStreamFileInfo,
  BtStreamStartInput,
  BtStreamStartResult,
  BtStreamState,
  BtStreamStatus
} from '@shared/types'
import { parseEpisodeGuess } from './bt-sources'

const VIDEO_EXTS = new Set(['.mp4', '.mkv', '.webm', '.mov', '.m4v', '.avi', '.ts', '.flv'])
const EXTRA_TRACKERS = [
  'udp://tracker.opentrackr.org:1337/announce',
  'udp://open.stealth.si:80/announce',
  'udp://tracker.torrent.eu.org:451/announce',
  'udp://exodus.desync.com:6969/announce',
  'udp://tracker.dler.org:6969/announce',
  'https://tracker.moeblog.cn:443/announce',
  'http://tr.bangumi.moe:6969/announce'
]

const METADATA_TIMEOUT_MS = 35000

interface ActiveBtSession {
  sessionId: string
  engine: TorrentStreamEngine
  cacheDir: string
  magnetUrl: string | null
  files: BtStreamFileInfo[]
  selectedFileIndex: number
  state: BtStreamState
  error?: string
  hasClientStreamed: boolean
}

let httpServer: http.Server | null = null
let httpPort = 0
let activeSession: ActiveBtSession | null = null
let statusTimer: ReturnType<typeof setInterval> | null = null
let mainWindowGetter: (() => BrowserWindow | null) | null = null

export function setBtStatusWindowGetter(getter: () => BrowserWindow | null): void {
  mainWindowGetter = getter
}

export function getBtCacheRoot(): string {
  let customDir = ''
  try {
    customDir = getSettingsBundle().tools.btCacheDir.trim()
  } catch {
    // 数据库尚未初始化时回退默认目录
  }

  if (customDir) {
    try {
      const resolved = path.resolve(customDir)
      if (!existsSync(resolved)) {
        mkdirSync(resolved, { recursive: true })
      }
      return resolved
    } catch {
      // 自定义目录不可写时回退默认目录
    }
  }

  return resolveInstallSubdir('bt-cache')
}

function measureEntry(targetPath: string): { bytes: number; latestMtimeMs: number } {
  try {
    const st = statSync(targetPath)
    if (!st.isDirectory()) {
      return { bytes: st.size, latestMtimeMs: st.mtimeMs }
    }
    let bytes = 0
    let latestMtimeMs = st.mtimeMs
    const children = readdirSync(targetPath)
    for (const child of children) {
      const sub = measureEntry(path.join(targetPath, child))
      bytes += sub.bytes
      if (sub.latestMtimeMs > latestMtimeMs) {
        latestMtimeMs = sub.latestMtimeMs
      }
    }
    return { bytes, latestMtimeMs }
  } catch {
    return { bytes: 0, latestMtimeMs: 0 }
  }
}

export function getBtCacheStats(): BtCacheStats {
  const cacheRoot = getBtCacheRoot()
  if (!existsSync(cacheRoot)) {
    return { cacheRoot, totalBytes: 0, entryCount: 0 }
  }

  let totalBytes = 0
  let entryCount = 0
  try {
    const names = readdirSync(cacheRoot)
    for (const name of names) {
      const fullPath = path.join(cacheRoot, name)
      const metrics = measureEntry(fullPath)
      totalBytes += metrics.bytes
      entryCount += 1
    }
  } catch {
    // ignore read error
  }

  return { cacheRoot, totalBytes, entryCount }
}

/**
 * 按设置中的过期天数（TTL）与容量上限（LRU）自动清理过期 BT 缓存。
 * 正在活跃播放的会话目录始终跳过。
 */
export function pruneBtCache(): { removedCount: number; freedBytes: number } {
  let retentionDays = 7
  let maxSizeGb = 10
  try {
    const { tools } = getSettingsBundle()
    retentionDays = tools.btCacheRetentionDays
    maxSizeGb = tools.btCacheMaxSizeGb
  } catch {
    return { removedCount: 0, freedBytes: 0 }
  }

  const cacheRoot = getBtCacheRoot()
  if (!existsSync(cacheRoot)) {
    return { removedCount: 0, freedBytes: 0 }
  }

  const activeName = activeSession?.sessionId ?? null
  const entries: Array<{ name: string; fullPath: string; bytes: number; latestMtimeMs: number }> =
    []

  try {
    for (const name of readdirSync(cacheRoot)) {
      if (activeName && name === activeName) continue
      const fullPath = path.join(cacheRoot, name)
      const metrics = measureEntry(fullPath)
      entries.push({ name, fullPath, ...metrics })
    }
  } catch {
    return { removedCount: 0, freedBytes: 0 }
  }

  let removedCount = 0
  let freedBytes = 0
  const now = Date.now()
  const remaining: typeof entries = []

  // 1. 按时间过期策略清理（0 = 切集/退出即清；>0 = 超过 N 天清理；-1 = 永不按时间清理）
  for (const item of entries) {
    const shouldExpire =
      retentionDays === 0 ||
      (retentionDays > 0 && now - item.latestMtimeMs > retentionDays * 24 * 3600 * 1000)

    if (shouldExpire) {
      try {
        rmSync(item.fullPath, { recursive: true, force: true })
        removedCount += 1
        freedBytes += item.bytes
      } catch {
        remaining.push(item)
      }
    } else {
      remaining.push(item)
    }
  }

  // 2. 按容量上限清理（超出上限时优先淘汰最旧的缓存目录）
  if (maxSizeGb > 0) {
    const limitBytes = maxSizeGb * 1024 * 1024 * 1024
    let totalBytes = remaining.reduce((sum, e) => sum + e.bytes, 0)
    if (totalBytes > limitBytes) {
      remaining.sort((a, b) => a.latestMtimeMs - b.latestMtimeMs)
      for (const item of remaining) {
        if (totalBytes <= limitBytes) break
        try {
          rmSync(item.fullPath, { recursive: true, force: true })
          totalBytes -= item.bytes
          removedCount += 1
          freedBytes += item.bytes
        } catch {
          // 忽略被占用的文件
        }
      }
    }
  }

  return { removedCount, freedBytes }
}

function getVideoMimeType(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase()
  switch (ext) {
    case '.mp4':
    case '.m4v':
      return 'video/mp4'
    case '.mkv':
      return 'video/x-matroska'
    case '.webm':
      return 'video/webm'
    case '.mov':
      return 'video/quicktime'
    case '.ts':
      return 'video/mp2t'
    case '.avi':
      return 'video/x-msvideo'
    default:
      return 'application/octet-stream'
  }
}

function isVideoFile(fileName: string): boolean {
  return VIDEO_EXTS.has(path.extname(fileName).toLowerCase())
}

function pickBestVideoFileIndex(
  files: BtStreamFileInfo[],
  preferredEpisodeSort?: number | null,
  explicitIndex?: number
): number {
  if (
    typeof explicitIndex === 'number' &&
    explicitIndex >= 0 &&
    explicitIndex < files.length
  ) {
    return explicitIndex
  }

  const videoFiles = files.filter((f) => f.isVideo)
  if (videoFiles.length === 0) {
    // 兜底选体积最大的文件
    let maxIdx = 0
    for (let i = 1; i < files.length; i++) {
      if (files[i].length > files[maxIdx].length) maxIdx = i
    }
    return maxIdx
  }

  // 过滤预告/OP/ED/Sample（若还有其他正片）
  const mainVideos = videoFiles.filter(
    (f) => !/\b(ncop|nced|pv|cm|sample|menu|creditless)\b/i.test(f.name)
  )
  const pool = mainVideos.length > 0 ? mainVideos : videoFiles

  if (typeof preferredEpisodeSort === 'number' && Number.isFinite(preferredEpisodeSort)) {
    const matched = pool.find((f) => f.episodeGuess === preferredEpisodeSort)
    if (matched) return matched.index
  }

  // 优先选体积最大的 MP4（内置播放器兼容性最好），否则体积最大的视频
  const sorted = [...pool].sort((a, b) => {
    const aMp4 = path.extname(a.name).toLowerCase() === '.mp4' ? 1 : 0
    const bMp4 = path.extname(b.name).toLowerCase() === '.mp4' ? 1 : 0
    if (aMp4 !== bMp4 && Math.abs(a.length - b.length) < Math.max(a.length, b.length) * 0.4) {
      return bMp4 - aMp4
    }
    return b.length - a.length
  })

  return sorted[0].index
}

function buildStatusSnapshot(): BtStreamStatus {
  if (!activeSession) {
    return {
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
    }
  }

  const file = activeSession.files[activeSession.selectedFileIndex]
  const fileSize = file?.length ?? 0
  const downloaded = activeSession.engine.swarm?.downloaded ?? 0
  const dlSpeed =
    typeof activeSession.engine.swarm?.downloadSpeed === 'function'
      ? activeSession.engine.swarm.downloadSpeed()
      : 0
  const ulSpeed =
    typeof activeSession.engine.swarm?.uploadSpeed === 'function'
      ? activeSession.engine.swarm.uploadSpeed()
      : 0
  const peers = activeSession.engine.swarm?.wires?.length ?? 0
  const progress = fileSize > 0 ? Math.min(1, downloaded / fileSize) : 0

  let computedState = activeSession.state
  if (computedState !== 'error' && computedState !== 'fetching_metadata') {
    if (progress >= 0.995) {
      computedState = 'ready'
    } else if (activeSession.hasClientStreamed || downloaded > 2 * 1024 * 1024) {
      computedState = 'streaming'
    } else {
      computedState = 'buffering'
    }
  }

  return {
    active: true,
    sessionId: activeSession.sessionId,
    state: computedState,
    fileName: file?.name ?? null,
    fileIndex: activeSession.selectedFileIndex,
    fileSize,
    downloadedBytes: downloaded,
    downloadSpeedBytesPerSec: Math.max(0, Math.round(dlSpeed)),
    uploadSpeedBytesPerSec: Math.max(0, Math.round(ulSpeed)),
    peers,
    progress,
    cacheDir: activeSession.cacheDir,
    magnetUrl: activeSession.magnetUrl,
    files: activeSession.files,
    error: activeSession.error
  }
}

function broadcastStatus(): void {
  const win = mainWindowGetter?.()
  if (!win || win.isDestroyed()) return
  win.webContents.send(IPC_CHANNELS.ANIME_BT_STATUS_CHANGED, buildStatusSnapshot())
}

function startStatusTimer(): void {
  stopStatusTimer()
  statusTimer = setInterval(() => {
    broadcastStatus()
  }, 1000)
}

function stopStatusTimer(): void {
  if (statusTimer) {
    clearInterval(statusTimer)
    statusTimer = null
  }
}

function handleStreamHttpRequest(req: IncomingMessage, res: ServerResponse): void {
  const urlPath = (req.url ?? '').split('?')[0]
  const match = urlPath.match(/^\/bt\/([^/]+)\/(\d+)$/)
  if (!match || !activeSession || activeSession.sessionId !== match[1]) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('BT stream session not found')
    return
  }

  const fileIdx = Number.parseInt(match[2], 10)
  const file: TorrentStreamFile | undefined = activeSession.engine.files[fileIdx]
  if (!file) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Video file not found in torrent')
    return
  }

  const totalSize = file.length
  const contentType = getVideoMimeType(file.name)
  const rangeHeader = req.headers.range

  activeSession.hasClientStreamed = true

  if (req.method === 'HEAD') {
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': totalSize,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store'
    })
    res.end()
    return
  }

  if (rangeHeader) {
    const rangeMatch = rangeHeader.match(/bytes=(\d*)-(\d*)/)
    if (!rangeMatch) {
      res.writeHead(416, { 'Content-Range': `bytes */${totalSize}` })
      res.end()
      return
    }
    const start = rangeMatch[1] ? Number.parseInt(rangeMatch[1], 10) : 0
    const end = rangeMatch[2]
      ? Math.min(Number.parseInt(rangeMatch[2], 10), totalSize - 1)
      : totalSize - 1

    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start < 0 ||
      start >= totalSize ||
      start > end
    ) {
      res.writeHead(416, { 'Content-Range': `bytes */${totalSize}` })
      res.end()
      return
    }

    const chunkSize = end - start + 1
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${totalSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': contentType,
      'Cache-Control': 'no-store'
    })

    const stream = file.createReadStream({ start, end })
    stream.on('error', () => {
      if (!res.writableEnded) res.end()
    })
    res.on('close', () => {
      stream.destroy()
    })
    stream.pipe(res)
    return
  }

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': totalSize,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store'
  })

  const stream = file.createReadStream()
  stream.on('error', () => {
    if (!res.writableEnded) res.end()
  })
  res.on('close', () => {
    stream.destroy()
  })
  stream.pipe(res)
}

async function ensureHttpServer(): Promise<number> {
  if (httpServer && httpPort > 0) return httpPort

  return await new Promise<number>((resolve, reject) => {
    const server = http.createServer(handleStreamHttpRequest)
    server.on('error', (err) => {
      reject(err)
    })
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      if (!addr || typeof addr === 'string') {
        reject(new Error('无法启动本地 BT 流媒体端口'))
        return
      }
      httpServer = server
      httpPort = addr.port
      resolve(httpPort)
    })
  })
}

async function destroyActiveEngine(removeCache: boolean): Promise<void> {
  stopStatusTimer()
  const prev = activeSession
  activeSession = null
  if (!prev) return

  await new Promise<void>((resolve) => {
    try {
      prev.engine.destroy(() => resolve())
      setTimeout(resolve, 1500)
    } catch {
      resolve()
    }
  })

  if (removeCache && prev.cacheDir && existsSync(prev.cacheDir)) {
    try {
      rmSync(prev.cacheDir, { recursive: true, force: true })
    } catch {
      // 忽略 Windows 文件锁暂未释放的情况
    }
  }
}

function selectEngineFile(session: ActiveBtSession, targetIndex: number): void {
  session.engine.files.forEach((f, idx) => {
    if (idx === targetIndex) {
      f.select()
    } else {
      f.deselect()
    }
  })
  session.selectedFileIndex = targetIndex
}

export async function startBtStream(
  input: BtStreamStartInput
): Promise<BtStreamStartResult> {
  const raw = input.magnetOrTorrentUrl.trim()
  if (!raw) {
    throw new Error('缺少磁力链接或种子地址')
  }

  // 先停止已有会话：若策略为「切集/退出时立即清理」(0) 则立即删除上次缓存，否则保留并交由过期/容量策略管理
  const retentionDays = getSettingsBundle().tools.btCacheRetentionDays
  await destroyActiveEngine(retentionDays === 0)
  pruneBtCache()
  const port = await ensureHttpServer()

  let sourcePayload: string | Buffer = raw
  let magnetUrl: string | null = raw.startsWith('magnet:') ? raw : null

  // 若是 HTTP(S) .torrent 地址，通过主进程代理下载为 Buffer，秒拿元数据
  if (/^https?:\/\//i.test(raw)) {
    const { buffer } = await fetchBuffer(raw, {
      timeoutMs: 15000,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
      }
    })
    sourcePayload = buffer
  }

  const sessionId = randomUUID().slice(0, 12)
  const cacheDir = path.join(getBtCacheRoot(), sessionId)
  mkdirSync(cacheDir, { recursive: true })

  const engine = torrentStream(sourcePayload, {
    path: cacheDir,
    connections: 80,
    uploads: 8,
    verify: true,
    dht: true,
    tracker: true,
    trackers: EXTRA_TRACKERS
  })

  const session: ActiveBtSession = {
    sessionId,
    engine,
    cacheDir,
    magnetUrl,
    files: [],
    selectedFileIndex: 0,
    state: 'fetching_metadata',
    hasClientStreamed: false
  }
  activeSession = session
  startStatusTimer()
  broadcastStatus()

  // 等待种子元数据就绪
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error('获取资源信息超时，可能当前无人做种或网络受限'))
    }, METADATA_TIMEOUT_MS)

    engine.once('ready', () => {
      clearTimeout(timeout)
      resolve()
    })
    engine.once('error', (err: Error) => {
      clearTimeout(timeout)
      reject(err)
    })
  }).catch(async (err) => {
    const cleanMsg = formatUserError(err, '播放服务启动失败，请尝试切换其他片源')
    session.state = 'error'
    session.error = cleanMsg
    broadcastStatus()
    await destroyActiveEngine(true)
    throw new Error(cleanMsg)
  })

  if (engine.torrent?.infoHash && !session.magnetUrl) {
    session.magnetUrl = `magnet:?xt=urn:btih:${engine.torrent.infoHash.toLowerCase()}&dn=${encodeURIComponent(
      input.title
    )}`
  }

  const files: BtStreamFileInfo[] = engine.files.map((f, index) => {
    const video = isVideoFile(f.name)
    const ep = video ? parseEpisodeGuess(f.name).episodeSort : null
    return {
      index,
      name: f.name,
      path: f.path,
      length: f.length,
      isVideo: video,
      episodeGuess: ep
    }
  })

  if (files.length === 0) {
    await destroyActiveEngine(true)
    throw new Error('种子内未找到任何可播放文件')
  }

  session.files = files
  const selectedIndex = pickBestVideoFileIndex(
    files,
    input.preferredEpisodeSort,
    input.fileIndex
  )
  selectEngineFile(session, selectedIndex)
  session.state = 'buffering'
  broadcastStatus()

  const chosen = files[selectedIndex]
  const streamUrl = `http://127.0.0.1:${port}/bt/${sessionId}/${selectedIndex}`

  return {
    sessionId,
    streamUrl,
    fileName: chosen.name,
    fileIndex: selectedIndex,
    fileSize: chosen.length,
    files,
    cacheDir,
    magnetUrl: session.magnetUrl
  }
}

export async function selectBtStreamFile(fileIndex: number): Promise<BtStreamStartResult> {
  if (!activeSession || httpPort <= 0) {
    throw new Error('当前没有正在运行的 BT 会话')
  }
  if (fileIndex < 0 || fileIndex >= activeSession.files.length) {
    throw new Error('无效的视频文件索引')
  }

  selectEngineFile(activeSession, fileIndex)
  activeSession.hasClientStreamed = false
  activeSession.state = 'buffering'
  broadcastStatus()

  const chosen = activeSession.files[fileIndex]
  return {
    sessionId: activeSession.sessionId,
    streamUrl: `http://127.0.0.1:${httpPort}/bt/${activeSession.sessionId}/${fileIndex}`,
    fileName: chosen.name,
    fileIndex,
    fileSize: chosen.length,
    files: activeSession.files,
    cacheDir: activeSession.cacheDir,
    magnetUrl: activeSession.magnetUrl
  }
}

export async function stopBtStream(removeCache = false): Promise<void> {
  await destroyActiveEngine(removeCache)
  broadcastStatus()
}

export function getBtStreamStatus(): BtStreamStatus {
  return buildStatusSnapshot()
}

export async function clearBtCache(): Promise<{ cleared: boolean; freedBytes: number }> {
  const before = getBtCacheStats().totalBytes
  await destroyActiveEngine(true)
  const root = getBtCacheRoot()
  try {
    if (existsSync(root)) {
      for (const name of readdirSync(root)) {
        try {
          rmSync(path.join(root, name), { recursive: true, force: true })
        } catch {
          // 忽略部分被占用文件
        }
      }
    } else {
      mkdirSync(root, { recursive: true })
    }
  } catch {
    // 忽略目录访问异常
  }
  broadcastStatus()
  return { cleared: true, freedBytes: before }
}

export function shutdownBtStreamer(): void {
  stopStatusTimer()
  let cleanupOnQuit = false
  try {
    cleanupOnQuit = getSettingsBundle().tools.btCacheRetentionDays === 0
  } catch {
    // ignore
  }
  const prevCacheDir = activeSession?.cacheDir ?? null
  if (activeSession) {
    try {
      activeSession.engine.destroy()
    } catch {
      // ignore
    }
    activeSession = null
  }
  if (cleanupOnQuit && prevCacheDir && existsSync(prevCacheDir)) {
    try {
      rmSync(prevCacheDir, { recursive: true, force: true })
    } catch {
      // ignore
    }
  }
  if (cleanupOnQuit) {
    pruneBtCache()
  }
  if (httpServer) {
    try {
      httpServer.close()
    } catch {
      // ignore
    }
    httpServer = null
    httpPort = 0
  }
}
