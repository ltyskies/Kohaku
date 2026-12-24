import * as cheerio from 'cheerio'
import { fetchText } from '@main/services/api/http'
import { formatUserError } from '@shared/utils/error-message'
import type {
  BtResourceItem,
  BtSearchInput,
  BtSearchResult,
  BtSourceError,
  BtSourceId
} from '@shared/types'

const SOURCE_TIMEOUT_MS = 9000

const DEFAULT_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8'
}

const DEFAULT_PUBLIC_TRACKERS = [
  'udp://tracker.opentrackr.org:1337/announce',
  'udp://open.stealth.si:80/announce',
  'udp://tracker.torrent.eu.org:451/announce',
  'udp://exodus.desync.com:6969/announce',
  'https://tracker.moeblog.cn:443/announce',
  'http://tr.bangumi.moe:6969/announce'
]

export const BT_SOURCE_META: Record<BtSourceId, { name: string }> = {
  mikan: { name: '蜜柑计划 (Mikan)' },
  dmhy: { name: '动漫花园 (DMHY)' },
  acgrip: { name: 'ACG.RIP' },
  nyaa: { name: 'Nyaa' }
}

const NON_SUBGROUP_TAGS = new Set([
  '1080p',
  '720p',
  '2160p',
  '4k',
  'mp4',
  'mkv',
  'hevc',
  'avc',
  'x264',
  'x265',
  '10bit',
  '8bit',
  'webrip',
  'bdrip',
  'chs',
  'cht',
  'gb',
  'big5',
  '简中',
  '繁中',
  '简日',
  '繁日',
  '简繁',
  '新番',
  '动画',
  'raw',
  '生肉',
  '招募',
  '合集'
])

function buildMagnetFromHash(infoHash: string, title?: string): string {
  const cleanHash = infoHash.trim().toLowerCase()
  const params = new URLSearchParams()
  if (title) params.set('dn', title)
  for (const tr of DEFAULT_PUBLIC_TRACKERS) {
    params.append('tr', tr)
  }
  return `magnet:?xt=urn:btih:${cleanHash}&${params.toString()}`
}

function extractHashFromText(text: string | null | undefined): string | null {
  if (!text) return null
  const btih = text.match(/xt=urn:btih:([a-fA-F0-9]{40}|[A-Z2-7]{32})/i)
  if (btih) return btih[1].toLowerCase()
  const hex40 = text.match(/\/([a-fA-F0-9]{40})(?:\.torrent)?(?:$|[?#])/i)
  if (hex40) return hex40[1].toLowerCase()
  return null
}

export function formatBytes(bytes: number | null | undefined): string | null {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return null
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let val = bytes
  let idx = 0
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024
    idx++
  }
  return `${val.toFixed(idx >= 2 ? 1 : 0)} ${units[idx]}`
}

function parseSizeTextToBytes(text: string | null | undefined): number | null {
  if (!text) return null
  const m = text.trim().match(/^(\d+(?:\.\d+)?)\s*(B|KiB|KB|MiB|MB|GiB|GB|TiB|TB)$/i)
  if (!m) return null
  const value = Number.parseFloat(m[1])
  const unit = m[2].toUpperCase()
  if (!Number.isFinite(value)) return null
  if (unit === 'B') return Math.round(value)
  if (unit === 'KB' || unit === 'KIB') return Math.round(value * 1024)
  if (unit === 'MB' || unit === 'MIB') return Math.round(value * 1024 * 1024)
  if (unit === 'GB' || unit === 'GIB') return Math.round(value * 1024 * 1024 * 1024)
  if (unit === 'TB' || unit === 'TIB') return Math.round(value * 1024 * 1024 * 1024 * 1024)
  return null
}

function isExcludedEpisodeNumber(num: number): boolean {
  if (!Number.isFinite(num) || num < 0 || num > 1999) return true
  if (num === 480 || num === 720 || num === 1080 || num === 2160 || num === 264 || num === 265) {
    return true
  }
  if (num >= 1980 && num <= 2035) return true
  return false
}

export function parseEpisodeGuess(title: string): {
  episodeSort: number | null
  isCollection: boolean
} {
  const cleaned = title.replace(/\s+/g, ' ').trim()

  // 判断是否为合集/全集
  const collectionPattern =
    /(?:0?\d{1,3}\s*[-~～]\s*0?\d{1,3}(?:\s*[话話集]|[\]】\s])|全\s*\d*\s*[话話集]|合集|\b(?:complete|batch)\b)/i
  if (collectionPattern.test(cleaned)) {
    return { episodeSort: null, isCollection: true }
  }

  // 1) 第XX话 / 第XX集
  const cnMatch = cleaned.match(/第\s*0*(\d+(?:\.\d+)?)\s*[话話集]/)
  if (cnMatch) {
    const n = Number.parseFloat(cnMatch[1])
    if (!isExcludedEpisodeNumber(n)) return { episodeSort: n, isCollection: false }
  }

  // 2) S01E05 / EP05 / E05
  const epMatch = cleaned.match(/(?:^|[\s\[【(\-_])(?:S\d{1,2}E|EP?)0*(\d+(?:\.\d+)?)(?:v\d)?(?=[\s\]】)\-_.]|$)/i)
  if (epMatch) {
    const n = Number.parseFloat(epMatch[1])
    if (!isExcludedEpisodeNumber(n)) return { episodeSort: n, isCollection: false }
  }

  // 3) " - 05 " 或 " - 05v2 "
  const dashMatch = cleaned.match(/\s[-–—]\s*0*(\d{1,3}(?:\.\d+)?)(?:v\d)?(?=\s|\[|【|\(|$)/)
  if (dashMatch) {
    const n = Number.parseFloat(dashMatch[1])
    if (!isExcludedEpisodeNumber(n)) return { episodeSort: n, isCollection: false }
  }

  // 4) [05] / 【05】 / [05v2]
  const bracketMatches = [...cleaned.matchAll(/[\[【]0*(\d{1,3}(?:\.\d+)?)(?:v\d)?[\]】]/g)]
  for (const m of bracketMatches) {
    const n = Number.parseFloat(m[1])
    if (!isExcludedEpisodeNumber(n)) return { episodeSort: n, isCollection: false }
  }

  return { episodeSort: null, isCollection: false }
}

export function parseReleaseMeta(title: string, authorHint?: string | null): {
  subgroup: string | null
  episodeSort: number | null
  isCollection: boolean
  resolution: string | null
  subtitleLang: string | null
  formatHint: 'mp4' | 'mkv' | 'unknown'
} {
  const trimmed = title.trim()

  // 字幕组
  let subgroup: string | null = null
  const leadingBrackets = trimmed.match(/^[\[【]([^\]】]{1,40})[\]】]/)
  if (leadingBrackets) {
    const candidate = leadingBrackets[1].trim()
    if (candidate && !NON_SUBGROUP_TAGS.has(candidate.toLowerCase())) {
      subgroup = candidate
    }
  }
  if (!subgroup && authorHint && authorHint.trim()) {
    subgroup = authorHint.trim()
  }

  // 集数
  const { episodeSort, isCollection } = parseEpisodeGuess(trimmed)

  // 分辨率
  let resolution: string | null = null
  if (/2160p|4k|3840\s*[x×]\s*2160/i.test(trimmed)) resolution = '2160p'
  else if (/1080p|1920\s*[x×]\s*1080/i.test(trimmed)) resolution = '1080p'
  else if (/720p|1280\s*[x×]\s*720/i.test(trimmed)) resolution = '720p'
  else if (/480p/i.test(trimmed)) resolution = '480p'

  // 字幕语言
  let subtitleLang: string | null = null
  if (/简繁日|繁简日|CHS.*CHT.*JP/i.test(trimmed)) subtitleLang = '简繁日'
  else if (/简日|CHS[_&+\s-]*JP|GB[_&+\s-]*JP|简体日/i.test(trimmed)) subtitleLang = '简日双语'
  else if (/繁日|CHT[_&+\s-]*JP|BIG5[_&+\s-]*JP|繁体日/i.test(trimmed)) subtitleLang = '繁日双语'
  else if (/简繁|繁简|CHS[_&+\s-]*CHT|GB[_&+\s-]*BIG5|Baha|CR/i.test(trimmed)) subtitleLang = '简繁'
  else if (/简中|简体|\bCHS\b|\bGB\b|简体内/i.test(trimmed)) subtitleLang = '简中'
  else if (/繁中|繁体|\bCHT\b|\bBIG5\b|繁体内/i.test(trimmed)) subtitleLang = '繁中'
  else if (/\bRAW\b|生肉|无字幕/i.test(trimmed)) subtitleLang = '生肉'

  // 容器格式提示
  let formatHint: 'mp4' | 'mkv' | 'unknown' = 'unknown'
  if (/\.mp4\b|[\[【\s_]mp4[\]】\s_]?/i.test(trimmed)) {
    formatHint = 'mp4'
  } else if (/\.mkv\b|[\[【\s_]mkv[\]】\s_]?|webrip|bdrip/i.test(trimmed)) {
    formatHint = 'mkv'
  }

  return {
    subgroup,
    episodeSort,
    isCollection,
    resolution,
    subtitleLang,
    formatHint
  }
}

async function fetchMikan(keyword: string): Promise<BtResourceItem[]> {
  const encoded = encodeURIComponent(keyword)
  const urls = [
    `https://mikanani.me/RSS/Search?searchstr=${encoded}`,
    `https://mikanime.tv/RSS/Search?searchstr=${encoded}`
  ]

  let xml = ''
  let lastErr: unknown = null
  for (const url of urls) {
    try {
      xml = await fetchText(url, { headers: DEFAULT_HEADERS, timeoutMs: SOURCE_TIMEOUT_MS })
      if (xml.includes('<item>')) break
    } catch (err) {
      lastErr = err
    }
  }
  if (!xml) {
    throw lastErr instanceof Error ? lastErr : new Error('蜜柑计划请求失败')
  }

  const $ = cheerio.load(xml, { xmlMode: true })
  const items: BtResourceItem[] = []

  $('item').each((idx, el) => {
    if (items.length >= 60) return
    const $el = $(el)
    const title = $el.find('title').first().text().trim()
    if (!title) return

    const pageUrl = $el.find('link').first().text().trim() || null
    const enclosure = $el.find('enclosure').first()
    const torrentUrl = enclosure.attr('url')?.trim() || null
    const rawLen =
      enclosure.attr('length') || $el.find('contentLength').first().text().trim()
    const sizeBytes = rawLen && /^\d+$/.test(rawLen) ? Number.parseInt(rawLen, 10) : null
    const pubDate =
      $el.find('pubDate').first().text().trim() ||
      $el.find('torrent > pubDate').first().text().trim() ||
      null

    const hash = extractHashFromText(torrentUrl) || extractHashFromText(pageUrl)
    const magnetUrl = hash ? buildMagnetFromHash(hash, title) : null
    if (!magnetUrl && !torrentUrl) return

    const meta = parseReleaseMeta(title)
    items.push({
      id: `mikan-${hash ?? idx}`,
      sourceId: 'mikan',
      sourceName: BT_SOURCE_META.mikan.name,
      title,
      magnetUrl,
      torrentUrl,
      pageUrl,
      pubDate,
      sizeBytes,
      sizeText: formatBytes(sizeBytes),
      seeders: null,
      leechers: null,
      ...meta
    })
  })

  return items
}

async function fetchDmhy(keyword: string): Promise<BtResourceItem[]> {
  const url = `https://share.dmhy.org/topics/rss/rss.xml?keyword=${encodeURIComponent(keyword)}`
  const xml = await fetchText(url, { headers: DEFAULT_HEADERS, timeoutMs: SOURCE_TIMEOUT_MS })
  const $ = cheerio.load(xml, { xmlMode: true })
  const items: BtResourceItem[] = []

  $('item').each((idx, el) => {
    if (items.length >= 60) return
    const $el = $(el)
    const title = $el.find('title').first().text().trim()
    if (!title) return

    const pageUrl = $el.find('link').first().text().trim() || null
    const pubDate = $el.find('pubDate').first().text().trim() || null
    const author = $el.find('author').first().text().trim() || null
    const encUrl = $el.find('enclosure').first().attr('url')?.trim() || null

    const magnetUrl = encUrl && encUrl.startsWith('magnet:') ? encUrl : null
    const torrentUrl = encUrl && !encUrl.startsWith('magnet:') ? encUrl : null
    if (!magnetUrl && !torrentUrl) return

    const hash = extractHashFromText(magnetUrl)
    const meta = parseReleaseMeta(title, author)
    items.push({
      id: `dmhy-${hash ?? idx}`,
      sourceId: 'dmhy',
      sourceName: BT_SOURCE_META.dmhy.name,
      title,
      magnetUrl,
      torrentUrl,
      pageUrl,
      pubDate,
      sizeBytes: null,
      sizeText: null,
      seeders: null,
      leechers: null,
      ...meta
    })
  })

  return items
}

async function fetchAcgRip(keyword: string): Promise<BtResourceItem[]> {
  const url = `https://acg.rip/.xml?term=${encodeURIComponent(keyword)}`
  const xml = await fetchText(url, { headers: DEFAULT_HEADERS, timeoutMs: SOURCE_TIMEOUT_MS })
  const $ = cheerio.load(xml, { xmlMode: true })
  const items: BtResourceItem[] = []

  $('item').each((idx, el) => {
    if (items.length >= 50) return
    const $el = $(el)
    const title = $el.find('title').first().text().trim()
    if (!title) return

    const pageUrl = $el.find('link').first().text().trim() || null
    const pubDate = $el.find('pubDate').first().text().trim() || null
    const enc = $el.find('enclosure').first()
    const torrentUrl = enc.attr('url')?.trim() || null
    if (!torrentUrl) return

    const meta = parseReleaseMeta(title)
    items.push({
      id: `acgrip-${idx}-${Buffer.from(torrentUrl).toString('base64url').slice(0, 10)}`,
      sourceId: 'acgrip',
      sourceName: BT_SOURCE_META.acgrip.name,
      title,
      magnetUrl: null,
      torrentUrl,
      pageUrl,
      pubDate,
      sizeBytes: null,
      sizeText: null,
      seeders: null,
      leechers: null,
      ...meta
    })
  })

  return items
}

async function fetchNyaa(keyword: string): Promise<BtResourceItem[]> {
  const url = `https://nyaa.si/?page=rss&q=${encodeURIComponent(keyword)}&c=1_0`
  const xml = await fetchText(url, { headers: DEFAULT_HEADERS, timeoutMs: SOURCE_TIMEOUT_MS })
  const $ = cheerio.load(xml, { xmlMode: true })
  const items: BtResourceItem[] = []

  $('item').each((idx, el) => {
    if (items.length >= 50) return
    const $el = $(el)
    const title = $el.find('title').first().text().trim()
    if (!title) return

    const torrentUrl = $el.find('link').first().text().trim() || null
    const pageUrl = $el.find('guid').first().text().trim() || null
    const pubDate = $el.find('pubDate').first().text().trim() || null

    const infoHash = $el.find('nyaa\\:infoHash, infoHash').first().text().trim()
    const seedersRaw = $el.find('nyaa\\:seeders, seeders').first().text().trim()
    const leechersRaw = $el.find('nyaa\\:leechers, leechers').first().text().trim()
    const sizeText = $el.find('nyaa\\:size, size').first().text().trim() || null

    const magnetUrl = infoHash ? buildMagnetFromHash(infoHash, title) : null
    if (!magnetUrl && !torrentUrl) return

    const seeders = /^\d+$/.test(seedersRaw) ? Number.parseInt(seedersRaw, 10) : null
    const leechers = /^\d+$/.test(leechersRaw) ? Number.parseInt(leechersRaw, 10) : null
    const sizeBytes = parseSizeTextToBytes(sizeText)
    const meta = parseReleaseMeta(title)

    items.push({
      id: `nyaa-${infoHash || idx}`,
      sourceId: 'nyaa',
      sourceName: BT_SOURCE_META.nyaa.name,
      title,
      magnetUrl,
      torrentUrl,
      pageUrl,
      pubDate,
      sizeBytes,
      sizeText: sizeText ?? formatBytes(sizeBytes),
      seeders,
      leechers,
      ...meta
    })
  })

  return items
}

const SOURCE_FETCHERS: Record<BtSourceId, (keyword: string) => Promise<BtResourceItem[]>> = {
  mikan: fetchMikan,
  dmhy: fetchDmhy,
  acgrip: fetchAcgRip,
  nyaa: fetchNyaa
}

export async function searchBtResources(input: BtSearchInput): Promise<BtSearchResult> {
  const keyword = input.keyword.trim()
  if (!keyword) {
    return { items: [], errors: [] }
  }

  const activeSources: BtSourceId[] =
    input.sources && input.sources.length > 0
      ? input.sources
      : ['mikan', 'dmhy', 'acgrip', 'nyaa']

  const allItems: BtResourceItem[] = []
  const errors: BtSourceError[] = []

  await Promise.all(
    activeSources.map(async (sourceId) => {
      const fetcher = SOURCE_FETCHERS[sourceId]
      try {
        let items = await fetcher(keyword)
        // 如果中文名在 Nyaa 等源无结果且提供了日文原名，自动用原名补搜一次
        if (items.length === 0 && input.altKeyword && input.altKeyword.trim() !== keyword) {
          items = await fetcher(input.altKeyword.trim())
        }
        allItems.push(...items)
      } catch (err) {
        errors.push({
          sourceId,
          sourceName: BT_SOURCE_META[sourceId].name,
          message: formatUserError(err, '暂时无法访问该片源')
        })
      }
    })
  )

  // 按 infoHash 或规范化标题去重（保留字段更丰富的条目）
  const deduped = new Map<string, BtResourceItem>()
  for (const item of allItems) {
    const hash = extractHashFromText(item.magnetUrl) || extractHashFromText(item.torrentUrl)
    const key = hash ? `hash:${hash}` : `title:${item.title.toLowerCase().replace(/\s+/g, '')}`
    const existing = deduped.get(key)
    if (!existing) {
      deduped.set(key, item)
    } else {
      // 合并缺失字段（例如 Nyaa 有 seeders，Mikan 有 size）
      deduped.set(key, {
        ...existing,
        magnetUrl: existing.magnetUrl ?? item.magnetUrl,
        torrentUrl: existing.torrentUrl ?? item.torrentUrl,
        sizeBytes: existing.sizeBytes ?? item.sizeBytes,
        sizeText: existing.sizeText ?? item.sizeText,
        seeders: existing.seeders ?? item.seeders,
        leechers: existing.leechers ?? item.leechers
      })
    }
  }

  const targetEp = input.episodeSort ?? null

  const sorted = Array.from(deduped.values()).sort((a, b) => {
    // 1. 若指定了当前集数，精确匹配的排最前
    if (targetEp !== null) {
      const aMatch = a.episodeSort === targetEp ? 2 : a.isCollection ? 1 : 0
      const bMatch = b.episodeSort === targetEp ? 2 : b.isCollection ? 1 : 0
      if (aMatch !== bMatch) return bMatch - aMatch
    }

    // 2. MP4 在内置播放器兼容性更好，略微优先
    const aFmt = a.formatHint === 'mp4' ? 1 : 0
    const bFmt = b.formatHint === 'mp4' ? 1 : 0
    if (aFmt !== bFmt) return bFmt - aFmt

    // 3. 1080p 优先
    const aRes = a.resolution === '1080p' ? 2 : a.resolution === '2160p' ? 1 : 0
    const bRes = b.resolution === '1080p' ? 2 : b.resolution === '2160p' ? 1 : 0
    if (aRes !== bRes) return bRes - aRes

    // 4. 做种数高的优先
    const aSeed = a.seeders ?? -1
    const bSeed = b.seeders ?? -1
    if (aSeed !== bSeed) return bSeed - aSeed

    // 5. 发布时间倒序
    const aTime = a.pubDate ? Date.parse(a.pubDate) || 0 : 0
    const bTime = b.pubDate ? Date.parse(b.pubDate) || 0 : 0
    return bTime - aTime
  })

  return { items: sorted, errors }
}
