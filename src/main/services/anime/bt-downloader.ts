import { randomUUID } from 'crypto'
import type { BrowserWindow } from 'electron'
import { existsSync, mkdirSync } from 'fs'
import path from 'path'
import torrentStream, { type TorrentStreamEngine } from 'torrent-stream'
import { waitForMetadata } from './bt-metadata'
import { describeBtFile, pickVideoIndices } from '@shared/utils/bt-files'
import { fetchBuffer } from '@main/services/api/http'
import { resolveInstallSubdir } from '@main/services/paths'
import { getSettingsBundle } from '@main/services/settings'
import { IPC_CHANNELS } from '@shared/ipc-channels'
import { formatUserError } from '@shared/utils/error-message'
import type {
  BtDownloadEnqueueItem,
  BtDownloadTask,
  BtDownloadTaskState
} from '@shared/types'

const EXTRA_TRACKERS = [
  'udp://tracker.opentrackr.org:1337/announce',
  'udp://open.stealth.si:80/announce',
  'udp://tracker.torrent.eu.org:451/announce',
  'udp://exodus.desync.com:6969/announce',
  'udp://tracker.dler.org:6969/announce',
  'https://tracker.moeblog.cn:443/announce',
  'http://tr.bangumi.moe:6969/announce'
]

const MAX_CONCURRENT_DOWNLOADS = 2
const METADATA_TIMEOUT_MS = 45000

interface InternalDownloadTask {
  id: string
  subjectId: number
  subjectTitle: string
  episodeSorts: number[]
  episodeLabel: string
  title: string
  sourceName: string
  subgroup: string | null
  torrentUrl: string | null
  magnetUrl: string | null
  saveDir: string
  fileNames: string[]
  state: BtDownloadTaskState
  progress: number
  downloadedBytes: number
  totalBytes: number
  downloadSpeedBytesPerSec: number
  peers: number
  error?: string
  createdAt: number
  updatedAt: number
  // 运行态句柄
  engine: TorrentStreamEngine | null
  attempt: AbortController | null
  selectedPieces: number[]
  pendingWrites: number
  closing: Promise<boolean> | null
}

const tasks: InternalDownloadTask[] = []
let mainWindowGetter: (() => BrowserWindow | null) | null = null
let statusTimer: ReturnType<typeof setInterval> | null = null

export function setBtDownloadWindowGetter(getter: () => BrowserWindow | null): void {
  mainWindowGetter = getter
}

function sanitizeFolderName(raw: string): string {
  const cleaned = raw
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/g, '')
    .trim()
  return cleaned.slice(0, 96) || 'Anime'
}

export function getDownloadRoot(): string {
  let customDir = ''
  try {
    customDir = getSettingsBundle().tools.downloadDir.trim()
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

  return resolveInstallSubdir('downloads')
}

export function getDefaultDownloadDir(subjectTitle?: string): string {
  const root = getDownloadRoot()
  const trimmed = subjectTitle?.trim()
  if (!trimmed) return root
  return path.join(root, sanitizeFolderName(trimmed))
}

function formatEpisodeRangeLabel(sorts: number[], fallback: string): string {
  const unique = Array.from(new Set(sorts.filter((n) => Number.isFinite(n)))).sort(
    (a, b) => a - b
  )
  if (unique.length === 0) return fallback
  if (unique.length === 1) return `第 ${unique[0]} 集`
  // 检测连续区间
  let isConsecutive = true
  for (let i = 1; i < unique.length; i++) {
    if (unique[i] !== unique[i - 1] + 1) {
      isConsecutive = false
      break
    }
  }
  if (isConsecutive && unique.length >= 3) {
    return `第 ${unique[0]}-${unique[unique.length - 1]} 集（共 ${unique.length} 集）`
  }
  if (unique.length <= 4) {
    return `第 ${unique.join('、')} 集`
  }
  return `第 ${unique.slice(0, 3).join('、')} 等 ${unique.length} 集`
}

function refreshDownload(task: InternalDownloadTask): void {
  const engine = task.engine
  if (task.state !== 'downloading' || !engine?.bitfield || task.closing) return

  const dlSpeed =
    typeof engine.swarm?.downloadSpeed === 'function' ? engine.swarm.downloadSpeed() : 0
  task.downloadSpeedBytesPerSec = Math.max(0, Math.round(dlSpeed))
  task.peers = engine.swarm?.wires?.length ?? 0

  let verified = 0
  for (const piece of task.selectedPieces) {
    if (engine.bitfield.get(piece)) verified++
  }
  if (verified === task.selectedPieces.length && task.pendingWrites === 0) {
    void completeTask(task)
    return
  }

  task.progress = Math.max(0, verified - task.pendingWrites) / task.selectedPieces.length
  task.downloadedBytes = Math.round(task.totalBytes * task.progress)
  task.updatedAt = Date.now()
}

// torrent-stream 1.2.1 在 store.put 前更新 bitfield 并发出 verify。
// 选文件前接管本引擎的写入回调，只有所有写入成功后才允许关闭存储。
function trackPieceWrites(task: InternalDownloadTask, engine: TorrentStreamEngine): void {
  const store = engine.store
  if (!store || !engine.bitfield) throw new Error('下载存储初始化失败')
  const put = store.put.bind(store)
  store.put = (index, data, callback) => {
    if (task.engine !== engine) {
      callback?.(new Error('下载任务已停止'))
      return
    }
    task.pendingWrites++
    const onWritten = (err?: Error | null) => {
      if (task.engine === engine && task.state === 'downloading') {
        task.pendingWrites--
        if (err) {
          void failTask(task, new Error('下载文件写入失败，请检查磁盘空间和目录权限'))
        } else if (task.pendingWrites === 0) {
          refreshDownload(task)
        }
      }
      callback?.(err)
    }
    try {
      put(index, data, onWritten)
    } catch (err) {
      onWritten(err instanceof Error ? err : new Error(String(err)))
    }
  }
}

function toPublicTask(task: InternalDownloadTask): BtDownloadTask {
  return {
    id: task.id,
    subjectId: task.subjectId,
    subjectTitle: task.subjectTitle,
    episodeSorts: [...task.episodeSorts],
    episodeLabel: task.episodeLabel,
    title: task.title,
    sourceName: task.sourceName,
    subgroup: task.subgroup,
    saveDir: task.saveDir,
    fileNames: [...task.fileNames],
    state: task.state,
    progress: task.progress,
    downloadedBytes: task.downloadedBytes,
    totalBytes: task.totalBytes,
    downloadSpeedBytesPerSec: task.downloadSpeedBytesPerSec,
    peers: task.peers,
    error: task.error,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt
  }
}

function broadcastDownloads(): void {
  const win = mainWindowGetter?.()
  if (!win || win.isDestroyed()) return
  win.webContents.send(
    IPC_CHANNELS.ANIME_BT_DOWNLOADS_CHANGED,
    tasks.map(toPublicTask)
  )
}

function hasActiveTasks(): boolean {
  return tasks.some(
    (t) =>
      t.state === 'queued' ||
      t.state === 'fetching_metadata' ||
      t.state === 'downloading'
  )
}

function syncStatusTimer(): void {
  if (hasActiveTasks()) {
    if (!statusTimer) {
      statusTimer = setInterval(() => {
        for (const t of tasks) refreshDownload(t)
        broadcastDownloads()
      }, 1000)
    }
  } else if (statusTimer) {
    clearInterval(statusTimer)
    statusTimer = null
  }
}

function destroyTaskEngine(task: InternalDownloadTask): Promise<boolean> {
  task.attempt?.abort()
  task.attempt = null
  const engine = task.engine
  task.engine = null
  if (!engine) return task.closing ?? Promise.resolve(true)

  task.closing = new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), 5000)
    const closed = (err?: Error | null) => {
      clearTimeout(timer)
      resolve(!err)
    }
    try {
      engine.destroy(closed)
    } catch {
      clearTimeout(timer)
      resolve(false)
    }
  })
  return task.closing
}

async function completeTask(task: InternalDownloadTask): Promise<void> {
  const closing = destroyTaskEngine(task)
  const closed = await closing
  if (task.closing !== closing || task.state !== 'downloading') return
  task.closing = null
  if (!closed) {
    await failTask(task, new Error('下载文件关闭失败，请检查磁盘后重试'))
    return
  }
  task.progress = 1
  task.downloadedBytes = task.totalBytes
  task.downloadSpeedBytesPerSec = 0
  task.peers = 0
  task.state = 'completed'
  task.error = undefined
  task.updatedAt = Date.now()
  syncStatusTimer()
  broadcastDownloads()
  pumpQueue()
}

async function failTask(task: InternalDownloadTask, err: unknown): Promise<void> {
  if (task.state === 'cancelled' || task.state === 'completed') return
  task.state = 'failed'
  task.downloadSpeedBytesPerSec = 0
  task.peers = 0
  task.error = formatUserError(err, '下载失败，请检查网络或尝试更换片源')
  task.updatedAt = Date.now()
  await stopTask(task)
}

async function stopTask(task: InternalDownloadTask): Promise<void> {
  const closing = destroyTaskEngine(task)
  const closed = await closing
  if (task.closing === closing) {
    task.closing = null
    if (!closed && task.state === 'queued') {
      task.state = 'failed'
      task.error = '上次下载的文件关闭失败，请检查磁盘后重试'
    }
  }
  syncStatusTimer()
  broadcastDownloads()
  pumpQueue()
}

async function resolveTorrentPayload(
  task: InternalDownloadTask,
  signal: AbortSignal
): Promise<string | Buffer> {
  const torrentUrl = task.torrentUrl?.trim() || ''
  const magnetUrl = task.magnetUrl?.trim() || ''

  if (torrentUrl && /^https?:\/\//i.test(torrentUrl)) {
    try {
      const { buffer } = await fetchBuffer(torrentUrl, {
        signal,
        timeoutMs: 15000,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
        }
      })
      if (buffer.length > 0) {
        return buffer
      }
    } catch (err) {
      if (!magnetUrl) throw err
    }
  }

  if (magnetUrl) return magnetUrl
  if (torrentUrl) return torrentUrl
  throw new Error('缺少可用的种子或磁力链接')
}

async function startTask(task: InternalDownloadTask): Promise<void> {
  if (task.state !== 'queued') return
  const attempt = new AbortController()
  task.attempt = attempt
  task.state = 'fetching_metadata'
  task.error = undefined
  task.downloadSpeedBytesPerSec = 0
  task.peers = 0
  task.updatedAt = Date.now()
  syncStatusTimer()
  broadcastDownloads()

  try {
    mkdirSync(task.saveDir, { recursive: true })
    const payload = await resolveTorrentPayload(task, attempt.signal)
    if (task.attempt !== attempt) return

    const engine = torrentStream(payload, {
      path: task.saveDir,
      connections: 60,
      uploads: 6,
      verify: true,
      dht: true,
      tracker: true,
      trackers: EXTRA_TRACKERS
    })
    task.engine = engine

    await waitForMetadata(engine, attempt.signal, METADATA_TIMEOUT_MS)
    if (task.attempt !== attempt || task.engine !== engine) return

    const selectedIndices = pickVideoIndices(engine.files.map(describeBtFile), task.episodeSorts)
    trackPieceWrites(task, engine)

    task.fileNames = selectedIndices.map((idx) => engine.files[idx].name)
    task.totalBytes = selectedIndices.reduce(
      (sum, idx) => sum + (engine.files[idx]?.length ?? 0),
      0
    )

    const pieceLength = engine.torrent?.pieceLength ?? 0
    const pieceSet = new Set<number>()
    if (pieceLength > 0) {
      for (const idx of selectedIndices) {
        const f = engine.files[idx]
        if (!f || f.length <= 0) continue
        const startPiece = Math.floor(f.offset / pieceLength)
        const endPiece = Math.floor((f.offset + f.length - 1) / pieceLength)
        for (let p = startPiece; p <= endPiece; p++) {
          pieceSet.add(p)
        }
      }
    }
    if (!pieceSet.size) throw new Error('未找到有效的下载分块')
    task.selectedPieces = Array.from(pieceSet)
    task.state = 'downloading'
    task.updatedAt = Date.now()

    engine.on('error', (err: Error) => {
      if (task.engine === engine) void failTask(task, err)
    })

    for (const idx of selectedIndices) engine.files[idx].select()
    // 断点续传时，已在磁盘通过校验的分块不会再次触发 put。
    refreshDownload(task)

    broadcastDownloads()
  } catch (err) {
    if (task.attempt === attempt) await failTask(task, err)
  }
}

function pumpQueue(): void {
  const running = tasks.filter(
    (t) => t.state === 'fetching_metadata' || t.state === 'downloading'
  ).length

  let slots = MAX_CONCURRENT_DOWNLOADS - running
  if (slots <= 0) {
    syncStatusTimer()
    return
  }

  for (const task of tasks) {
    if (slots <= 0) break
    // 立即重试时先等待旧引擎释放文件，避免两个引擎同时写入。
    if (task.state === 'queued' && !task.closing) {
      slots -= 1
      void startTask(task)
    }
  }
  syncStatusTimer()
}

export function enqueueBtDownloads(items: BtDownloadEnqueueItem[]): BtDownloadTask[] {
  if (!Array.isArray(items) || items.length === 0) {
    return tasks.map(toPublicTask)
  }

  // 合并指向同一个种子/磁力且保存目录相同的多集（例如合集包勾选多集时，只建一个引擎并只下选中的分集文件）
  const grouped = new Map<string, BtDownloadEnqueueItem>()
  for (const raw of items) {
    const sourceKey = (raw.torrentUrl || raw.magnetUrl || '').trim()
    if (!sourceKey) continue
    const resolvedSaveDir = raw.saveDir?.trim()
      ? path.resolve(raw.saveDir.trim())
      : getDefaultDownloadDir(raw.subjectTitle)
    const groupKey = `${sourceKey}::${resolvedSaveDir.toLowerCase()}`

    const existing = grouped.get(groupKey)
    if (!existing) {
      grouped.set(groupKey, {
        ...raw,
        saveDir: resolvedSaveDir,
        episodeSorts: [...raw.episodeSorts]
      })
    } else {
      const mergedSorts = Array.from(
        new Set([...existing.episodeSorts, ...raw.episodeSorts])
      ).sort((a, b) => a - b)
      existing.episodeSorts = mergedSorts
      existing.episodeLabel = formatEpisodeRangeLabel(mergedSorts, existing.episodeLabel)
    }
  }

  const now = Date.now()
  for (const item of grouped.values()) {
    const sourceKey = (item.torrentUrl || item.magnetUrl || '').trim()
    const saveDir = item.saveDir || getDefaultDownloadDir(item.subjectTitle)
    const sortsSig = [...item.episodeSorts].sort((a, b) => a - b).join(',')

    // 若队列中已有完全相同的活跃任务则跳过重复入队
    const duplicate = tasks.find(
      (t) =>
        (t.state === 'queued' ||
          t.state === 'fetching_metadata' ||
          t.state === 'downloading') &&
        (t.torrentUrl || t.magnetUrl || '').trim() === sourceKey &&
        t.saveDir.toLowerCase() === saveDir.toLowerCase() &&
        [...t.episodeSorts].sort((a, b) => a - b).join(',') === sortsSig
    )
    if (duplicate) continue

    const sortedSorts = Array.from(new Set(item.episodeSorts)).sort((a, b) => a - b)
    const task: InternalDownloadTask = {
      id: `dl-${randomUUID().slice(0, 10)}`,
      subjectId: item.subjectId,
      subjectTitle: item.subjectTitle,
      episodeSorts: sortedSorts,
      episodeLabel: formatEpisodeRangeLabel(sortedSorts, item.episodeLabel),
      title: item.title,
      sourceName: item.sourceName,
      subgroup: item.subgroup ?? null,
      torrentUrl: item.torrentUrl?.trim() || null,
      magnetUrl: item.magnetUrl?.trim() || null,
      saveDir,
      fileNames: [],
      state: 'queued',
      progress: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      downloadSpeedBytesPerSec: 0,
      peers: 0,
      createdAt: now,
      updatedAt: now,
      engine: null,
      attempt: null,
      selectedPieces: [],
      pendingWrites: 0,
      closing: null
    }
    tasks.push(task)
  }

  broadcastDownloads()
  pumpQueue()
  return tasks.map(toPublicTask)
}

export function listBtDownloads(): BtDownloadTask[] {
  return tasks.map(toPublicTask)
}

export async function cancelBtDownload(taskId: string): Promise<void> {
  const task = tasks.find((t) => t.id === taskId)
  if (!task) return
  if (task.state === 'completed' || task.state === 'cancelled') return
  task.state = 'cancelled'
  task.downloadSpeedBytesPerSec = 0
  task.peers = 0
  task.updatedAt = Date.now()
  await stopTask(task)
}

export function retryBtDownload(taskId: string): void {
  const task = tasks.find((t) => t.id === taskId)
  if (!task) return
  if (task.state !== 'failed' && task.state !== 'cancelled') return
  task.state = 'queued'
  task.error = undefined
  task.progress = 0
  task.downloadedBytes = 0
  task.downloadSpeedBytesPerSec = 0
  task.peers = 0
  task.fileNames = []
  task.totalBytes = 0
  task.selectedPieces = []
  task.pendingWrites = 0
  task.updatedAt = Date.now()
  broadcastDownloads()
  pumpQueue()
}

export async function removeBtDownload(taskId: string): Promise<void> {
  const idx = tasks.findIndex((t) => t.id === taskId)
  if (idx < 0) return
  const [task] = tasks.splice(idx, 1)
  task.state = 'cancelled'
  await destroyTaskEngine(task)
  syncStatusTimer()
  broadcastDownloads()
  pumpQueue()
}

export function clearFinishedBtDownloads(): void {
  for (let i = tasks.length - 1; i >= 0; i--) {
    const st = tasks[i].state
    if (st === 'completed' || st === 'failed' || st === 'cancelled') {
      tasks.splice(i, 1)
    }
  }
  syncStatusTimer()
  broadcastDownloads()
}

export function shutdownBtDownloader(): void {
  if (statusTimer) {
    clearInterval(statusTimer)
    statusTimer = null
  }
  for (const task of tasks) {
    if (task.state === 'queued' || task.attempt || task.closing) {
      task.state = 'cancelled'
      void destroyTaskEngine(task)
    }
  }
}
