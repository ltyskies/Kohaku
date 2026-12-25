import { randomUUID } from 'crypto'
import { eq } from 'drizzle-orm'
import { readFileSync } from 'fs'
import { dirname, normalize } from 'path'
import { getDb, getSqlite } from '@main/db/client'
import { games, gameSessions } from '@main/db/schema'
import type {
  GamePlayStatus,
  MigrationFormat,
  MigrationGameCandidate,
  MigrationImportInput,
  MigrationImportResult,
  MigrationPreviewResult
} from '@shared/types'

type JsonRecord = Record<string, unknown>

function asString(v: unknown): string {
  if (typeof v === 'string') return v.trim()
  if (typeof v === 'number' && Number.isFinite(v)) return String(v)
  return ''
}

function asNumber(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string' && v.trim()) {
    const n = Number(v.trim())
    if (Number.isFinite(n)) return n
  }
  return null
}

function parseTimestamp(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
    // 10 位秒级时间戳转毫秒
    return v < 1e12 ? Math.round(v * 1000) : Math.round(v)
  }
  if (typeof v === 'string' && v.trim()) {
    const parsed = Date.parse(v.trim())
    if (!Number.isNaN(parsed) && parsed > 0) return parsed
  }
  return null
}

function parseTags(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  const result: string[] = []
  for (const item of v) {
    if (typeof item === 'string' && item.trim()) {
      result.push(item.trim())
    } else if (item && typeof item === 'object' && 'Name' in item) {
      const name = asString((item as JsonRecord)['Name'])
      if (name) result.push(name)
    } else if (item && typeof item === 'object' && 'name' in item) {
      const name = asString((item as JsonRecord)['name'])
      if (name) result.push(name)
    }
  }
  return Array.from(new Set(result))
}

function normalizeStatus(raw: unknown, playtimeSec: number): GamePlayStatus {
  const s = asString(raw).toLowerCase()
  if (['playing', '在玩', '游玩中', 'in progress', 'in_progress'].includes(s)) {
    return 'playing'
  }
  if (['completed', 'finished', 'beaten', '通关', '已完成', '已通关'].includes(s)) {
    return 'finished'
  }
  if (['shelved', 'on_hold', 'onhold', 'dropped', 'abandoned', '搁置', '暂停', '抛弃', '弃坑'].includes(s)) {
    return 'shelved'
  }
  if (['unplayed', 'not played', '未玩', '未开始'].includes(s)) {
    return 'unplayed'
  }
  return playtimeSec > 0 ? 'playing' : 'unplayed'
}

function extractPlayniteExePath(rec: JsonRecord): string {
  const installDir = asString(rec['InstallDirectory'])
  const actions = rec['GameActions']
  if (Array.isArray(actions)) {
    for (const act of actions) {
      if (act && typeof act === 'object') {
        const p = asString((act as JsonRecord)['Path'])
        if (p) {
          if (p.includes('{InstallDir}') && installDir) {
            return p.replace(/\{InstallDir\}/gi, installDir)
          }
          return p
        }
      }
    }
  }
  return installDir
}

function extractDeveloper(rec: JsonRecord): string | null {
  const direct = asString(rec['developer'] ?? rec['Developer'] ?? rec['company'] ?? rec['brand'])
  if (direct) return direct
  const devs = rec['Developers'] ?? rec['developers']
  if (Array.isArray(devs) && devs.length > 0) {
    const first = devs[0]
    if (typeof first === 'string' && first.trim()) return first.trim()
    if (first && typeof first === 'object') {
      const n = asString((first as JsonRecord)['Name'] ?? (first as JsonRecord)['name'])
      if (n) return n
    }
  }
  return null
}

function extractRawArray(parsed: unknown): {
  items: JsonRecord[]
  detected: Exclude<MigrationFormat, 'auto'>
} {
  let rawList: unknown[] = []
  let detected: Exclude<MigrationFormat, 'auto'> = 'generic'

  if (Array.isArray(parsed)) {
    rawList = parsed
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as JsonRecord
    if (Array.isArray(obj['Games'])) {
      rawList = obj['Games']
      detected = 'playnite'
    } else if (Array.isArray(obj['games'])) {
      rawList = obj['games']
      detected = 'whitecloud'
    } else if (Array.isArray(obj['data'])) {
      rawList = obj['data']
      detected = 'whitecloud'
    } else if (Array.isArray(obj['items'])) {
      rawList = obj['items']
      detected = 'generic'
    }
  }

  const items = rawList.filter(
    (x): x is JsonRecord => Boolean(x) && typeof x === 'object' && !Array.isArray(x)
  )

  if (detected === 'generic' && items.length > 0) {
    const sample = items[0]
    if ('InstallDirectory' in sample || 'Playtime' in sample || 'GameActions' in sample) {
      detected = 'playnite'
    } else if ('exePath' in sample || 'gamePath' in sample || 'savePath' in sample) {
      detected = 'whitecloud'
    }
  }

  return { items, detected }
}

type GameIdentity = Pick<MigrationGameCandidate, 'title' | 'exePath'>

function createGameIndex() {
  // null 表示预览中尚未入库的新游戏，undefined 表示没有匹配项。
  const byPath = new Map<string, string | null>()
  const byTitle = new Map<string, string | null>()
  const pathKey = (item: GameIdentity) =>
    item.exePath && !item.exePath.startsWith('migrated://')
      ? normalize(item.exePath).toLowerCase()
      : ''
  function add(item: GameIdentity, id: string | null) {
    const path = pathKey(item)
    if (path) byPath.set(path, id)
    byTitle.set(item.title.trim().toLowerCase(), id)
  }
  const rows = getDb()
    .select({ id: games.id, title: games.title, exePath: games.exePath })
    .from(games)
    .all()
  for (const row of rows) add(row, row.id)

  return {
    add,
    find(item: GameIdentity) {
      const path = pathKey(item)
      return byPath.has(path) ? byPath.get(path) : byTitle.get(item.title.trim().toLowerCase())
    }
  }
}

export function previewMigrationFile(
  filePath: string,
  formatHint: MigrationFormat = 'auto'
): MigrationPreviewResult {
  const rawText = readFileSync(filePath, 'utf8')
  let parsed: unknown
  try {
    parsed = JSON.parse(rawText)
  } catch {
    throw new Error('所选导入文件格式有误，无法读取')
  }

  const { items, detected } = extractRawArray(parsed)
  const effectiveFormat: Exclude<MigrationFormat, 'auto'> =
    formatHint === 'auto' ? detected : formatHint

  if (items.length === 0) {
    throw new Error('所选文件中没有找到可导入的游戏记录')
  }

  const index = createGameIndex()
  const candidates: MigrationGameCandidate[] = []
  const warnings: string[] = []

  for (let i = 0; i < items.length; i++) {
    const rec = items[i]
    const title = asString(
      rec['title'] ?? rec['Title'] ?? rec['Name'] ?? rec['name'] ?? rec['gameName']
    )
    if (!title) {
      warnings.push(`第 ${i + 1} 条记录缺少游戏标题，已忽略`)
      continue
    }

    const originalTitle =
      asString(rec['originalTitle'] ?? rec['original_title'] ?? rec['OriginalName']) || null

    let exePath = ''
    if (effectiveFormat === 'playnite') {
      exePath = extractPlayniteExePath(rec)
    }
    if (!exePath) {
      exePath = asString(
        rec['exePath'] ??
          rec['exe_path'] ??
          rec['gamePath'] ??
          rec['path'] ??
          rec['InstallDirectory']
      )
    }
    if (!exePath) {
      // 允许无 exePath 的历史记录以占位路径导入，后续用户可在详情中重新指定
      exePath = `migrated://${title}`
      warnings.push(`「${title}」缺少可执行文件路径，导入后请在游戏详情中补充 .exe 路径`)
    }

    const workDir =
      asString(rec['workDir'] ?? rec['work_dir'] ?? rec['InstallDirectory']) ||
      (!exePath.startsWith('migrated://') ? dirname(exePath) : null)

    const saveDir =
      asString(rec['saveDir'] ?? rec['save_dir'] ?? rec['savePath'] ?? rec['SavePath']) || null

    // 时长字段统一归一化为秒
    let totalPlaytimeSec = 0
    const secVal = asNumber(
      rec['totalPlaytimeSec'] ?? rec['total_playtime_sec'] ?? rec['playtimeSec'] ?? rec['Playtime']
    )
    const minVal = asNumber(rec['playtimeMinutes'] ?? rec['playTimeMin'])
    const rawTime = asNumber(rec['playTime'] ?? rec['totalPlaytime'] ?? rec['playtime'])

    if (secVal !== null) {
      totalPlaytimeSec = Math.max(0, Math.round(secVal))
    } else if (minVal !== null) {
      totalPlaytimeSec = Math.max(0, Math.round(minVal * 60))
    } else if (rawTime !== null) {
      totalPlaytimeSec = Math.max(0, Math.round(rawTime))
    }

    const lastPlayedAt = parseTimestamp(
      rec['lastPlayedAt'] ??
        rec['last_played_at'] ??
        rec['lastPlayed'] ??
        rec['LastActivity']
    )

    const playStatus = normalizeStatus(
      rec['playStatus'] ?? rec['play_status'] ?? rec['status'] ?? rec['CompletionStatus'],
      totalPlaytimeSec
    )

    const developer = extractDeveloper(rec)
    const releaseDate =
      asString(rec['releaseDate'] ?? rec['release_date'] ?? rec['ReleaseDate']) || null
    const description =
      asString(rec['description'] ?? rec['Description'] ?? rec['summary']) || null
    const tags = parseTags(rec['tags'] ?? rec['Tags'])

    const bangumiId = asNumber(rec['bangumiId'] ?? rec['bangumi_id'] ?? rec['bgmId'])
    const vndbId = asString(rec['vndbId'] ?? rec['vndb_id']) || null

    const matchedGameId = index.find({ title, exePath })
    if (matchedGameId === undefined) index.add({ title, exePath }, null)

    candidates.push({
      title,
      originalTitle,
      exePath,
      workDir,
      saveDir,
      developer,
      releaseDate,
      description,
      tags,
      playStatus,
      totalPlaytimeSec,
      lastPlayedAt,
      bangumiId: bangumiId ? Math.round(bangumiId) : null,
      vndbId,
      alreadyExists: matchedGameId !== undefined,
      matchedGameId: matchedGameId ?? undefined
    })
  }

  const duplicateCount = candidates.filter((c) => c.alreadyExists).length
  return {
    canceled: false,
    filePath,
    detectedFormat: effectiveFormat,
    totalCount: candidates.length,
    newCount: candidates.length - duplicateCount,
    duplicateCount,
    candidates,
    warnings: warnings.slice(0, 20)
  }
}

export function commitMigrationImport(
  input: MigrationImportInput
): MigrationImportResult {
  const db = getDb()
  const sqlite = getSqlite()

  let importedCount = 0
  let mergedCount = 0
  let skippedCount = 0
  const now = Date.now()

  const runTx = sqlite.transaction(() => {
    // 预览之后游戏库可能发生变化，按事务内的最新记录重新匹配。
    const index = createGameIndex()
    for (const item of input.candidates) {
      const matchedGameId = index.find(item)
      if (matchedGameId) {
        if (input.duplicateStrategy === 'skip') {
          skippedCount += 1
          continue
        }

        const existing = db
          .select()
          .from(games)
          .where(eq(games.id, matchedGameId))
          .get()
        if (!existing) {
          skippedCount += 1
          continue
        }

        const diffSec = Math.max(0, item.totalPlaytimeSec - (existing.totalPlaytimeSec || 0))
        const lastPlayedAt = Math.max(existing.lastPlayedAt ?? 0, item.lastPlayedAt ?? 0) || null
        if (diffSec > 0 || lastPlayedAt !== existing.lastPlayedAt) {
          db.update(games)
            .set({
              totalPlaytimeSec: (existing.totalPlaytimeSec || 0) + diffSec,
              lastPlayedAt,
              updatedAt: now
            })
            .where(eq(games.id, existing.id))
            .run()

          if (diffSec > 0) {
            const endedAt = item.lastPlayedAt ?? now
            db.insert(gameSessions)
              .values({
                id: randomUUID(),
                gameId: existing.id,
                startedAt: Math.max(0, endedAt - diffSec * 1000),
                endedAt,
                durationSec: diffSec
              })
              .run()
          }
          mergedCount += 1
        } else {
          skippedCount += 1
        }
        continue
      }

      const gameId = randomUUID()
      db.insert(games)
        .values({
          id: gameId,
          title: item.title,
          originalTitle: item.originalTitle ?? null,
          customName: null,
          aliasesJson: '[]',
          exePath: item.exePath,
          workDir: item.workDir ?? null,
          monitorProcName: null,
          saveDir: item.saveDir ?? null,
          coverPath: null,
          bgPath: null,
          description: item.description ?? null,
          developer: item.developer ?? null,
          releaseDate: item.releaseDate ?? null,
          tagsJson: JSON.stringify(item.tags ?? []),
          playStatus: item.playStatus,
          isNsfw: 0,
          totalPlaytimeSec: item.totalPlaytimeSec,
          lastPlayedAt: item.lastPlayedAt ?? null,
          launchConfigJson: '{}',
          bangumiId: item.bangumiId ?? null,
          vndbId: item.vndbId ?? null,
          ymgalId: null,
          createdAt: now,
          updatedAt: now
        })
        .run()

      if (item.totalPlaytimeSec > 0) {
        const endedAt = item.lastPlayedAt ?? now
        db.insert(gameSessions)
          .values({
            id: randomUUID(),
            gameId,
            startedAt: Math.max(0, endedAt - item.totalPlaytimeSec * 1000),
            endedAt,
            durationSec: item.totalPlaytimeSec
          })
          .run()
      }

      index.add(item, gameId)
      importedCount += 1
    }
  })

  runTx()

  return {
    importedCount,
    mergedCount,
    skippedCount
  }
}
