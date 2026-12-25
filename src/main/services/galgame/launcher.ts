import { spawn, type ChildProcess } from 'child_process'
import { existsSync } from 'fs'
import { basename, dirname } from 'path'
import { getSettingsBundle } from '@main/services/settings'
import type { RunningGameState } from '@shared/types'
import { getGameById } from './library'
import {
  isGameRunning,
  queryRunningProcessNames,
  trackLaunchedGame
} from './process-tracker'

function parseCommandArgs(raw: string): string[] {
  const trimmed = raw.trim()
  if (!trimmed) return []

  const args: string[] = []
  let current = ''
  let inQuotes = false
  let quoteChar = '"'

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i]
    if (inQuotes) {
      if (ch === quoteChar) {
        inQuotes = false
      } else {
        current += ch
      }
    } else if (ch === '"' || ch === "'") {
      inQuotes = true
      quoteChar = ch
    } else if (/\s/.test(ch)) {
      if (current) {
        args.push(current)
        current = ''
      }
    } else {
      current += ch
    }
  }

  if (current) args.push(current)
  return args
}

function startProcess(
  label: string,
  command: string,
  args: string[],
  cwd: string
): Promise<ChildProcess> {
  return new Promise((resolve, reject) => {
    const failed = (cause: unknown) => {
      reject(new Error(`${label}启动失败，请检查程序路径和运行权限`, { cause }))
    }
    try {
      const child = spawn(command, args, {
        cwd,
        detached: true,
        stdio: 'ignore',
        windowsHide: false
      })
      // 创建失败时只发 error，不会发 spawn。辅助程序也必须监听此事件。
      child.once('error', failed)
      child.once('spawn', () => {
        child.unref()
        resolve(child)
      })
    } catch (error) {
      failed(error)
    }
  })
}

async function ensureMagpieStarted(magpiePath: string): Promise<void> {
  const trimmed = magpiePath.trim()
  if (!trimmed || !existsSync(trimmed)) {
    throw new Error('未设置有效的 Magpie 程序路径，请在「设置 -> 工具与网络」中配置')
  }

  const running = await queryRunningProcessNames()
  const magpieName = basename(trimmed).toLowerCase()
  if (running?.has(magpieName)) {
    return
  }

  await startProcess('Magpie', trimmed, [], dirname(trimmed))
}

const launching = new Set<string>()

export function isGameBusy(gameId: string): boolean {
  return launching.has(gameId) || isGameRunning(gameId)
}

export async function launchGame(
  gameId: string,
  onEarlyExit: (title: string) => void
): Promise<RunningGameState> {
  if (isGameBusy(gameId)) {
    throw new Error('该游戏正在启动或运行中')
  }
  launching.add(gameId)
  try {
    return await startGame(gameId, onEarlyExit)
  } finally {
    launching.delete(gameId)
  }
}

async function startGame(
  gameId: string,
  onEarlyExit: (title: string) => void
): Promise<RunningGameState> {
  const game = getGameById(gameId)
  if (!game) throw new Error('未找到对应的游戏记录')

  if (!existsSync(game.exePath)) {
    throw new Error('找不到游戏主程序，可能已被移动或删除')
  }

  const { tools } = getSettingsBundle()
  const workDir =
    game.workDir && existsSync(game.workDir) ? game.workDir : dirname(game.exePath)
  const extraArgs = parseCommandArgs(game.launchConfig.extraArgs)

  const monitoredProcName =
    game.monitorProcName?.trim() || basename(game.exePath)

  let command = game.exePath
  let spawnArgs = extraArgs
  let label = '游戏'
  let forcePoll = Boolean(game.monitorProcName?.trim())

  if (game.launchConfig.mode === 'locale_emulator') {
    const lePath = tools.localeEmulatorPath.trim()
    if (!lePath || !existsSync(lePath)) {
      throw new Error(
        '未设置有效的 Locale Emulator 路径，请在「设置 -> 工具与网络」中配置'
      )
    }

    command = lePath
    label = 'Locale Emulator'
    const profile = game.launchConfig.leProfile.trim()
    spawnArgs = profile
      ? ['-runas', profile, game.exePath, ...extraArgs]
      : ['-run', game.exePath, ...extraArgs]
    // LEProc.exe 会拉起目标游戏后自行退出，强制使用进程轮询
    forcePoll = true
  }

  if (game.launchConfig.useMagpie) {
    await ensureMagpieStarted(tools.magpiePath)
  }
  const child = await startProcess(label, command, spawnArgs, workDir)

  const title = game.customName || game.title
  return trackLaunchedGame({
    gameId: game.id,
    title,
    child,
    monitoredProcName,
    forcePoll,
    onEarlyExit: () => onEarlyExit(title)
  })
}
