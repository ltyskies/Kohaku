import { randomUUID } from 'crypto'
import { existsSync, readdirSync, statSync } from 'fs'
import { basename, dirname, extname, join } from 'path'
import { desc, eq, inArray } from 'drizzle-orm'
import { getDb } from '@main/db/client'
import { gameGroupItems, gameGroups, games } from '@main/db/schema'
import { fetchBuffer } from '@main/services/api/http'
import {
  importGameAssetFile,
  saveGameAssetBuffer,
  type GameAssetKind
} from '@main/services/assets'
import {
  DEFAULT_LAUNCH_CONFIG,
  type ApplyMetadataInput,
  type GameCreateInput,
  type GameGroup,
  type GamePlayStatus,
  type GameRecord,
  type GameUpdateInput,
  type InspectImportResult,
  type LaunchConfig
} from '@shared/types'

const IGNORED_EXE_PATTERNS = [
  /^unins\d*\.exe$/i,
  /^uninstall/i,
  /^setup/i,
  /^vc_redist/i,
  /^dxsetup/i,
  /^unitycrashhandler/i,
  /^crashreport/i,
  /^ue4prereq/i,
  /^dotnet/i,
  /^config/i,
  /^update/i
]

function parseStringArray(raw: string | null | undefined): string[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

function parseLaunchConfig(raw: string | null | undefined): LaunchConfig {
  if (!raw) return { ...DEFAULT_LAUNCH_CONFIG }
  try {
    const parsed = JSON.parse(raw) as Partial<LaunchConfig>
    return {
      mode: parsed.mode === 'locale_emulator' ? 'locale_emulator' : 'direct',
      leProfile: typeof parsed.leProfile === 'string' ? parsed.leProfile : '',
      useMagpie: Boolean(parsed.useMagpie),
      extraArgs: typeof parsed.extraArgs === 'string' ? parsed.extraArgs : ''
    }
  } catch {
    return { ...DEFAULT_LAUNCH_CONFIG }
  }
}

function normalizePlayStatus(raw: string | null | undefined): GamePlayStatus {
  if (raw === 'playing' || raw === 'finished' || raw === 'shelved') return raw
  return 'unplayed'
}

function mapGameRow(
  row: typeof games.$inferSelect,
  groupIds: string[]
): GameRecord {
  return {
    id: row.id,
    title: row.title,
    originalTitle: row.originalTitle,
    customName: row.customName,
    aliases: parseStringArray(row.aliasesJson),
    exePath: row.exePath,
    workDir: row.workDir,
    monitorProcName: row.monitorProcName,
    saveDir: row.saveDir,
    coverUrl: row.coverPath,
    bgUrl: row.bgPath,
    description: row.description,
    developer: row.developer,
    releaseDate: row.releaseDate,
    tags: parseStringArray(row.tagsJson),
    playStatus: normalizePlayStatus(row.playStatus),
    isNsfw: row.isNsfw === 1,
    totalPlaytimeSec: row.totalPlaytimeSec,
    lastPlayedAt: row.lastPlayedAt,
    launchConfig: parseLaunchConfig(row.launchConfigJson),
    bangumiId: row.bangumiId,
    vndbId: row.vndbId,
    ymgalId: row.ymgalId,
    groupIds,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  }
}

export function listGames(): GameRecord[] {
  const db = getDb()
  const rows = db.select().from(games).orderBy(desc(games.updatedAt)).all()
  const links = db.select().from(gameGroupItems).all()

  const groupMap = new Map<string, string[]>()
  for (const link of links) {
    const existing = groupMap.get(link.gameId)
    if (existing) {
      existing.push(link.groupId)
    } else {
      groupMap.set(link.gameId, [link.groupId])
    }
  }

  return rows.map((row) => mapGameRow(row, groupMap.get(row.id) ?? []))
}

export function getGameById(gameId: string): GameRecord | null {
  const db = getDb()
  const row = db.select().from(games).where(eq(games.id, gameId)).get()
  if (!row) return null

  const links = db
    .select()
    .from(gameGroupItems)
    .where(eq(gameGroupItems.gameId, gameId))
    .all()

  return mapGameRow(
    row,
    links.map((l) => l.groupId)
  )
}

function cleanSuggestedTitle(rawName: string): string {
  return rawName
    .replace(/\.exe$/i, '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[_]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim() || rawName
}

function scanExecutables(dirPath: string): string[] {
  const results: string[] = []
  try {
    const entries = readdirSync(dirPath, { withFileTypes: true })
    for (const entry of entries) {
      const fullPath = join(dirPath, entry.name)
      if (entry.isFile() && extname(entry.name).toLowerCase() === '.exe') {
        results.push(fullPath)
      }
    }
    // 扫描一层子目录，兼容 bin/ 或 game/ 子目录结构
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      if (entry.name.startsWith('.') || /^savedata|save|backup|data$/i.test(entry.name)) {
        continue
      }
      try {
        const subEntries = readdirSync(join(dirPath, entry.name), { withFileTypes: true })
        for (const sub of subEntries) {
          if (sub.isFile() && extname(sub.name).toLowerCase() === '.exe') {
            results.push(join(dirPath, entry.name, sub.name))
          }
        }
      } catch {
        // ignore unreadable subdirectory
      }
    }
  } catch {
    // ignore unreadable directory
  }
  return results
}

export function inspectImportPath(targetPath: string): InspectImportResult {
  if (!existsSync(targetPath)) {
    throw new Error('所选路径不存在')
  }

  const stat = statSync(targetPath)
  if (stat.isFile()) {
    const workDir = dirname(targetPath)
    const folderName = basename(workDir)
    const fileName = basename(targetPath, extname(targetPath))
    const suggestedTitle = cleanSuggestedTitle(
      folderName && folderName.length >= 2 && !/^(bin|game|win32|win64)$/i.test(folderName)
        ? folderName
        : fileName
    )
    return {
      suggestedTitle,
      exePath: targetPath,
      workDir,
      candidates: [targetPath]
    }
  }

  const candidates = scanExecutables(targetPath)
  const preferred =
    candidates.find(
      (p) => !IGNORED_EXE_PATTERNS.some((pattern) => pattern.test(basename(p)))
    ) ?? candidates[0] ?? null

  return {
    suggestedTitle: cleanSuggestedTitle(basename(targetPath)),
    exePath: preferred,
    workDir: targetPath,
    candidates
  }
}

export function createGame(input: GameCreateInput): GameRecord {
  const title = input.title.trim()
  const exePath = input.exePath.trim()
  if (!title) throw new Error('游戏标题不能为空')
  if (!exePath) throw new Error('游戏可执行文件路径不能为空')

  const db = getDb()
  const now = Date.now()
  const id = randomUUID()
  const launchConfig: LaunchConfig = {
    ...DEFAULT_LAUNCH_CONFIG,
    ...(input.launchConfig ?? {})
  }

  db.insert(games)
    .values({
      id,
      title,
      exePath,
      workDir: input.workDir?.trim() || dirname(exePath),
      monitorProcName: input.monitorProcName?.trim() || null,
      saveDir: input.saveDir?.trim() || null,
      playStatus: input.playStatus ?? 'unplayed',
      isNsfw: input.isNsfw ? 1 : 0,
      launchConfigJson: JSON.stringify(launchConfig),
      aliasesJson: '[]',
      tagsJson: '[]',
      totalPlaytimeSec: 0,
      createdAt: now,
      updatedAt: now
    })
    .run()

  if (input.groupIds && input.groupIds.length > 0) {
    setGameGroups(id, input.groupIds)
  }

  const created = getGameById(id)
  if (!created) throw new Error('创建游戏记录失败')
  return created
}

export function updateGame(gameId: string, patch: GameUpdateInput): GameRecord {
  const db = getDb()
  const existing = db.select().from(games).where(eq(games.id, gameId)).get()
  if (!existing) throw new Error('未找到对应的游戏记录')

  const updateValues: Partial<typeof games.$inferInsert> = {
    updatedAt: Date.now()
  }

  if (patch.title !== undefined) {
    const trimmed = patch.title.trim()
    if (!trimmed) throw new Error('游戏标题不能为空')
    updateValues.title = trimmed
  }
  if (patch.originalTitle !== undefined) updateValues.originalTitle = patch.originalTitle?.trim() || null
  if (patch.customName !== undefined) updateValues.customName = patch.customName?.trim() || null
  if (patch.aliases !== undefined) updateValues.aliasesJson = JSON.stringify(patch.aliases)
  if (patch.exePath !== undefined) updateValues.exePath = patch.exePath.trim()
  if (patch.workDir !== undefined) updateValues.workDir = patch.workDir?.trim() || null
  if (patch.monitorProcName !== undefined)
    updateValues.monitorProcName = patch.monitorProcName?.trim() || null
  if (patch.saveDir !== undefined) updateValues.saveDir = patch.saveDir?.trim() || null
  if (patch.description !== undefined) updateValues.description = patch.description?.trim() || null
  if (patch.developer !== undefined) updateValues.developer = patch.developer?.trim() || null
  if (patch.releaseDate !== undefined) updateValues.releaseDate = patch.releaseDate?.trim() || null
  if (patch.tags !== undefined) updateValues.tagsJson = JSON.stringify(patch.tags)
  if (patch.playStatus !== undefined) updateValues.playStatus = patch.playStatus
  if (patch.isNsfw !== undefined) updateValues.isNsfw = patch.isNsfw ? 1 : 0
  if (patch.launchConfig !== undefined)
    updateValues.launchConfigJson = JSON.stringify(patch.launchConfig)
  if (patch.bangumiId !== undefined) updateValues.bangumiId = patch.bangumiId
  if (patch.vndbId !== undefined) updateValues.vndbId = patch.vndbId
  if (patch.ymgalId !== undefined) updateValues.ymgalId = patch.ymgalId

  db.update(games).set(updateValues).where(eq(games.id, gameId)).run()

  if (patch.groupIds !== undefined) {
    setGameGroups(gameId, patch.groupIds)
  }

  const updated = getGameById(gameId)
  if (!updated) throw new Error('更新游戏记录失败')
  return updated
}

export function deleteGame(gameId: string): void {
  const db = getDb()
  db.delete(games).where(eq(games.id, gameId)).run()
}

export function setGameLocalImage(
  gameId: string,
  sourcePath: string,
  kind: 'cover' | 'bg'
): GameRecord {
  const db = getDb()
  const existing = db.select().from(games).where(eq(games.id, gameId)).get()
  if (!existing) throw new Error('未找到对应的游戏记录')

  const assetKind: GameAssetKind = kind === 'cover' ? 'covers' : 'backgrounds'
  const { assetUrl } = importGameAssetFile(sourcePath, assetKind)

  db.update(games)
    .set({
      ...(kind === 'cover' ? { coverPath: assetUrl } : { bgPath: assetUrl }),
      updatedAt: Date.now()
    })
    .where(eq(games.id, gameId))
    .run()

  const updated = getGameById(gameId)
  if (!updated) throw new Error('更新游戏图片失败')
  return updated
}

async function downloadAndCacheImage(
  remoteUrl: string,
  kind: GameAssetKind
): Promise<string | null> {
  try {
    const { buffer, contentType } = await fetchBuffer(remoteUrl, { timeoutMs: 15000 })
    if (buffer.byteLength === 0) return null
    const saved = saveGameAssetBuffer(buffer, contentType, remoteUrl, kind)
    return saved.assetUrl
  } catch {
    return null
  }
}

export async function applyGameMetadata(input: ApplyMetadataInput): Promise<GameRecord> {
  const db = getDb()
  const existing = db.select().from(games).where(eq(games.id, input.gameId)).get()
  if (!existing) throw new Error('未找到对应的游戏记录')

  let coverPath: string | undefined
  let bgPath: string | undefined

  if (input.coverRemoteUrl) {
    const cached = await downloadAndCacheImage(input.coverRemoteUrl, 'covers')
    if (cached) coverPath = cached
  }
  if (input.bgRemoteUrl) {
    const cached = await downloadAndCacheImage(input.bgRemoteUrl, 'backgrounds')
    if (cached) bgPath = cached
  }

  const updateValues: Partial<typeof games.$inferInsert> = {
    updatedAt: Date.now()
  }

  if (input.title !== undefined && input.title.trim()) updateValues.title = input.title.trim()
  if (input.originalTitle !== undefined) updateValues.originalTitle = input.originalTitle
  if (input.aliases !== undefined) updateValues.aliasesJson = JSON.stringify(input.aliases)
  if (input.developer !== undefined) updateValues.developer = input.developer
  if (input.releaseDate !== undefined) updateValues.releaseDate = input.releaseDate
  if (input.description !== undefined) updateValues.description = input.description
  if (input.tags !== undefined) updateValues.tagsJson = JSON.stringify(input.tags)
  if (input.isNsfw !== undefined) updateValues.isNsfw = input.isNsfw ? 1 : 0
  if (input.bangumiId !== undefined) updateValues.bangumiId = input.bangumiId
  if (input.vndbId !== undefined) updateValues.vndbId = input.vndbId
  if (input.ymgalId !== undefined) updateValues.ymgalId = input.ymgalId
  if (coverPath !== undefined) updateValues.coverPath = coverPath
  if (bgPath !== undefined) updateValues.bgPath = bgPath

  db.update(games).set(updateValues).where(eq(games.id, input.gameId)).run()

  const updated = getGameById(input.gameId)
  if (!updated) throw new Error('应用元数据失败')
  return updated
}

// ---------- 分组管理 ----------

export function listGroups(): GameGroup[] {
  const db = getDb()
  const groups = db.select().from(gameGroups).orderBy(gameGroups.sortOrder).all()
  const items = db.select().from(gameGroupItems).all()

  const countMap = new Map<string, number>()
  for (const item of items) {
    countMap.set(item.groupId, (countMap.get(item.groupId) ?? 0) + 1)
  }

  return groups.map((g) => ({
    id: g.id,
    name: g.name,
    sortOrder: g.sortOrder,
    gameCount: countMap.get(g.id) ?? 0
  }))
}

export function createGroup(name: string): GameGroup {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('分组名称不能为空')

  const db = getDb()
  const existing = db.select().from(gameGroups).all()
  const nextOrder =
    existing.reduce((max, g) => Math.max(max, g.sortOrder), -1) + 1

  const id = randomUUID()
  db.insert(gameGroups)
    .values({ id, name: trimmed, sortOrder: nextOrder })
    .run()

  return { id, name: trimmed, sortOrder: nextOrder, gameCount: 0 }
}

export function renameGroup(groupId: string, name: string): GameGroup {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('分组名称不能为空')

  const db = getDb()
  const existing = db.select().from(gameGroups).where(eq(gameGroups.id, groupId)).get()
  if (!existing) throw new Error('分组不存在')

  db.update(gameGroups).set({ name: trimmed }).where(eq(gameGroups.id, groupId)).run()

  const count = db
    .select()
    .from(gameGroupItems)
    .where(eq(gameGroupItems.groupId, groupId))
    .all().length

  return {
    id: existing.id,
    name: trimmed,
    sortOrder: existing.sortOrder,
    gameCount: count
  }
}

export function deleteGroup(groupId: string): void {
  const db = getDb()
  db.delete(gameGroups).where(eq(gameGroups.id, groupId)).run()
}

export function setGameGroups(gameId: string, groupIds: string[]): GameRecord {
  const db = getDb()
  const uniqueIds = Array.from(new Set(groupIds))

  db.delete(gameGroupItems).where(eq(gameGroupItems.gameId, gameId)).run()

  if (uniqueIds.length > 0) {
    const validGroups = db
      .select({ id: gameGroups.id })
      .from(gameGroups)
      .where(inArray(gameGroups.id, uniqueIds))
      .all()

    for (let i = 0; i < validGroups.length; i++) {
      db.insert(gameGroupItems)
        .values({
          groupId: validGroups[i].id,
          gameId,
          sortOrder: i
        })
        .run()
    }
  }

  const updated = getGameById(gameId)
  if (!updated) throw new Error('未找到对应的游戏记录')
  return updated
}
