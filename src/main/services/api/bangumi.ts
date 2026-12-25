import type {
  BgmAnimeSubject,
  BgmCollectionItem,
  BgmCollectionType,
  BgmEpisode,
  BgmSubjectDetail,
  BgmUserProfile,
  MetadataCandidate
} from '@shared/types'
import { deleteSecret, getSecretPlaintext, getSettingsBundle } from '@main/services/settings'
import { buildKohakuUserAgent, fetchJson, fetchNoContent } from './http'

interface BgmInfoboxItem {
  key?: string
  value?: string | Array<{ v?: string; k?: string }>
}

interface BgmTag {
  name: string
  count?: number
}

interface BgmSubjectItem {
  id: number
  name: string
  name_cn?: string
  summary?: string
  short_summary?: string
  date?: string
  eps?: number
  total_episodes?: number
  nsfw?: boolean
  image?: string
  images?: {
    large?: string
    common?: string
    medium?: string
  }
  rating?: {
    score?: number
  }
  score?: number
  tags?: BgmTag[]
  infobox?: BgmInfoboxItem[]
}

interface BgmSearchResponse {
  data?: BgmSubjectItem[]
}

interface BgmMeResponse {
  id: number
  username: string
  nickname?: string
  sign?: string
  avatar?: {
    large?: string
    medium?: string
    small?: string
  }
}

interface BgmCollectionRawItem {
  subject_id: number
  type: BgmCollectionType
  ep_status?: number
  rate?: number
  updated_at?: string
  subject?: BgmSubjectItem
}

interface BgmCollectionsResponse {
  data?: BgmCollectionRawItem[]
  total?: number
}

interface BgmEpisodeRaw {
  id: number
  subject_id?: number
  sort: number
  ep?: number | null
  name?: string
  name_cn?: string
  airdate?: string
  duration?: string
  type?: number
}

interface BgmEpisodesResponse {
  data?: BgmEpisodeRaw[]
  total?: number
}

export interface BangumiSubjectSummaryMeta {
  title: string | null
  coverUrl: string | null
  isNsfw: boolean
}

let cachedMeUsername: string | null = null
const subjectMetaCache = new Map<number, BangumiSubjectSummaryMeta>()

export function clearBangumiMeCache(): void {
  cachedMeUsername = null
}

function cacheSubjectMeta(
  subjectId: number,
  meta: {
    title?: string | null
    coverUrl?: string | null
    isNsfw?: boolean
  }
): void {
  if (subjectId <= 0) return
  const prev = subjectMetaCache.get(subjectId)
  const title = meta.title?.trim() || prev?.title || null
  const coverUrl = meta.coverUrl?.trim() || prev?.coverUrl || null
  const isNsfw = typeof meta.isNsfw === 'boolean' ? meta.isNsfw : (prev?.isNsfw ?? false)
  if (title || coverUrl) {
    subjectMetaCache.set(subjectId, { title, coverUrl, isNsfw })
  }
}

export async function resolveBangumiSubjectMeta(
  subjectId: number
): Promise<BangumiSubjectSummaryMeta | null> {
  if (!Number.isFinite(subjectId) || subjectId <= 0) return null
  const cached = subjectMetaCache.get(subjectId)
  if (cached && cached.title && cached.coverUrl) return cached

  try {
    const item = await fetchJson<BgmSubjectItem>(`https://api.bgm.tv/v0/subjects/${subjectId}`, {
      method: 'GET',
      headers: buildBgmHeaders(false),
      timeoutMs: 5000
    })
    const title = item.name_cn?.trim() || item.name?.trim() || cached?.title || null
    const coverUrl =
      item.images?.large ||
      item.images?.common ||
      item.images?.medium ||
      item.image ||
      cached?.coverUrl ||
      null
    const isNsfw = Boolean(item.nsfw)
    const meta: BangumiSubjectSummaryMeta = { title, coverUrl, isNsfw }
    if (title || coverUrl) {
      subjectMetaCache.set(subjectId, meta)
    }
    return meta
  } catch {
    return cached ?? null
  }
}

export async function resolveBangumiSubjectTitle(subjectId: number): Promise<string | null> {
  const meta = await resolveBangumiSubjectMeta(subjectId)
  return meta?.title ?? null
}

export async function fetchBangumiMe(tokenOverride?: string): Promise<BgmUserProfile | null> {
  const token = (tokenOverride ?? getSecretPlaintext('bangumi_token') ?? '').trim()
  if (!token) return null

  const { general } = getSettingsBundle()
  const me = await fetchJson<BgmMeResponse>('https://api.bgm.tv/v0/me', {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'User-Agent': buildKohakuUserAgent(general.bangumiUsername),
      Authorization: `Bearer ${token}`
    },
    timeoutMs: 10000
  })

  if (!me || typeof me.id !== 'number' || !me.username) {
    return null
  }

  if (!tokenOverride) {
    cachedMeUsername = me.username
  }

  return {
    id: me.id,
    username: me.username,
    nickname: me.nickname?.trim() || me.username,
    avatarUrl: me.avatar?.large || me.avatar?.medium || me.avatar?.small || null,
    sign: me.sign?.trim() || ''
  }
}

export function logoutBangumi(): void {
  deleteSecret('bangumi_token')
  cachedMeUsername = null
}

function buildBgmHeaders(requireAuth = false): Record<string, string> {
  const { general } = getSettingsBundle()
  const token = getSecretPlaintext('bangumi_token')
  if (requireAuth && !token) {
    throw new Error('请先在「设置 -> 账号与同步」中登录 Bangumi 账号')
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'User-Agent': buildKohakuUserAgent(general.bangumiUsername)
  }

  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }
  return headers
}

async function resolveBangumiUsername(): Promise<string> {
  const { general } = getSettingsBundle()
  const configured = general.bangumiUsername.trim()
  if (configured) return configured
  if (cachedMeUsername) return cachedMeUsername

  const token = getSecretPlaintext('bangumi_token')
  if (!token) {
    throw new Error('请先在「设置 -> 账号与同步」中登录 Bangumi 账号')
  }

  const me = await fetchJson<BgmMeResponse>('https://api.bgm.tv/v0/me', {
    method: 'GET',
    headers: buildBgmHeaders(true),
    timeoutMs: 10000
  })

  if (!me.username) {
    throw new Error('未能获取到 Bangumi 用户名，请重新登录或在设置中手动填写')
  }
  cachedMeUsername = me.username
  return me.username
}

function mapAnimeSubject(item: BgmSubjectItem): BgmAnimeSubject {
  const coverUrl =
    item.images?.large || item.images?.common || item.images?.medium || item.image || null
  const score =
    typeof item.rating?.score === 'number'
      ? item.rating.score
      : typeof item.score === 'number'
        ? item.score
        : null

  return {
    id: item.id,
    name: item.name || '',
    nameCn: item.name_cn?.trim() || item.name || '',
    summary: (item.summary || item.short_summary || '').trim(),
    date: item.date || null,
    eps: item.eps ?? item.total_episodes ?? 0,
    totalEpisodes: item.total_episodes ?? item.eps ?? 0,
    score,
    coverUrl,
    tags: (item.tags ?? [])
      .slice(0, 12)
      .map((t) => t.name)
      .filter(Boolean),
    isNsfw: Boolean(item.nsfw)
  }
}

function extractInfoboxValues(infobox: BgmInfoboxItem[] | undefined, keys: string[]): string[] {
  if (!infobox) return []
  const result: string[] = []
  for (const item of infobox) {
    if (!item.key || !keys.includes(item.key)) continue
    if (typeof item.value === 'string') {
      result.push(item.value.trim())
    } else if (Array.isArray(item.value)) {
      for (const entry of item.value) {
        if (entry?.v) result.push(entry.v.trim())
      }
    }
  }
  return result.filter(Boolean)
}

export async function searchBangumiGames(
  keyword: string,
  limit = 8
): Promise<MetadataCandidate[]> {
  const trimmed = keyword.trim()
  if (!trimmed) return []

  const data = await fetchJson<BgmSearchResponse>(
    `https://api.bgm.tv/v0/search/subjects?limit=${limit}&offset=0`,
    {
      method: 'POST',
      timeoutMs: 10000,
      headers: buildBgmHeaders(false),
      body: JSON.stringify({
        keyword: trimmed,
        sort: 'match',
        filter: {
          type: [4] // 4 = Game
        }
      })
    }
  )

  const items = Array.isArray(data.data) ? data.data : []

  return items.map((item) => {
    const title = item.name_cn?.trim() || item.name
    const originalTitle = item.name && item.name !== title ? item.name : null
    const aliases = extractInfoboxValues(item.infobox, ['别名'])
    const developers = extractInfoboxValues(item.infobox, ['开发', '制作', '游戏开发商', '发行'])
    const coverUrl = item.images?.large || item.images?.common || item.image || null
    const tags = (item.tags ?? [])
      .slice(0, 12)
      .map((t) => t.name)
      .filter(Boolean)

    return {
      source: 'bangumi',
      sourceId: String(item.id),
      title,
      originalTitle,
      aliases: Array.from(new Set(aliases)).slice(0, 8),
      developer: developers.length > 0 ? developers.slice(0, 2).join(' / ') : null,
      releaseDate: item.date || null,
      description: item.summary?.trim() || null,
      tags,
      coverUrl,
      bgUrl: null,
      isNsfw: Boolean(item.nsfw),
      score: typeof item.rating?.score === 'number' ? item.rating.score : null,
      sourceUrl: `https://bgm.tv/subject/${item.id}`
    }
  })
}

export async function searchBangumiAnime(
  keyword: string,
  limit = 16
): Promise<BgmAnimeSubject[]> {
  const trimmed = keyword.trim()
  if (!trimmed) return []

  const data = await fetchJson<BgmSearchResponse>(
    `https://api.bgm.tv/v0/search/subjects?limit=${limit}&offset=0`,
    {
      method: 'POST',
      timeoutMs: 10000,
      headers: buildBgmHeaders(false),
      body: JSON.stringify({
        keyword: trimmed,
        sort: 'match',
        filter: {
          type: [2] // 2 = Anime
        }
      })
    }
  )

  return (data.data ?? []).map((item) => {
    const mapped = mapAnimeSubject(item)
    cacheSubjectMeta(mapped.id, {
      title: mapped.nameCn || mapped.name,
      coverUrl: mapped.coverUrl,
      isNsfw: mapped.isNsfw
    })
    return mapped
  })
}

export async function getBangumiAnimeCollections(
  type: BgmCollectionType = 3
): Promise<BgmCollectionItem[]> {
  const username = await resolveBangumiUsername()
  const encodedUser = encodeURIComponent(username)
  const url = `https://api.bgm.tv/v0/users/${encodedUser}/collections?subject_type=2&type=${type}&limit=50&offset=0`

  const res = await fetchJson<BgmCollectionsResponse>(url, {
    method: 'GET',
    headers: buildBgmHeaders(false),
    timeoutMs: 12000
  })

  return (res.data ?? [])
    .filter((item): item is BgmCollectionRawItem & { subject: BgmSubjectItem } => Boolean(item.subject))
    .map((item) => {
      const mapped = mapAnimeSubject(item.subject)
      cacheSubjectMeta(item.subject_id, {
        title: mapped.nameCn || mapped.name,
        coverUrl: mapped.coverUrl,
        isNsfw: mapped.isNsfw
      })
      return {
        subjectId: item.subject_id,
        type: item.type,
        epStatus: item.ep_status ?? 0,
        rate: item.rate ?? 0,
        updatedAt: item.updated_at ?? '',
        subject: mapped
      }
    })
}

export async function getBangumiSubjectDetail(subjectId: number): Promise<BgmSubjectDetail> {
  const headers = buildBgmHeaders(false)
  const hasToken = Boolean(getSecretPlaintext('bangumi_token'))

  const [subjectRaw, episodesRes] = await Promise.all([
    fetchJson<BgmSubjectItem>(`https://api.bgm.tv/v0/subjects/${subjectId}`, {
      method: 'GET',
      headers,
      timeoutMs: 10000
    }),
    fetchJson<BgmEpisodesResponse>(
      `https://api.bgm.tv/v0/episodes?subject_id=${subjectId}&limit=100&offset=0`,
      {
        method: 'GET',
        headers,
        timeoutMs: 10000
      }
    )
  ])

  let collectionType: BgmCollectionType | null = null

  if (hasToken) {
    try {
      const username = await resolveBangumiUsername()
      const col = await fetchJson<{ type?: BgmCollectionType }>(
        `https://api.bgm.tv/v0/users/${encodeURIComponent(username)}/collections/${subjectId}`,
        {
          method: 'GET',
          headers: buildBgmHeaders(true),
          timeoutMs: 8000
        }
      )
      if (col.type) collectionType = col.type
    } catch {
      // 未收藏时返回 404
    }
  }

  const episodes: BgmEpisode[] = (episodesRes.data ?? [])
    .map((ep) => ({
      id: ep.id,
      subjectId,
      sort: ep.sort,
      ep: ep.ep ?? null,
      name: ep.name ?? '',
      nameCn: ep.name_cn?.trim() || ep.name || `第 ${ep.sort} 话`,
      airdate: ep.airdate ?? '',
      duration: ep.duration ?? '',
      type: ep.type ?? 0
    }))
    .sort((a, b) => a.type - b.type || a.sort - b.sort)

  const mappedSubject = mapAnimeSubject(subjectRaw)
  cacheSubjectMeta(subjectId, {
    title: mappedSubject.nameCn || mappedSubject.name,
    coverUrl: mappedSubject.coverUrl,
    isNsfw: mappedSubject.isNsfw
  })

  return {
    subject: mappedSubject,
    episodes,
    collectionType
  }
}

export async function updateBangumiCollectionType(
  subjectId: number,
  type: BgmCollectionType
): Promise<void> {
  await fetchNoContent(`https://api.bgm.tv/v0/users/-/collections/${subjectId}`, {
    method: 'POST',
    headers: buildBgmHeaders(true),
    body: JSON.stringify({ type }),
    timeoutMs: 10000
  })
}
