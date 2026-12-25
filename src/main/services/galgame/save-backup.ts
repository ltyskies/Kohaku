import AdmZip from 'adm-zip'
import { randomUUID } from 'crypto'
import {
  constants, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync,
  readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync
} from 'fs'
import { homedir } from 'os'
import { dirname, isAbsolute, join, normalize, relative, resolve, sep } from 'path'
import { desc, eq } from 'drizzle-orm'
import { getDb } from '@main/db/client'
import { gameBackups } from '@main/db/schema'
import { resolveInstallSubdir } from '@main/services/paths'
import { getSettingsBundle } from '@main/services/settings'
import type {
  GameBackup,
  RestoreBackupPlan,
  RestoreBackupResult,
  SaveDirCheckResult
} from '@shared/types'
import { getGameById } from './library'
import { isGameBusy } from './launcher'

const MAX_BACKUPS_PER_GAME = 30

function containsPath(root: string, target: string): boolean {
  const rel = relative(root, target)
  return !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep)
}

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
  if (containsPath(realpathSync(check.resolvedPath), realpathSync(gameBackupDir))) {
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

function listSaveFiles(root: string): string[] {
  const files: string[] = []
  function visit(dir: string) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) visit(path)
      else if (entry.isFile()) files.push(relative(root, path))
      else throw new Error('存档内含链接或特殊文件，请改用独立的存档目录')
    }
  }
  visit(root)
  return files.sort()
}

function readRestoreSource(gameId: string, backupId: string) {
  if (isGameBusy(gameId)) throw new Error('请先退出游戏再恢复存档')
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
  if (statSync(backupRow.zipPath).size !== backupRow.sizeBytes) {
    throw new Error('存档快照大小与备份记录不符，已停止恢复')
  }

  const check = resolveSaveDir(game.saveDir)
  const dir = check.resolvedPath
  const root = check.exists ? realpathSync(dir) : dir
  const protectedPaths = [
    homedir(), join(homedir(), 'Documents'), join(homedir(), 'Desktop'),
    join(homedir(), 'Downloads'), process.env.APPDATA, process.env.LOCALAPPDATA,
    process.env.SystemRoot, process.cwd(), process.execPath, game.exePath,
    realpathSync(backupRow.zipPath)
  ]
  if (
    (check.exists && !check.isDirectory) ||
    lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink() ||
    dirname(root) === root ||
    protectedPaths.some((path) => path && isAbsolute(path) && containsPath(root, path))
  ) {
    throw new Error('请将存档路径设为游戏专用的存档文件夹，再进行恢复')
  }

  const zip = new AdmZip(backupRow.zipPath)
  const archived = new Set<string>()
  for (const entry of zip.getEntries()) {
    const name = normalize(entry.entryName)
    if (isAbsolute(name) || name.includes(':') || !containsPath(dir, join(dir, name))) {
      throw new Error('存档快照中含有无效路径，已停止恢复')
    }
    if (!entry.isDirectory) archived.add(name.toLowerCase())
  }
  const files = check.exists ? listSaveFiles(dir) : []
  const extraFiles = files.filter((file) => !archived.has(file.toLowerCase()))
  return { dir, zip, files, extraFiles }
}

export function previewGameRestore(gameId: string, backupId: string): RestoreBackupPlan {
  const { dir, extraFiles } = readRestoreSource(gameId, backupId)
  return { backupId, resolvedPath: dir, extraFiles, keepFiles: [] }
}

function verifySnapshot(zip: AdmZip, dir: string, expectedFiles?: string[]): void {
  const files = new Set(listSaveFiles(dir))
  if (expectedFiles && (expectedFiles.length !== files.size || expectedFiles.some((file) => !files.has(file)))) {
    throw new Error('存档目录发生变化，已停止恢复')
  }
  for (const entry of zip.getEntries()) {
    if (entry.isDirectory) continue
    const file = normalize(entry.entryName)
    if (!files.delete(file) || !entry.getData().equals(readFileSync(join(dir, file)))) {
      throw new Error('文件与存档快照不一致，已停止恢复')
    }
  }
  if (files.size) throw new Error('存档目录发生变化，已停止恢复')
}

export function restoreGameBackup(gameId: string, plan: RestoreBackupPlan): RestoreBackupResult {
  const { backupId } = plan
  const { dir, zip, files, extraFiles } = readRestoreSource(gameId, backupId)
  if (
    plan.resolvedPath !== dir ||
    extraFiles.length !== plan.extraFiles.length ||
    extraFiles.some((file, i) => file !== plan.extraFiles[i])
  ) {
    throw new Error('存档目录已变化，请重新确认要恢复的文件')
  }
  if (!zip.test()) throw new Error('存档快照校验失败，已停止恢复')
  mkdirSync(dir, { recursive: true })
  const work = mkdtempSync(join(dirname(dir), '.kohaku-restore-'))
  const staged = join(work, 'snapshot')
  const previous = join(work, 'previous')
  let retainPrevious = false
  try {
    mkdirSync(staged)
    zip.extractAllTo(staged, false)
    verifySnapshot(zip, staged)
    const autoBackup = writeGameBackup(gameId, {
      note: '恢复存档前自动保护备份',
      isAuto: true
    })
    const protection = new AdmZip(autoBackup.zipPath)
    const keep = new Set(plan.keepFiles)
    // 只使用主进程刚枚举出的相对路径。未选中的额外文件仍在保护备份中。
    for (const file of extraFiles) {
      if (!keep.has(file)) continue
      const target = join(staged, file)
      mkdirSync(dirname(target), { recursive: true })
      copyFileSync(join(dir, file), target, constants.COPYFILE_EXCL)
    }

    // 两次重命名都在同一卷内进行。切换失败时先把原目录放回，绝不清理未回退的原件。
    renameSync(dir, previous)
    try {
      verifySnapshot(protection, previous, files)
      renameSync(staged, dir)
    } catch (error) {
      try {
        renameSync(previous, dir)
      } catch {
        retainPrevious = true
        throw new Error(`恢复中断，原存档保留在 ${previous}，也可使用自动保护备份`, { cause: error })
      }
      throw error
    }
    pruneGameBackups(gameId, [backupId, autoBackup.id])
    return { restoredBackupId: backupId, autoBackup }
  } finally {
    if (!retainPrevious) {
      try {
        rmSync(work, { recursive: true, force: true })
      } catch (error) {
        console.warn('存档恢复临时目录清理失败', work, error)
      }
    }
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
