import { execFile, type ChildProcess } from 'child_process'
import { randomUUID } from 'crypto'
import { desc, eq } from 'drizzle-orm'
import { getDb } from '@main/db/client'
import { games, gameSessions } from '@main/db/schema'
import type { GameSession, RunningGameState } from '@shared/types'

const POLL_INTERVAL_MS = 3000
const FAST_EXIT_THRESHOLD_MS = 5000
const PROCESS_APPEAR_GRACE_MS = 25000

interface TrackedGame {
  state: RunningGameState
  timer: NodeJS.Timeout | null
  settled: boolean
  seenAlive: boolean
}

type RunningListener = (running: RunningGameState[]) => void
type SessionListener = (session: GameSession) => void

const activeGames = new Map<string, TrackedGame>()
const runningListeners = new Set<RunningListener>()
const sessionListeners = new Set<SessionListener>()

function emitRunningChanged(): void {
  const snapshot = getRunningGames()
  for (const listener of runningListeners) {
    listener(snapshot)
  }
}

function emitSessionRecorded(session: GameSession): void {
  for (const listener of sessionListeners) {
    listener(session)
  }
}

export function onRunningGamesChanged(listener: RunningListener): () => void {
  runningListeners.add(listener)
  return () => runningListeners.delete(listener)
}

export function onGameSessionRecorded(listener: SessionListener): () => void {
  sessionListeners.add(listener)
  return () => sessionListeners.delete(listener)
}

export function getRunningGames(): RunningGameState[] {
  return Array.from(activeGames.values()).map((entry) => ({ ...entry.state }))
}

export function isGameRunning(gameId: string): boolean {
  return activeGames.has(gameId)
}

export function listGameSessions(gameId: string, limit = 50): GameSession[] {
  const db = getDb()
  return db
    .select()
    .from(gameSessions)
    .where(eq(gameSessions.gameId, gameId))
    .orderBy(desc(gameSessions.startedAt))
    .limit(limit)
    .all()
}

export function queryRunningProcessNames(): Promise<Set<string>> {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      resolve(new Set())
      return
    }
    execFile(
      'tasklist',
      ['/FO', 'CSV', '/NH'],
      { windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      (error, stdout) => {
        if (error || !stdout) {
          resolve(new Set())
          return
        }
        const names = new Set<string>()
        for (const line of stdout.split(/\r?\n/)) {
          const match = /^"([^"]+)"/.exec(line.trim())
          if (match?.[1]) {
            names.add(match[1].toLowerCase())
          }
        }
        resolve(names)
      }
    )
  })
}

function normalizeProcName(name: string): string {
  const trimmed = name.trim().toLowerCase()
  if (!trimmed) return ''
  return trimmed.endsWith('.exe') ? trimmed : `${trimmed}.exe`
}

function settleTrackedGame(gameId: string): void {
  const entry = activeGames.get(gameId)
  if (!entry || entry.settled) return

  entry.settled = true
  if (entry.timer) {
    clearInterval(entry.timer)
    entry.timer = null
  }
  activeGames.delete(gameId)

  const endedAt = Date.now()
  const durationSec = Math.max(1, Math.round((endedAt - entry.state.startedAt) / 1000))

  try {
    const db = getDb()
    const row = db.select().from(games).where(eq(games.id, gameId)).get()
    if (row) {
      const session: GameSession = {
        id: randomUUID(),
        gameId,
        startedAt: entry.state.startedAt,
        endedAt,
        durationSec
      }

      db.insert(gameSessions).values(session).run()
      db.update(games)
        .set({
          totalPlaytimeSec: row.totalPlaytimeSec + durationSec,
          lastPlayedAt: endedAt,
          playStatus: row.playStatus === 'unplayed' ? 'playing' : row.playStatus,
          updatedAt: endedAt
        })
        .where(eq(games.id, gameId))
        .run()

      emitSessionRecorded(session)
    }
  } catch {
    // 忽略数据库退出阶段写入异常
  }

  emitRunningChanged()
}

function startProcessPolling(entry: TrackedGame): void {
  if (entry.settled || entry.timer) return
  entry.state.trackingMode = 'poll'
  const targetProc = normalizeProcName(entry.state.monitoredProcName)
  if (!targetProc) {
    settleTrackedGame(entry.state.gameId)
    return
  }

  emitRunningChanged()

  const pollStartAt = Date.now()
  let checking = false

  entry.timer = setInterval(() => {
    if (entry.settled || checking) return
    checking = true

    void queryRunningProcessNames()
      .then((procs) => {
        if (entry.settled) return
        const isAlive = procs.has(targetProc)
        if (isAlive) {
          entry.seenAlive = true
          return
        }

        // 已观察到目标进程运行过，或超过启动宽限期仍未出现，则结算本次会话
        const elapsedSincePollStart = Date.now() - pollStartAt
        if (entry.seenAlive || elapsedSincePollStart >= PROCESS_APPEAR_GRACE_MS) {
          settleTrackedGame(entry.state.gameId)
        }
      })
      .finally(() => {
        checking = false
      })
  }, POLL_INTERVAL_MS)
}

export function trackLaunchedGame(params: {
  gameId: string
  title: string
  child: ChildProcess
  monitoredProcName: string
  forcePoll: boolean
}): RunningGameState {
  const startedAt = Date.now()
  const state: RunningGameState = {
    gameId: params.gameId,
    title: params.title,
    startedAt,
    pid: params.child.pid,
    trackingMode: params.forcePoll ? 'poll' : 'child',
    monitoredProcName: params.monitoredProcName
  }

  const entry: TrackedGame = {
    state,
    timer: null,
    settled: false,
    seenAlive: false
  }

  activeGames.set(params.gameId, entry)
  emitRunningChanged()

  if (params.forcePoll) {
    startProcessPolling(entry)
  } else {
    params.child.once('exit', () => {
      if (entry.settled) return
      const elapsed = Date.now() - startedAt
      // 若子进程 5 秒内快速退出（启动器/加密壳/LE 壳），降级轮询真实进程名
      if (elapsed < FAST_EXIT_THRESHOLD_MS && entry.state.monitoredProcName) {
        startProcessPolling(entry)
      } else {
        settleTrackedGame(params.gameId)
      }
    })

    params.child.once('error', () => {
      if (!entry.settled) {
        settleTrackedGame(params.gameId)
      }
    })
  }

  return { ...state }
}

export function stopAllTrackers(): void {
  for (const gameId of Array.from(activeGames.keys())) {
    settleTrackedGame(gameId)
  }
}
