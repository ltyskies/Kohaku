import * as cheerio from 'cheerio'
import { fetchText } from '@main/services/api/http'
import { formatUserError } from '@shared/utils/error-message'
import type {
  AnimeMultiSourceSearchResult,
  AnimeResolvedSource,
  AnimeSourceChannel,
  AnimeSourceDetailResult,
  AnimeSourceEpisode,
  AnimeSourceRule,
  AnimeSourceSearchError,
  AnimeSourceSearchItem,
  SniffedStreamResult
} from '@shared/types'
import { findSourceById, getEnabledSourcesSorted } from './subscription'

const PER_SOURCE_TIMEOUT_MS = 6000
const SEARCH_CONCURRENCY = 4

const DEFAULT_BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

function resolveUrl(rawUrl: string | undefined, baseUrl: string): string | null {
  if (!rawUrl) return null
  const trimmed = rawUrl.trim()
  if (!trimmed) return null
  try {
    return new URL(trimmed, baseUrl).toString()
  } catch {
    return null
  }
}

type CheerioSelection = ReturnType<cheerio.CheerioAPI>

function extractNodeValue(
  node: CheerioSelection,
  selector?: string,
  attr?: string
): string {
  const target = selector ? node.find(selector).first() : node
  if (!target.length) return ''
  if (attr) {
    return (target.attr(attr) ?? '').trim()
  }
  return target.text().replace(/\s+/g, ' ').trim()
}

function guessEpisodeSort(title: string): number | null {
  const cnMatch = title.match(/第\s*(\d+(?:\.\d+)?)\s*[话集話期]/)
  if (cnMatch) return Number.parseFloat(cnMatch[1])
  const epMatch = title.match(/\b(?:EP?|S\d+E)\s*0*(\d+(?:\.\d+)?)\b/i)
  if (epMatch) return Number.parseFloat(epMatch[1])
  const numMatch = title.match(/^\s*0*(\d+(?:\.\d+)?)\s*$/)
  if (numMatch) return Number.parseFloat(numMatch[1])
  return null
}

function buildRuleHeaders(rule: AnimeSourceRule): Record<string, string> {
  return {
    'User-Agent': DEFAULT_BROWSER_UA,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    Referer: rule.baseUrl,
    ...(rule.headers ?? {})
  }
}

async function searchSingleSource(
  source: AnimeResolvedSource,
  keyword: string
): Promise<AnimeSourceSearchItem[]> {
  const { rule } = source
  const encoded = encodeURIComponent(keyword.trim())
  const method = rule.search.method ?? 'GET'
  const url = rule.search.urlTemplate.replace(/\{keyword\}/g, encoded)
  const body =
    method === 'POST' && rule.search.bodyTemplate
      ? rule.search.bodyTemplate.replace(/\{keyword\}/g, encoded)
      : undefined

  const headers = buildRuleHeaders(rule)
  if (method === 'POST' && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8'
  }

  const html = await fetchText(url, {
    method,
    headers,
    body,
    timeoutMs: PER_SOURCE_TIMEOUT_MS
  })

  const $ = cheerio.load(html)
  const items: AnimeSourceSearchItem[] = []
  const seenUrls = new Set<string>()

  $(rule.search.itemSelector).each((_idx, el) => {
    if (items.length >= 16) return
    const $el = $(el)
    const title = extractNodeValue($el, rule.search.titleSelector, rule.search.titleAttr)
    const rawHref = extractNodeValue(
      $el,
      rule.search.urlSelector,
      rule.search.urlAttr ?? 'href'
    )
    const pageUrl = resolveUrl(rawHref, rule.baseUrl)
    if (!title || !pageUrl || seenUrls.has(pageUrl)) return
    seenUrls.add(pageUrl)

    const rawCover = rule.search.coverSelector
      ? extractNodeValue(
          $el,
          rule.search.coverSelector,
          rule.search.coverAttr ?? 'src'
        )
      : ''
    const coverUrl = resolveUrl(rawCover, rule.baseUrl)

    items.push({
      sourceId: rule.id,
      sourceName: rule.name,
      tier: source.effectiveTier,
      title,
      pageUrl,
      coverUrl
    })
  })

  return items
}

export async function searchAnimeAcrossSources(
  keyword: string
): Promise<AnimeMultiSourceSearchResult> {
  const trimmed = keyword.trim()
  if (!trimmed) return { items: [], errors: [] }

  const sources = getEnabledSourcesSorted()
  if (sources.length === 0) {
    return {
      items: [],
      errors: [
        {
          sourceId: 'none',
          sourceName: '系统提示',
          message: '尚未配置或启用任何外部追番数据源规则，请先添加 JSON 规则订阅'
        }
      ]
    }
  }

  const allItems: AnimeSourceSearchItem[] = []
  const errors: AnimeSourceSearchError[] = []

  let cursor = 0
  const worker = async (): Promise<void> => {
    while (cursor < sources.length) {
      const idx = cursor++
      const source = sources[idx]
      try {
        const res = await searchSingleSource(source, trimmed)
        allItems.push(...res)
      } catch (err) {
        errors.push({
          sourceId: source.rule.id,
          sourceName: source.rule.name,
          message: formatUserError(err, '暂时无法访问该片源')
        })
      }
    }
  }

  const workers = Array.from(
    { length: Math.min(SEARCH_CONCURRENCY, sources.length) },
    () => worker()
  )
  await Promise.all(workers)

  allItems.sort((a, b) => a.tier - b.tier)
  return { items: allItems, errors }
}

export async function fetchSourceDetail(
  sourceId: string,
  pageUrl: string
): Promise<AnimeSourceDetailResult> {
  const source = findSourceById(sourceId)
  if (!source) {
    throw new Error(`未找到数据源：${sourceId}`)
  }

  const { rule } = source
  if (!rule.detail) {
    return {
      sourceId,
      pageUrl,
      channels: [
        {
          name: '默认线路',
          episodes: [{ title: '正片', url: pageUrl, sortGuess: 1 }]
        }
      ]
    }
  }

  const html = await fetchText(pageUrl, {
    method: 'GET',
    headers: buildRuleHeaders(rule),
    timeoutMs: 8000
  })

  const $ = cheerio.load(html)
  const channels: AnimeSourceChannel[] = []

  const extractEpisodesFromContainer = (
    container: CheerioSelection
  ): AnimeSourceEpisode[] => {
    const eps: AnimeSourceEpisode[] = []
    const seen = new Set<string>()
    container.find(rule.detail!.episodeSelector).each((_i, epEl) => {
      const $ep = $(epEl)
      const title = extractNodeValue($ep, rule.detail!.episodeTitleSelector) || `第 ${eps.length + 1} 集`
      const rawUrl = extractNodeValue(
        $ep,
        rule.detail!.episodeUrlSelector,
        rule.detail!.episodeUrlAttr ?? 'href'
      )
      const epUrl = resolveUrl(rawUrl, pageUrl)
      if (!epUrl || seen.has(epUrl)) return
      seen.add(epUrl)
      eps.push({
        title,
        url: epUrl,
        sortGuess: guessEpisodeSort(title)
      })
    })
    return eps
  }

  if (rule.detail.channelSelector) {
    const channelNames: string[] = []
    if (rule.detail.channelNameSelector) {
      $(rule.detail.channelNameSelector).each((_i, el) => {
        const text = $(el).text().replace(/\s+/g, ' ').trim()
        if (text) channelNames.push(text)
      })
    }

    $(rule.detail.channelSelector).each((idx, chEl) => {
      const episodes = extractEpisodesFromContainer($(chEl))
      if (episodes.length > 0) {
        channels.push({
          name: channelNames[idx] || `线路 ${channels.length + 1}`,
          episodes
        })
      }
    })
  } else {
    const episodes = extractEpisodesFromContainer($.root())
    if (episodes.length > 0) {
      channels.push({
        name: '默认线路',
        episodes
      })
    }
  }

  return {
    sourceId,
    pageUrl,
    channels
  }
}

/**
 * 静态提取视频流地址（当 play.mode 为 direct 或 selector 时生效）；返回 null 则交由隐藏窗口嗅探
 */
export async function tryExtractStaticStream(
  rule: AnimeSourceRule,
  episodeUrl: string
): Promise<SniffedStreamResult | null> {
  const mode = rule.play?.mode ?? 'sniff'
  const defaultHeaders = {
    referer: rule.play?.referer || episodeUrl,
    userAgent: rule.play?.userAgent || DEFAULT_BROWSER_UA
  }

  if (mode === 'direct' || /\.(m3u8|mp4|webm)(\?.*)?$/i.test(episodeUrl)) {
    return {
      url: episodeUrl,
      headers: defaultHeaders,
      isHls: /\.m3u8(\?.*)?$/i.test(episodeUrl)
    }
  }

  if (mode !== 'selector') return null

  const html = await fetchText(episodeUrl, {
    method: 'GET',
    headers: buildRuleHeaders(rule),
    timeoutMs: 8000
  })

  let extracted: string | null = null

  if (rule.play?.videoSelector) {
    const $ = cheerio.load(html)
    const raw = extractNodeValue(
      $.root(),
      rule.play.videoSelector,
      rule.play.videoAttr ?? 'src'
    )
    extracted = resolveUrl(raw, episodeUrl)
  }

  if (!extracted && rule.play?.regex) {
    try {
      const re = new RegExp(rule.play.regex, 'i')
      const match = html.match(re)
      const raw = match?.[1] || match?.[0]
      if (raw) {
        extracted = resolveUrl(raw.replace(/\\\//g, '/'), episodeUrl)
      }
    } catch {
      // 正则错误时退回嗅探
    }
  }

  if (!extracted) return null

  return {
    url: extracted,
    headers: defaultHeaders,
    isHls: /\.m3u8(\?.*)?$/i.test(extracted)
  }
}
