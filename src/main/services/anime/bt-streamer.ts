import { randomUUID } from 'crypto'
import type { BrowserWindow } from 'electron'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmdirSync,
  rmSync,
  unlinkSync,
  writeFileSync
} from 'fs'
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
import { waitForMetadata } from './bt-metadata'
import { describeBtFile, pickVideoIndices } from '@shared/utils/bt-files'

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
let serverStarting: Promise<number> | null = null
let streamRequest: AbortController | null = null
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

const CACHE_NAMESPACE = 'kohaku-streams'
const CACHE_MARKER = '.kohaku-session'
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{3}$/

function createSessionCache(sessionId: string): string {
  const root = path.join(getBtCacheRoot(), CACHE_NAMESPACE)
  mkdirSync(root, { recursive: true })
  if (!lstatSync(root).isDirectory()) throw new Error('视频缓存子目录无效，请更换路径')
  const dir = path.join(root, sessionId)
  // 禁止复用同名目录。标记与种子内容分开存放。
  mkdirSync(dir)
  writeFileSync(path.join(dir, CACHE_MARKER), sessionId, { flag: 'wx' })
  const data = path.join(dir, 'data')
  mkdirSync(data)
  return data
}

function isOwnedSession(dir: string): boolean {
  const id = path.basename(dir)
  const root = path.dirname(dir)
  if (path.basename(root) !== CACHE_NAMESPACE || !SESSION_ID.test(id)) return false
  try {
    if (!lstatSync(root).isDirectory() || !lstatSync(dir).isDirectory()) return false
    if (!lstatSync(path.join(dir, 'data')).isDirectory()) return false
    const marker = path.join(dir, CACHE_MARKER)
    const stat = lstatSync(marker)
    return stat.isFile() && stat.size === id.length && readFileSync(marker, 'utf8') === id
  } catch {
    return false
  }
}

function removeSessionCache(dir: string): boolean {
  if (!isOwnedSession(dir)) return false
  try {
    // 仅递归删除种子数据。删除被占用的文件失败时保留标记，供下次重试。
    rmSync(path.join(dir, 'data'), { recursive: true, force: true })
    unlinkSync(path.join(dir, CACHE_MARKER))
    rmdirSync(dir)
    return true
  } catch {
    return false
  }
}

function measureEntry(targetPath: string): { bytes: number; latestMtimeMs: number } {
  const st = lstatSync(targetPath)
  if (st.isSymbolicLink()) return { bytes: 0, latestMtimeMs: st.mtimeMs }
  if (!st.isDirectory()) return { bytes: st.size, latestMtimeMs: st.mtimeMs }

  let bytes = 0
  let latestMtimeMs = st.mtimeMs
  for (const child of readdirSync(targetPath)) {
    const sub = measureEntry(path.join(targetPath, child))
    bytes += sub.bytes
    latestMtimeMs = Math.max(latestMtimeMs, sub.latestMtimeMs)
  }
  return { bytes, latestMtimeMs }
}

function listSessionCaches(cacheRoot: string) {
  const root = path.join(cacheRoot, CACHE_NAMESPACE)
  const entries: Array<{ dir: string; bytes: number; latestMtimeMs: number }> = []
  let readable = true
  try {
    const stat = lstatSync(root, { throwIfNoEntry: false })
    if (!stat) return { entries, readable }
    if (!stat.isDirectory()) return { entries, readable: false }
    for (const name of readdirSync(root)) {
      const dir = path.join(root, name)
      if (!isOwnedSession(dir)) continue
      try {
        entries.push({ dir, ...measureEntry(path.join(dir, 'data')) })
      } catch {
        // 目录不可读时不参与自动淘汰。
        readable = false
      }
    }
  } catch {
    readable = false
  }
  return { entries, readable }
}

export function getBtCacheStats(): BtCacheStats {
  const cacheRoot = getBtCacheRoot()
  const { entries } = listSessionCaches(cacheRoot)
  const totalBytes = entries.reduce((sum, item) => sum + item.bytes, 0)
  return { cacheRoot, totalBytes, entryCount: entries.length }
}

export function pruneBtCache(): { removedCount: number; freedBytes: number } {
  let tools
  try {
    tools = getSettingsBundle().tools
  } catch {
    return { removedCount: 0, freedBytes: 0 }
  }
  const days = tools.btCacheRetentionDays
  const limit = tools.btCacheMaxSizeGb * 1024 ** 3
  const now = Date.now()
  const entries = listSessionCaches(getBtCacheRoot()).entries
    .filter(({ dir }) => path.basename(dir) !== activeSession?.sessionId)
    .sort((a, b) => a.latestMtimeMs - b.latestMtimeMs)
  let total = entries.reduce((sum, item) => sum + item.bytes, 0)
  let removedCount = 0
  let freedBytes = 0
  for (const item of entries) {
    const expired = days === 0 || (days > 0 && now - item.latestMtimeMs > days * 86400000)
    if ((expired || (limit > 0 && total > limit)) && removeSessionCache(item.dir)) {
      total -= item.bytes
      removedCount++
      freedBytes += item.bytes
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

function verifiedFileBytes(engine: TorrentStreamEngine, fileIndex: number): number {
  const file = engine.files[fileIndex]
  const pieceSize = engine.torrent?.pieceLength
  const bits = engine.bitfield
  if (!file || !bits || !pieceSize || pieceSize <= 0) return 0

  // 合集的首尾分块可能跨文件，按与当前文件的交集计数。
  const end = file.offset + file.length
  let bytes = 0
  for (let i = Math.floor(file.offset / pieceSize); i * pieceSize < end; i++) {
    if (!bits.get(i)) continue
    bytes += Math.min((i + 1) * pieceSize, end) - Math.max(i * pieceSize, file.offset)
  }
  return bytes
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
  const downloaded = file ? verifiedFileBytes(activeSession.engine, file.index) : 0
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
    if (fileSize > 0 && downloaded === fileSize) {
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

function parseByteRange(header: string, size: number): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header)
  if (!match || size <= 0) return null

  const [, first, last] = match
  if (!first) {
    // bytes=-N 表示文件末尾的 N 个字节。
    const length = Number(last)
    if (!length) return null
    return { start: Math.max(0, size - length), end: size - 1 }
  }

  const start = Number(first)
  const end = last ? Math.min(Number(last), size - 1) : size - 1
  return start <= end ? { start, end } : null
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

  if (rangeHeader !== undefined) {
    const range = parseByteRange(rangeHeader, totalSize)
    if (!range) {
      res.writeHead(416, { 'Content-Range': `bytes */${totalSize}` })
      res.end()
      return
    }

    const { start, end } = range
    const chunkSize = end - start + 1
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${totalSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': contentType,
      'Cache-Control': 'no-store'
    })

    if (fileIdx === activeSession.selectedFileIndex) activeSession.hasClientStreamed = true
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

  if (fileIdx === activeSession.selectedFileIndex) activeSession.hasClientStreamed = true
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

  if (serverStarting) return serverStarting

  serverStarting = new Promise<number>((resolve, reject) => {
    const server = http.createServer(handleStreamHttpRequest)
    httpServer = server
    server.on('error', (err) => {
      reject(err)
    })
    server.listen(0, '127.0.0.1', () => {
      if (httpServer !== server) {
        server.close()
        reject(new Error('播放服务已停止'))
        return
      }
      const addr = server.address()
      if (!addr || typeof addr === 'string') {
        reject(new Error('无法启动本地 BT 流媒体端口'))
        return
      }
      httpPort = addr.port
      resolve(httpPort)
    })
  }).finally(() => {
    serverStarting = null
  })
  return serverStarting
}

function cancelStreamRequest(): void {
  streamRequest?.abort(new Error('已取消播放请求'))
  streamRequest = null
}

async function destroyActiveEngine(removeCache: boolean): Promise<void> {
  stopStatusTimer()
  const prev = activeSession
  activeSession = null
  if (!prev) return

  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 1500)
    const finish = () => {
      clearTimeout(timer)
      resolve()
    }
    try {
      prev.engine.destroy(finish)
    } catch {
      finish()
    }
  })

  if (removeCache) removeSessionCache(path.dirname(prev.cacheDir))
}

function selectEngineFile(session: ActiveBtSession, targetIndex: number): void {
  if (session.selectedFileIndex === targetIndex) return
  // torrent-stream 按分块区间取消选择，先释放旧选择，避免误取消同区间的新文件。
  session.engine.files[session.selectedFileIndex]?.deselect()
  session.engine.files[targetIndex].select()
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
  cancelStreamRequest()
  streamRequest = new AbortController()
  const { signal } = streamRequest
  await destroyActiveEngine(retentionDays === 0)
  signal.throwIfAborted()
  pruneBtCache()
  const port = await ensureHttpServer()
  signal.throwIfAborted()

  let sourcePayload: string | Buffer = raw
  const magnetUrl: string | null = raw.startsWith('magnet:') ? raw : null

  // 若是 HTTP(S) .torrent 地址，通过主进程代理下载为 Buffer，秒拿元数据
  if (/^https?:\/\//i.test(raw)) {
    const { buffer } = await fetchBuffer(raw, {
      signal,
      timeoutMs: 15000,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
      }
    })
    signal.throwIfAborted()
    sourcePayload = buffer
  }

  const sessionId = randomUUID().slice(0, 12)
  const cacheDir = createSessionCache(sessionId)

  let engine: TorrentStreamEngine
  try {
    engine = torrentStream(sourcePayload, {
      path: cacheDir,
      connections: 80,
      uploads: 8,
      verify: true,
      dht: true,
      tracker: true,
      trackers: EXTRA_TRACKERS
    })
  } catch (err) {
    removeSessionCache(path.dirname(cacheDir))
    throw err
  }

  const session: ActiveBtSession = {
    sessionId,
    engine,
    cacheDir,
    magnetUrl,
    files: [],
    selectedFileIndex: -1,
    state: 'fetching_metadata',
    hasClientStreamed: false
  }
  activeSession = session
  startStatusTimer()
  broadcastStatus()

  try {
    await waitForMetadata(engine, signal, METADATA_TIMEOUT_MS)
    signal.throwIfAborted()
    if (engine.torrent?.infoHash && !session.magnetUrl) {
      session.magnetUrl = `magnet:?xt=urn:btih:${engine.torrent.infoHash.toLowerCase()}&dn=${encodeURIComponent(
        input.title
      )}`
    }

    const files = engine.files.map(describeBtFile)
    session.files = files
    const sorts = input.preferredEpisodeSort == null ? [] : [input.preferredEpisodeSort]
    const selectedIndex = input.fileIndex ?? pickVideoIndices(files, sorts)[0]
    if (!files[selectedIndex]?.isVideo) throw new Error('无效的视频文件索引')
    engine.on('error', (err: Error) => {
      if (activeSession !== session) return
      session.state = 'error'
      session.error = formatUserError(err, '播放服务异常，请尝试切换其他片源')
      broadcastStatus()
    })
    session.state = 'buffering'
    selectEngineFile(session, selectedIndex)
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
  } catch (err) {
    // 旧请求的失败或超时不能关闭已经接管播放的新会话。
    if (activeSession !== session || signal.aborted) throw new Error('已取消播放请求')
    const cleanMsg = formatUserError(err, '播放服务启动失败，请尝试切换其他片源')
    session.state = 'error'
    session.error = cleanMsg
    broadcastStatus()
    await destroyActiveEngine(true)
    throw new Error(cleanMsg)
  }
}

export async function selectBtStreamFile(fileIndex: number): Promise<BtStreamStartResult> {
  if (!activeSession || httpPort <= 0) {
    throw new Error('当前没有正在运行的 BT 会话')
  }
  if (!activeSession.files[fileIndex]?.isVideo) {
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
  cancelStreamRequest()
  await destroyActiveEngine(removeCache)
  broadcastStatus()
}

export function getBtStreamStatus(): BtStreamStatus {
  return buildStatusSnapshot()
}

export async function clearBtCache(): Promise<{ cleared: boolean; freedBytes: number }> {
  const root = getBtCacheRoot()
  cancelStreamRequest()
  await destroyActiveEngine(false)
  let freedBytes = 0
  const { entries, readable } = listSessionCaches(root)
  let cleared = readable
  for (const { dir, bytes } of entries) {
    if (path.basename(dir) === activeSession?.sessionId) continue
    if (removeSessionCache(dir)) freedBytes += bytes
    else cleared = false
  }
  broadcastStatus()
  return { cleared, freedBytes }
}

export function shutdownBtStreamer(): void {
  cancelStreamRequest()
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
  if (cleanupOnQuit && prevCacheDir) removeSessionCache(path.dirname(prevCacheDir))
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
