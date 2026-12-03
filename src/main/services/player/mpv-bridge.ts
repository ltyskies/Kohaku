import { spawn, type ChildProcess } from 'child_process'
import { existsSync } from 'fs'
import { createConnection, type Socket } from 'net'
import type { BrowserWindow } from 'electron'
import { saveWatchProgress } from '@main/services/anime/history'
import { getSettingsBundle } from '@main/services/settings'
import { IPC_CHANNELS } from '@shared/ipc-channels'
import type { MpvLaunchInput, MpvStatusEvent } from '@shared/types'

const MPV_PIPE_PATH = '\\\\.\\pipe\\kohaku-mpv'
const POLL_INTERVAL_MS = 2000

interface MpvSessionState {
  proc: ChildProcess
  socket: Socket | null
  pollTimer: ReturnType<typeof setInterval> | null
  connectTimer: ReturnType<typeof setTimeout> | null
  input: MpvLaunchInput
  positionSec: number
  durationSec: number
  lastPersistAt: number
  autoSynced: boolean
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

export function getMpvStatus(): MpvStatusEvent {
  if (!activeSession) {
    return { running: false, positionSec: 0, durationSec: 0 }
  }
  return {
    running: true,
    positionSec: activeSession.positionSec,
    durationSec: activeSession.durationSec,
    title: activeSession.input.title,
    autoSyncedToBgm: activeSession.autoSynced
  }
}

async function persistSessionProgress(session: MpvSessionState, force = false): Promise<void> {
  const { bangumiSubjectId, episodeId, episodeSort, sourceId, channelName } = session.input
  if (!bangumiSubjectId || !episodeId) return
  if (session.durationSec <= 0 && session.positionSec <= 0) return

  const now = Date.now()
  if (!force && now - session.lastPersistAt < 8000) return
  session.lastPersistAt = now

  try {
    const res = await saveWatchProgress({
      bangumiSubjectId,
      episodeId,
      episodeSort: episodeSort ?? null,
      lastSourceId: sourceId ?? null,
      lastChannel: channelName ?? null,
      positionSec: session.positionSec,
      durationSec: session.durationSec
    })
    if (res.autoSyncedToBgm) {
      session.autoSynced = true
      emitStatus({
        running: !session.closed,
        positionSec: session.positionSec,
        durationSec: session.durationSec,
        title: session.input.title,
        autoSyncedToBgm: true
      })
    }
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
    running: false,
    positionSec: session.positionSec,
    durationSec: session.durationSec,
    title: session.input.title,
    error: errorMsg,
    autoSyncedToBgm: session.autoSynced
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
          request_id?: number
          error?: string
          data?: unknown
        }
        if (msg.error !== 'success') continue
        if (msg.request_id === 1 && typeof msg.data === 'number' && Number.isFinite(msg.data)) {
          session.positionSec = msg.data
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
        running: true,
        positionSec: session.positionSec,
        durationSec: session.durationSec,
        title: session.input.title,
        autoSyncedToBgm: session.autoSynced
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

export function stopMpv(): void {
  if (!activeSession) {
    emitStatus({ running: false, positionSec: 0, durationSec: 0 })
    return
  }
  const session = activeSession
  try {
    if (!session.proc.killed) {
      session.proc.kill()
    }
  } catch {
    // ignore
  }
  cleanupSession(session)
}

export async function launchMpv(input: MpvLaunchInput): Promise<MpvStatusEvent> {
  stopMpv()

  const { tools } = getSettingsBundle()
  const mpvExe = tools.mpvPath.trim() || 'mpv.exe'
  if (tools.mpvPath.trim() && !existsSync(tools.mpvPath.trim())) {
    throw new Error(`未找到配置路径下的 mpv.exe：${tools.mpvPath.trim()}`)
  }

  const args: string[] = [
    input.urlOrPath,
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
    lastPersistAt: 0,
    autoSynced: false,
    buffer: '',
    closed: false
  }

  return await new Promise<MpvStatusEvent>((resolve, reject) => {
    let settled = false

    const onSpawn = () => {
      if (settled) return
      settled = true
      proc.off('error', onStartupError)

      activeSession = session

      proc.on('error', (err) => {
        cleanupSession(session, `外部 MPV 运行异常：${err.message}`)
      })

      proc.on('exit', () => {
        cleanupSession(session)
      })

      // 延迟 450ms 等待 MPV 初始化 Named Pipe
      session.connectTimer = setTimeout(() => {
        connectPipeWithRetry(session, 0)
      }, 450)

      const initialStatus = getMpvStatus()
      emitStatus(initialStatus)
      resolve(initialStatus)
    }

    const onStartupError = (err: Error) => {
      if (settled) return
      settled = true
      proc.off('spawn', onSpawn)
      session.closed = true
      reject(
        new Error(
          `启动 mpv.exe 失败：${err.message}（请在「设置 -> 工具路径」配置 mpv.exe）`
        )
      )
    }

    proc.once('spawn', onSpawn)
    proc.once('error', onStartupError)
  })
}
