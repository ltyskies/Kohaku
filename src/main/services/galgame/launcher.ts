import { spawn } from 'child_process'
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

async function ensureMagpieStarted(magpiePath: string): Promise<void> {
  const trimmed = magpiePath.trim()
  if (!trimmed || !existsSync(trimmed)) {
    throw new Error('未设置有效的 Magpie 程序路径，请在「设置 -> 工具与网络」中配置')
  }

  const running = await queryRunningProcessNames()
  const magpieName = basename(trimmed).toLowerCase()
  if (running.has(magpieName)) {
    return
  }

  const magpieChild = spawn(trimmed, [], {
    cwd: dirname(trimmed),
    detached: true,
    stdio: 'ignore',
    windowsHide: false
  })
  magpieChild.unref()
}

export async function launchGame(gameId: string): Promise<RunningGameState> {
  const game = getGameById(gameId)
  if (!game) throw new Error('未找到对应的游戏记录')

  if (isGameRunning(gameId)) {
    throw new Error('该游戏正在运行与计时中')
  }

  if (!existsSync(game.exePath)) {
    throw new Error('找不到游戏主程序，可能已被移动或删除')
  }

  const { tools } = getSettingsBundle()
  const workDir =
    game.workDir && existsSync(game.workDir) ? game.workDir : dirname(game.exePath)
  const extraArgs = parseCommandArgs(game.launchConfig.extraArgs)

  if (game.launchConfig.useMagpie) {
    await ensureMagpieStarted(tools.magpiePath)
  }

  const monitoredProcName =
    game.monitorProcName?.trim() || basename(game.exePath)

  let command = game.exePath
  let spawnArgs = extraArgs
  let spawnCwd = workDir
  let forcePoll = Boolean(game.monitorProcName?.trim())

  if (game.launchConfig.mode === 'locale_emulator') {
    const lePath = tools.localeEmulatorPath.trim()
    if (!lePath || !existsSync(lePath)) {
      throw new Error(
        '未设置有效的 Locale Emulator 路径，请在「设置 -> 工具与网络」中配置'
      )
    }

    command = lePath
    spawnCwd = workDir
    const profile = game.launchConfig.leProfile.trim()
    spawnArgs = profile
      ? ['-runas', profile, game.exePath, ...extraArgs]
      : ['-run', game.exePath, ...extraArgs]
    // LEProc.exe 会拉起目标游戏后自行退出，强制使用进程轮询
    forcePoll = true
  }

  const child = spawn(command, spawnArgs, {
    cwd: spawnCwd,
    detached: true,
    stdio: 'ignore',
    windowsHide: false
  })

  child.unref()

  return trackLaunchedGame({
    gameId: game.id,
    title: game.customName || game.title,
    child,
    monitoredProcName,
    forcePoll
  })
}
