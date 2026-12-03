import type { MetadataCandidate } from '@shared/types'
import { buildKohakuUserAgent, fetchJson } from './http'

interface VndbTitle {
  title: string
  lang?: string
  main?: boolean
  official?: boolean
}

interface VndbImage {
  url?: string
  sexual?: number
  violence?: number
}

interface VndbTag {
  name: string
  rating?: number
  spoiler?: number
}

interface VndbDeveloper {
  name: string
  original?: string | null
}

interface VndbVnItem {
  id: string
  title: string
  alttitle?: string | null
  titles?: VndbTitle[]
  released?: string | null
  description?: string | null
  rating?: number | null
  image?: VndbImage | null
  developers?: VndbDeveloper[]
  tags?: VndbTag[]
}

interface VndbSearchResponse {
  results?: VndbVnItem[]
}

function cleanVndbDescription(raw: string | null | undefined): string | null {
  if (!raw) return null
  return raw
    .replace(/\[spoiler\][\s\S]*?\[\/spoiler\]/gi, '')
    .replace(/\[url=[^\]]*\](.*?)\[\/url\]/gi, '$1')
    .replace(/\[\/?(?:b|i|u|s|code|quote|raw)\]/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export async function searchVndb(keyword: string, limit = 8): Promise<MetadataCandidate[]> {
  const trimmed = keyword.trim()
  if (!trimmed) return []

  const data = await fetchJson<VndbSearchResponse>('https://api.vndb.org/kana/vn', {
    method: 'POST',
    timeoutMs: 10000,
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': buildKohakuUserAgent()
    },
    body: JSON.stringify({
      filters: ['search', '=', trimmed],
      fields:
        'id, title, alttitle, titles.title, titles.lang, titles.main, titles.official, released, description, rating, image.url, image.sexual, image.violence, developers.name, developers.original, tags.name, tags.rating, tags.spoiler',
      sort: 'searchrank',
      results: limit
    })
  })

  const items = Array.isArray(data.results) ? data.results : []

  return items.map((item) => {
    const titles = item.titles ?? []
    const zhTitle =
      titles.find((t) => t.lang === 'zh-Hans' && t.official)?.title ||
      titles.find((t) => t.lang === 'zh-Hans')?.title ||
      titles.find((t) => t.lang === 'zh-Hant')?.title
    const jaTitle =
      titles.find((t) => t.lang === 'ja' && t.main)?.title ||
      item.alttitle ||
      titles.find((t) => t.lang === 'ja')?.title ||
      null

    const displayTitle = zhTitle || item.title
    const aliasSet = new Set<string>()
    for (const t of titles) {
      if (t.title && t.title !== displayTitle && t.title !== jaTitle) {
        aliasSet.add(t.title)
      }
    }
    if (item.title && item.title !== displayTitle) {
      aliasSet.add(item.title)
    }

    const developer =
      item.developers && item.developers.length > 0
        ? item.developers
            .map((d) => d.original || d.name)
            .filter(Boolean)
            .slice(0, 2)
            .join(' / ')
        : null

    const tags = (item.tags ?? [])
      .filter((t) => (t.spoiler ?? 0) === 0 && (t.rating ?? 0) >= 1.5)
      .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))
      .slice(0, 12)
      .map((t) => t.name)

    const isNsfw =
      (item.image?.sexual ?? 0) >= 1 ||
      (item.tags ?? []).some((t) =>
        ['Sexual Content', 'Nukige', 'Eroge'].includes(t.name)
      )

    return {
      source: 'vndb',
      sourceId: item.id,
      title: displayTitle,
      originalTitle: jaTitle,
      aliases: Array.from(aliasSet).slice(0, 8),
      developer,
      releaseDate: item.released && item.released !== 'TBA' ? item.released : null,
      description: cleanVndbDescription(item.description),
      tags,
      coverUrl: item.image?.url || null,
      bgUrl: null,
      isNsfw,
      score: typeof item.rating === 'number' ? Number((item.rating / 10).toFixed(1)) : null,
      sourceUrl: `https://vndb.org/${item.id}`
    }
  })
}
