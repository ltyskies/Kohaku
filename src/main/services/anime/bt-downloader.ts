import { randomUUID } from 'crypto'
import type { BrowserWindow } from 'electron'
import { existsSync, mkdirSync } from 'fs'
import path from 'path'
import torrentStream, {
  type TorrentStreamEngine,
  type TorrentStreamFile
} from 'torrent-stream'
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
  metadataTimer: ReturnType<typeof setTimeout> | null
  selectedPieces: number[]
  finishing: boolean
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

function isVideoFile(fileName: string): boolean {
  return VIDEO_EXTS.has(path.extname(fileName).toLowerCase())
}

function pickTargetFileIndices(
  files: TorrentStreamFile[],
  targetEpisodeSorts: number[]
): number[] {
  if (files.length === 0) return []

  const indexed = files.map((f, index) => {
    const video = isVideoFile(f.name)
    const episodeGuess = video ? parseEpisodeGuess(f.name).episodeSort : null
    return { index, file: f, isVideo: video, episodeGuess }
  })

  const videoFiles = indexed.filter((f) => f.isVideo)
  if (videoFiles.length === 0) {
    let maxIdx = 0
    for (let i = 1; i < files.length; i++) {
      if (files[i].length > files[maxIdx].length) maxIdx = i
    }
    return [maxIdx]
  }

  const mainVideos = videoFiles.filter(
    (f) => !/\b(ncop|nced|pv|cm|sample|menu|creditless)\b/i.test(f.file.name)
  )
  const pool = mainVideos.length > 0 ? mainVideos : videoFiles

  if (targetEpisodeSorts.length > 0) {
    const picked = new Set<number>()
    for (const sort of targetEpisodeSorts) {
      const matches = pool.filter((f) => f.episodeGuess === sort)
      if (matches.length > 0) {
        matches.sort((a, b) => {
          const aMp4 = path.extname(a.file.name).toLowerCase() === '.mp4' ? 1 : 0
          const bMp4 = path.extname(b.file.name).toLowerCase() === '.mp4' ? 1 : 0
          if (aMp4 !== bMp4) return bMp4 - aMp4
          return b.file.length - a.file.length
        })
        picked.add(matches[0].index)
      }
    }
    if (picked.size > 0) {
      return Array.from(picked).sort((a, b) => a - b)
    }
  }

  // 单集种子但文件名未匹配出集数时，选最大的视频文件
  if (pool.length === 1 || targetEpisodeSorts.length <= 1) {
    const sorted = [...pool].sort((a, b) => {
      const aMp4 = path.extname(a.file.name).toLowerCase() === '.mp4' ? 1 : 0
      const bMp4 = path.extname(b.file.name).toLowerCase() === '.mp4' ? 1 : 0
      if (
        aMp4 !== bMp4 &&
        Math.abs(a.file.length - b.file.length) <
          Math.max(a.file.length, b.file.length) * 0.4
      ) {
        return bMp4 - aMp4
      }
      return b.file.length - a.file.length
    })
    return [sorted[0].index]
  }

  // 合集未识别到单集编号时，选中全部正片视频
  return pool.map((f) => f.index)
}

function updateTaskMetricsFromEngine(task: InternalDownloadTask): {
  allVerified: boolean
} {
  const engine = task.engine
  if (!engine) return { allVerified: false }

  const dlSpeed =
    typeof engine.swarm?.downloadSpeed === 'function' ? engine.swarm.downloadSpeed() : 0
  task.downloadSpeedBytesPerSec = Math.max(0, Math.round(dlSpeed))
  task.peers = engine.swarm?.wires?.length ?? 0

  if (task.selectedPieces.length > 0 && engine.bitfield) {
    let verifiedCount = 0
    for (const p of task.selectedPieces) {
      if (engine.bitfield.get(p)) verifiedCount += 1
    }
    const ratio = verifiedCount / task.selectedPieces.length
    task.progress = Math.max(0, Math.min(1, ratio))
    task.downloadedBytes =
      task.totalBytes > 0 ? Math.round(task.totalBytes * task.progress) : 0
    task.updatedAt = Date.now()
    return { allVerified: verifiedCount >= task.selectedPieces.length }
  }

  const downloaded = engine.swarm?.downloaded ?? 0
  task.downloadedBytes = task.totalBytes > 0 ? Math.min(task.totalBytes, downloaded) : downloaded
  task.progress = task.totalBytes > 0 ? Math.min(1, task.downloadedBytes / task.totalBytes) : 0
  task.updatedAt = Date.now()
  return { allVerified: false }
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
        for (const t of tasks) {
          if (t.state === 'downloading' && t.engine && !t.finishing) {
            const { allVerified } = updateTaskMetricsFromEngine(t)
            if (allVerified) {
              void completeTask(t)
            }
          }
        }
        broadcastDownloads()
      }, 1000)
    }
  } else if (statusTimer) {
    clearInterval(statusTimer)
    statusTimer = null
  }
}

async function destroyTaskEngine(task: InternalDownloadTask): Promise<void> {
  if (task.metadataTimer) {
    clearTimeout(task.metadataTimer)
    task.metadataTimer = null
  }
  const engine = task.engine
  task.engine = null
  if (!engine) return

  await new Promise<void>((resolve) => {
    try {
      engine.removeAllListeners()
      engine.destroy(() => resolve())
      setTimeout(resolve, 1500)
    } catch {
      resolve()
    }
  })
}

async function completeTask(task: InternalDownloadTask): Promise<void> {
  if (task.finishing || task.state === 'completed' || task.state === 'cancelled') return
  task.finishing = true
  task.progress = 1
  if (task.totalBytes > 0) {
    task.downloadedBytes = task.totalBytes
  }
  task.downloadSpeedBytesPerSec = 0
  task.peers = 0
  task.state = 'completed'
  task.error = undefined
  task.updatedAt = Date.now()
  broadcastDownloads()

  await destroyTaskEngine(task)
  task.finishing = false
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
  await destroyTaskEngine(task)
  syncStatusTimer()
  broadcastDownloads()
  pumpQueue()
}

async function resolveTorrentPayload(
  task: InternalDownloadTask
): Promise<string | Buffer> {
  const torrentUrl = task.torrentUrl?.trim() || ''
  const magnetUrl = task.magnetUrl?.trim() || ''

  if (torrentUrl && /^https?:\/\//i.test(torrentUrl)) {
    try {
      const { buffer } = await fetchBuffer(torrentUrl, {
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

function isTaskCancelled(task: InternalDownloadTask): boolean {
  return task.state === 'cancelled' || !tasks.includes(task)
}

async function startTask(task: InternalDownloadTask): Promise<void> {
  if (task.state !== 'queued') return
  task.state = 'fetching_metadata'
  task.error = undefined
  task.downloadSpeedBytesPerSec = 0
  task.peers = 0
  task.updatedAt = Date.now()
  syncStatusTimer()
  broadcastDownloads()

  try {
    mkdirSync(task.saveDir, { recursive: true })
    const payload = await resolveTorrentPayload(task)

    // 如果在拉取种子期间被取消或删除
    if (isTaskCancelled(task) || task.state !== 'fetching_metadata') {
      pumpQueue()
      return
    }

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

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('获取种子信息超时，可能当前无人做种或网络受限'))
      }, METADATA_TIMEOUT_MS)
      task.metadataTimer = timer

      const onReady = () => {
        clearTimeout(timer)
        task.metadataTimer = null
        engine.off('error', onError)
        resolve()
      }

      const onError = (err: Error) => {
        clearTimeout(timer)
        task.metadataTimer = null
        engine.off('ready', onReady)
        reject(err)
      }

      engine.once('ready', onReady)
      engine.once('error', onError)
    })

    if (isTaskCancelled(task) || task.state !== 'fetching_metadata') {
      await destroyTaskEngine(task)
      pumpQueue()
      return
    }

    const selectedIndices = pickTargetFileIndices(engine.files, task.episodeSorts)
    if (selectedIndices.length === 0) {
      throw new Error('种子内未找到可下载的视频文件')
    }

    const selectedSet = new Set(selectedIndices)
    engine.files.forEach((f, idx) => {
      if (selectedSet.has(idx)) {
        f.select()
      } else {
        f.deselect()
      }
    })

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
    task.selectedPieces = Array.from(pieceSet)
    task.state = 'downloading'
    task.updatedAt = Date.now()

    const initialCheck = updateTaskMetricsFromEngine(task)
    if (initialCheck.allVerified && task.selectedPieces.length > 0) {
      await completeTask(task)
      return
    }

    engine.on('error', (err: Error) => {
      void failTask(task, err)
    })

    engine.on('verify', () => {
      if (task.state !== 'downloading' || task.finishing) return
      const { allVerified } = updateTaskMetricsFromEngine(task)
      if (allVerified && task.selectedPieces.length > 0) {
        void completeTask(task)
      }
    })

    engine.on('idle', () => {
      if (task.state !== 'downloading' || task.finishing) return
      const { allVerified } = updateTaskMetricsFromEngine(task)
      if (allVerified || task.selectedPieces.length === 0) {
        void completeTask(task)
      }
    })

    broadcastDownloads()
  } catch (err) {
    if (isTaskCancelled(task)) {
      await destroyTaskEngine(task)
      pumpQueue()
      return
    }
    await failTask(task, err)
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
    if (task.state === 'queued') {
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
      metadataTimer: null,
      selectedPieces: [],
      finishing: false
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
  await destroyTaskEngine(task)
  syncStatusTimer()
  broadcastDownloads()
  pumpQueue()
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
  task.selectedPieces = []
  task.updatedAt = Date.now()
  broadcastDownloads()
  pumpQueue()
}

export async function removeBtDownload(taskId: string): Promise<void> {
  const idx = tasks.findIndex((t) => t.id === taskId)
  if (idx < 0) return
  const task = tasks[idx]
  task.state = 'cancelled'
  await destroyTaskEngine(task)
  const latestIdx = tasks.findIndex((t) => t.id === taskId)
  if (latestIdx >= 0) {
    tasks.splice(latestIdx, 1)
  }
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
    if (task.metadataTimer) {
      clearTimeout(task.metadataTimer)
      task.metadataTimer = null
    }
    if (task.engine) {
      try {
        task.engine.removeAllListeners()
        task.engine.destroy()
      } catch {
        // ignore
      }
      task.engine = null
    }
  }
}
