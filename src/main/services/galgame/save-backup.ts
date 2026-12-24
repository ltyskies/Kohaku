import AdmZip from 'adm-zip'
import { randomUUID } from 'crypto'
import { existsSync, lstatSync, mkdirSync, realpathSync, statSync, unlinkSync, writeFileSync } from 'fs'
import { homedir } from 'os'
import { isAbsolute, join, relative, resolve, sep } from 'path'
import { desc, eq } from 'drizzle-orm'
import { getDb } from '@main/db/client'
import { gameBackups } from '@main/db/schema'
import { resolveInstallSubdir } from '@main/services/paths'
import { getSettingsBundle } from '@main/services/settings'
import type {
  GameBackup,
  RestoreBackupResult,
  SaveDirCheckResult
} from '@shared/types'
import { getGameById } from './library'

const MAX_BACKUPS_PER_GAME = 30

export function expandWindowsEnvVars(rawPath: string): string {
  const trimmed = rawPath.trim()
  if (!trimmed) return ''

  const envMap = new Map<string, string>()
  for (const [k, v] of Object.entries(process.env)) {
    if (typeof v === 'string') {
      envMap.set(k.toUpperCase(), v)
    }
  }

  const home = homedir()
  if (!envMap.has('USERPROFILE')) envMap.set('USERPROFILE', home)
  if (!envMap.has('DOCUMENTS')) envMap.set('DOCUMENTS', join(home, 'Documents'))
  if (!envMap.has('MYDOCUMENTS')) envMap.set('MYDOCUMENTS', join(home, 'Documents'))

  const expanded = trimmed.replace(/%([^%]+)%/g, (full, varName: string) => {
    const val = envMap.get(varName.toUpperCase())
    return val ?? full
  })

  return resolve(expanded)
}

export function resolveSaveDir(rawPath: string): SaveDirCheckResult {
  const resolvedPath = expandWindowsEnvVars(rawPath)
  if (!resolvedPath || !existsSync(resolvedPath)) {
    return {
      rawPath,
      resolvedPath,
      exists: false,
      isDirectory: false
    }
  }
  const stat = statSync(resolvedPath)
  return {
    rawPath,
    resolvedPath,
    exists: true,
    isDirectory: stat.isDirectory()
  }
}

function getBackupRootDir(): string {
  const { tools } = getSettingsBundle()
  const customRoot = tools.defaultBackupDir.trim()
  if (customRoot) {
    const resolved = expandWindowsEnvVars(customRoot)
    mkdirSync(resolved, { recursive: true })
    return resolved
  }
  return resolveInstallSubdir('backups', 'galgame')
}

function formatTimestamp(date: Date): string {
  const pad = (n: number, len = 2) => String(n).padStart(len, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}-${pad(date.getMilliseconds(), 3)}`
}

function mapBackupRow(row: typeof gameBackups.$inferSelect): GameBackup {
  return {
    id: row.id,
    gameId: row.gameId,
    zipPath: row.zipPath,
    sizeBytes: row.sizeBytes,
    note: row.note,
    isAuto: row.isAuto === 1,
    createdAt: row.createdAt
  }
}

export function listGameBackups(gameId: string): GameBackup[] {
  const db = getDb()
  const rows = db
    .select()
    .from(gameBackups)
    .where(eq(gameBackups.gameId, gameId))
    .orderBy(desc(gameBackups.createdAt))
    .all()
  return rows.map(mapBackupRow)
}

export function createGameBackup(
  gameId: string,
  options: { note?: string; isAuto?: boolean } = {}
): GameBackup {
  const backup = writeGameBackup(gameId, options)
  pruneGameBackups(gameId, [backup.id])
  return backup
}

function writeGameBackup(
  gameId: string,
  options: { note?: string; isAuto?: boolean }
): GameBackup {
  const game = getGameById(gameId)
  if (!game) throw new Error('未找到对应的游戏记录')
  if (!game.saveDir?.trim()) {
    throw new Error('尚未配置该游戏的存档目录，请先在游戏详情中填写存档路径')
  }

  const check = resolveSaveDir(game.saveDir)
  if (!check.exists || !check.isDirectory) {
    throw new Error(`存档目录不存在或不是文件夹：${check.resolvedPath}`)
  }

  const gameBackupDir = join(getBackupRootDir(), gameId)
  mkdirSync(gameBackupDir, { recursive: true })
  const rel = relative(realpathSync(check.resolvedPath), realpathSync(gameBackupDir))
  if (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep)) {
    throw new Error('备份目录不能位于存档目录内，请在设置中更换备份目录')
  }

  const now = new Date()
  const id = randomUUID()
  const stamp = formatTimestamp(now)
  let zipPath = join(gameBackupDir, `${stamp}.zip`)
  if (existsSync(zipPath)) zipPath = join(gameBackupDir, `${stamp}-${id}.zip`)

  const zip = new AdmZip()
  zip.addLocalFolder(check.resolvedPath)
  writeFileSync(zipPath, zip.toBuffer(), { flag: 'wx' })

  const sizeBytes = statSync(zipPath).size
  const createdAt = now.getTime()

  const db = getDb()
  db.insert(gameBackups)
    .values({
      id,
      gameId,
      zipPath,
      sizeBytes,
      note: options.note?.trim() || null,
      isAuto: options.isAuto ? 1 : 0,
      createdAt
    })
    .run()

  return {
    id,
    gameId,
    zipPath,
    sizeBytes,
    note: options.note?.trim() || null,
    isAuto: Boolean(options.isAuto),
    createdAt
  }
}

function removeBackup(row: Pick<GameBackup, 'id' | 'zipPath'>): void {
  const db = getDb()
  // 旧版同一毫秒的多条记录可能共用一个 ZIP。Windows 路径大小写和分隔符可能不同。
  const shared = db.select({ id: gameBackups.id, zipPath: gameBackups.zipPath })
    .from(gameBackups)
    .all()
    .some((other) => other.id !== row.id && relative(other.zipPath, row.zipPath) === '')
  if (!shared && lstatSync(row.zipPath, { throwIfNoEntry: false })) {
    unlinkSync(row.zipPath)
  }
  db.delete(gameBackups).where(eq(gameBackups.id, row.id)).run()
}

function pruneGameBackups(gameId: string, protectedIds: string[]): void {
  const backups = listGameBackups(gameId)
  let excess = backups.length - MAX_BACKUPS_PER_GAME
  if (excess <= 0) return

  for (let i = backups.length - 1; i >= 0; i--) {
    const item = backups[i]
    if (protectedIds.includes(item.id)) continue
    try {
      removeBackup(item)
    } catch {
      // 文件被占用时保留记录，避免继续淘汰较新的备份。
      break
    }
    if (--excess === 0) break
  }
}

export function restoreGameBackup(
  gameId: string,
  backupId: string
): RestoreBackupResult {
  const game = getGameById(gameId)
  if (!game) throw new Error('未找到对应的游戏记录')
  if (!game.saveDir?.trim()) {
    throw new Error('尚未配置该游戏的存档目录')
  }

  const db = getDb()
  const backupRow = db
    .select()
    .from(gameBackups)
    .where(eq(gameBackups.id, backupId))
    .get()
  if (!backupRow || backupRow.gameId !== gameId) {
    throw new Error('未找到指定的存档快照')
  }
  if (!existsSync(backupRow.zipPath)) {
    throw new Error(`存档快照文件已丢失：${backupRow.zipPath}`)
  }

  const zip = new AdmZip(backupRow.zipPath)
  if (!zip.test()) throw new Error('存档快照校验失败，已停止恢复')

  const check = resolveSaveDir(game.saveDir)
  if (!check.exists) {
    mkdirSync(check.resolvedPath, { recursive: true })
  }

  // 安全策略（强制）：恢复存档前先自动备份当前存档，防误操作丢档
  const autoBackup = writeGameBackup(gameId, {
    note: '恢复存档前自动保护备份',
    isAuto: true
  })

  zip.extractAllTo(check.resolvedPath, true)
  // 解压失败时保留全部快照，确保可从保护备份回退。
  pruneGameBackups(gameId, [backupId, autoBackup.id])

  return {
    restoredBackupId: backupId,
    autoBackup
  }
}

export function deleteGameBackup(backupId: string): void {
  const db = getDb()
  const row = db
    .select()
    .from(gameBackups)
    .where(eq(gameBackups.id, backupId))
    .get()
  if (row) removeBackup(row)
}
