import { execFile, spawn, type ChildProcess } from 'child_process'
import { statSync } from 'fs'
import { basename, isAbsolute } from 'path'
import { promisify } from 'util'
import { createConnection, type Socket } from 'net'
import type { BrowserWindow } from 'electron'
import { saveWatchProgress } from '@main/services/anime/history'
import { getSettingsBundle } from '@main/services/settings'
import { IPC_CHANNELS } from '@shared/ipc-channels'
import type { MpvLaunchInput, MpvStatusEvent } from '@shared/types'

const MPV_PIPE_PATH = '\\\\.\\pipe\\kohaku-mpv'
const POLL_INTERVAL_MS = 2000
const OPEN_FAILED = '无法解析当前视频，请尝试更换片源'

interface MpvSessionState {
  proc: ChildProcess
  socket: Socket | null
  pollTimer: ReturnType<typeof setInterval> | null
  connectTimer: ReturnType<typeof setTimeout> | null
  input: MpvLaunchInput
  positionSec: number
  durationSec: number
  receivedPosition: boolean
  lastPersistAt: number
  buffer: string
  closed: boolean
}

let activeSession: MpvSessionState | null = null
let mainWindowGetter: (() => BrowserWindow | null) | null = null

export function bindMpvWindowGetter(getter: () => BrowserWindow | null): void {
  mainWindowGetter = getter
}

function emitStatus(status: MpvStatusEvent): void {
  const win = mainWindowGetter?.()
  if (win && !win.isDestroyed()) {
    win.webContents.send(IPC_CHANNELS.PLAYER_MPV_STATUS_CHANGED, status)
  }
}

function configuredMpv(): string {
  const path = getSettingsBundle().tools.mpvPath.trim()
  if (
    !isAbsolute(path) ||
    basename(path).toLowerCase() !== 'mpv.exe' ||
    !statSync(path, { throwIfNoEntry: false })?.isFile()
  ) {
    throw new Error('请选择有效的 mpv.exe 文件')
  }
  return path
}

export async function checkMpv(): Promise<boolean> {
  try {
    const { stdout, stderr } = await promisify(execFile)(
      configuredMpv(),
      ['--no-config', '--terminal=yes', '--version'],
      { windowsHide: true, timeout: 5000 }
    )
    return /^mpv\s+\S+/im.test(`${stdout}\n${stderr}`)
  } catch {
    return false
  }
}

async function persistSessionProgress(session: MpvSessionState, force = false): Promise<void> {
  const { bangumiSubjectId, episodeId, episodeSort, sourceId, channelName } = session.input
  if (!bangumiSubjectId || !episodeId) return
  // 启动参数中的断点不是一次播放反馈。打开失败时不要用它覆盖历史时长。
  if (!session.receivedPosition || session.durationSec <= 0) return

  const now = Date.now()
  if (!force && now - session.lastPersistAt < 8000) return
  session.lastPersistAt = now

  try {
    await saveWatchProgress({
      bangumiSubjectId,
      episodeId,
      episodeSort: episodeSort ?? null,
      lastSourceId: sourceId ?? null,
      lastChannel: channelName ?? null,
      positionSec: session.positionSec,
      durationSec: session.durationSec
    })
  } catch {
    // 静默忽略单次落盘失败
  }
}

function cleanupSession(session: MpvSessionState, errorMsg?: string): void {
  if (session.closed) return
  session.closed = true

  if (session.pollTimer) {
    clearInterval(session.pollTimer)
    session.pollTimer = null
  }
  if (session.connectTimer) {
    clearTimeout(session.connectTimer)
    session.connectTimer = null
  }
  if (session.socket) {
    session.socket.removeAllListeners()
    session.socket.destroy()
    session.socket = null
  }

  void persistSessionProgress(session, true)

  if (activeSession === session) {
    activeSession = null
  }

  emitStatus({
    requestId: session.input.requestId,
    running: false,
    positionSec: session.positionSec,
    durationSec: session.durationSec,
    title: session.input.title,
    error: errorMsg
  })
}

function connectPipeWithRetry(session: MpvSessionState, attempt = 0): void {
  if (session.closed) return

  const socket = createConnection(MPV_PIPE_PATH)
  session.socket = socket

  socket.on('connect', () => {
    if (session.closed) {
      socket.destroy()
      return
    }

    const sendCommand = (reqId: number, command: unknown[]) => {
      if (session.closed || !socket.writable) return
      socket.write(`${JSON.stringify({ request_id: reqId, command })}\n`)
    }

    const poll = () => {
      sendCommand(1, ['get_property', 'time-pos'])
      sendCommand(2, ['get_property', 'duration'])
    }

    poll()
    session.pollTimer = setInterval(poll, POLL_INTERVAL_MS)
  })

  socket.on('data', (chunk) => {
    session.buffer += chunk.toString('utf8')
    const lines = session.buffer.split('\n')
    session.buffer = lines.pop() ?? ''

    let updated = false
    for (const line of lines) {
      if (!line.trim()) continue
      try {
        const msg = JSON.parse(line) as {
          event?: string
          reason?: string
          request_id?: number
          error?: string
          data?: unknown
        }
        if (msg.event === 'end-file' && msg.reason === 'error') {
          cleanupSession(session, OPEN_FAILED)
          if (!session.proc.killed) session.proc.kill()
          return
        }
        if (msg.error !== 'success') continue
        if (msg.request_id === 1 && typeof msg.data === 'number' && Number.isFinite(msg.data)) {
          session.positionSec = msg.data
          session.receivedPosition = true
          updated = true
        } else if (
          msg.request_id === 2 &&
          typeof msg.data === 'number' &&
          Number.isFinite(msg.data)
        ) {
          session.durationSec = msg.data
          updated = true
        }
      } catch {
        // ignore partial JSON
      }
    }

    if (updated) {
      emitStatus({
        requestId: session.input.requestId,
        running: true,
        positionSec: session.positionSec,
        durationSec: session.durationSec,
        title: session.input.title
      })
      void persistSessionProgress(session, false)
    }
  })

  socket.on('error', () => {
    socket.destroy()
    if (session.socket === socket) {
      session.socket = null
    }
    if (!session.closed && attempt < 15) {
      session.connectTimer = setTimeout(() => {
        connectPipeWithRetry(session, attempt + 1)
      }, 450)
    }
  })

  socket.on('close', () => {
    if (session.pollTimer) {
      clearInterval(session.pollTimer)
      session.pollTimer = null
    }
  })
}

export function stopMpv(requestId?: string): void {
  const session = activeSession
  if (!session || (requestId !== undefined && session.input.requestId !== requestId)) return
  try {
    if (!session.proc.killed) {
      session.proc.kill()
    }
  } catch {
    // ignore
  }
  cleanupSession(session)
}

export async function launchMpv(input: MpvLaunchInput): Promise<void> {
  if (activeSession) throw new Error('外部播放器正在播放其他视频')
  const mpvExe = configuredMpv()

  const args: string[] = [
    `--input-ipc-server=${MPV_PIPE_PATH}`,
    `--force-media-title=${input.title || 'Kohaku Player'}`
  ]

  if (typeof input.startPositionSec === 'number' && input.startPositionSec > 1) {
    args.push(`--start=${Math.floor(input.startPositionSec)}`)
  }

  const headerFields: string[] = []
  if (input.headers?.referer) {
    headerFields.push(`Referer: ${input.headers.referer}`)
  }
  if (input.headers?.userAgent) {
    headerFields.push(`User-Agent: ${input.headers.userAgent}`)
  }
  if (input.headers?.cookie) {
    headerFields.push(`Cookie: ${input.headers.cookie}`)
  }
  if (input.headers?.extra) {
    for (const [k, v] of Object.entries(input.headers.extra)) {
      if (k && v) headerFields.push(`${k}: ${v}`)
    }
  }
  if (headerFields.length > 0) {
    args.push(`--http-header-fields=${headerFields.join(',')}`)
  }
  args.push('--', input.urlOrPath)

  const proc = spawn(mpvExe, args, {
    windowsHide: false,
    stdio: 'ignore'
  })

  const session: MpvSessionState = {
    proc,
    socket: null,
    pollTimer: null,
    connectTimer: null,
    input,
    positionSec: input.startPositionSec ?? 0,
    durationSec: 0,
    receivedPosition: false,
    lastPersistAt: 0,
    buffer: '',
    closed: false
  }

  // 切集或关闭可能早于 spawn 事件，先登记本次请求以便准确取消。
  activeSession = session
  proc.on('error', () => cleanupSession(session, OPEN_FAILED))
  proc.once('exit', (code) => {
    // 打开失败时，mpv 可能在命名管道建立之前就已退出。
    cleanupSession(session, code !== null && code !== 0 ? OPEN_FAILED : undefined)
  })
  proc.once('spawn', () => {
    if (session.closed) return
    session.connectTimer = setTimeout(() => connectPipeWithRetry(session), 450)
    emitStatus({
      requestId: input.requestId,
      running: true,
      positionSec: session.positionSec,
      durationSec: 0
    })
  })
}
