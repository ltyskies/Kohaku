import { createHash } from 'crypto'
import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'fs'
import { join } from 'path'
import type {
  DanmakuFetchResult,
  DanmakuItem,
  DanmakuMode,
  DandanEpisodeMatch
} from '@shared/types'
import { getSecretPlaintext, getSettingsBundle } from '@main/services/settings'
import { buildKohakuUserAgent, fetchJson } from './http'

const DANDAN_BASE = 'https://api.dandanplay.net'
const CACHE_TTL_MS = 24 * 60 * 60 * 1000

interface DandanSearchEpisodesResponse {
  hasMore?: boolean
  animes?: Array<{
    animeId: number
    animeTitle: string
    typeDescription?: string
    episodes?: Array<{
      episodeId: number
      episodeTitle: string
    }>
  }>
}

interface DandanCommentsResponse {
  count?: number
  comments?: Array<{
    cid?: number
    p?: string
    m?: string
  }>
}

function getCacheDir(): string {
  const dir = join(app.getPath('userData'), 'cache', 'danmaku')
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true })
  }
  return dir
}

function buildDandanHeaders(apiPath: string): Record<string, string> {
  const { general } = getSettingsBundle()
  const appId = general.dandanplayAppId.trim()
  const appSecret = getSecretPlaintext('dandanplay_secret')

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': buildKohakuUserAgent(general.bangumiUsername)
  }

  if (appId && appSecret) {
    const timestamp = Math.floor(Date.now() / 1000).toString()
    const raw = `${appId}${timestamp}${apiPath}${appSecret}`
    const signature = createHash('sha256').update(raw, 'utf8').digest('base64')
    headers['X-AppId'] = appId
    headers['X-Timestamp'] = timestamp
    headers['X-Signature'] = signature
  }

  return headers
}

function decimalColorToHex(dec: number): string {
  if (!Number.isFinite(dec) || dec < 0) return '#ffffff'
  return `#${(dec & 0xffffff).toString(16).padStart(6, '0')}`
}

function mapDandanMode(modeNum: number): DanmakuMode {
  if (modeNum === 4) return 'bottom'
  if (modeNum === 5) return 'top'
  return 'scroll'
}

export async function searchDandanplayEpisodes(
  animeName: string,
  episodeName?: string
): Promise<DandanEpisodeMatch[]> {
  const anime = animeName.trim()
  if (!anime) return []

  const apiPath = '/api/v2/search/episodes'
  const params = new URLSearchParams({ anime })
  if (episodeName?.trim()) {
    params.set('episode', episodeName.trim())
  }

  const res = await fetchJson<DandanSearchEpisodesResponse>(
    `${DANDAN_BASE}${apiPath}?${params.toString()}`,
    {
      method: 'GET',
      headers: buildDandanHeaders(apiPath),
      timeoutMs: 10000
    }
  )

  const matches: DandanEpisodeMatch[] = []
  for (const item of res.animes ?? []) {
    for (const ep of item.episodes ?? []) {
      matches.push({
        animeId: item.animeId,
        animeTitle: item.animeTitle,
        episodeId: ep.episodeId,
        episodeTitle: ep.episodeTitle,
        typeDescription: item.typeDescription
      })
    }
  }
  return matches.slice(0, 60)
}

export async function getDandanplayComments(
  episodeId: number,
  forceRefresh = false
): Promise<DanmakuFetchResult> {
  const cacheFile = join(getCacheDir(), `${episodeId}.json`)

  if (!forceRefresh && existsSync(cacheFile)) {
    try {
      const stat = statSync(cacheFile)
      if (Date.now() - stat.mtimeMs < CACHE_TTL_MS) {
        const cached = JSON.parse(readFileSync(cacheFile, 'utf8')) as DanmakuItem[]
        if (Array.isArray(cached)) {
          return {
            episodeId,
            count: cached.length,
            items: cached,
            fromCache: true
          }
        }
      }
    } catch {
      // 忽略损坏的缓存文件，重新拉取
    }
  }

  const apiPath = `/api/v2/comment/${episodeId}`
  const res = await fetchJson<DandanCommentsResponse>(
    `${DANDAN_BASE}${apiPath}?withRelated=true&chConvert=1`,
    {
      method: 'GET',
      headers: buildDandanHeaders(apiPath),
      timeoutMs: 15000
    }
  )

  const items: DanmakuItem[] = []
  for (const raw of res.comments ?? []) {
    if (!raw.p || !raw.m) continue
    const parts = raw.p.split(',')
    const time = Number.parseFloat(parts[0] ?? '0')
    const modeNum = Number.parseInt(parts[1] ?? '1', 10)
    const colorNum = Number.parseInt(parts[2] ?? '16777215', 10)
    const text = raw.m.trim()
    if (!text || !Number.isFinite(time) || time < 0) continue

    items.push({
      time,
      mode: mapDandanMode(modeNum),
      color: decimalColorToHex(colorNum),
      text
    })
  }

  items.sort((a, b) => a.time - b.time)

  try {
    writeFileSync(cacheFile, JSON.stringify(items), 'utf8')
  } catch {
    // 缓存写入失败不影响返回
  }

  return {
    episodeId,
    count: items.length,
    items,
    fromCache: false
  }
}
