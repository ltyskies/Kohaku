import type { BtResourceItem } from '@shared/types'

export interface BtSourcePreference {
  subgroup?: string | null
  resolution?: string | null
  subtitleLang?: string | null
  formatHint?: 'mp4' | 'mkv' | 'unknown'
}

export type EpisodeSourceAvailability = 'preferred' | 'available' | 'none'

function normalizeTag(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase()
}

export function isSameSubgroup(
  a: string | null | undefined,
  b: string | null | undefined
): boolean {
  const na = normalizeTag(a)
  const nb = normalizeTag(b)
  return Boolean(na && nb && na === nb)
}

export function doesBtItemMatchEpisode(
  item: BtResourceItem,
  episodeSort: number
): boolean {
  return item.episodeSort === episodeSort || item.isCollection
}

/**
 * 从同番剧片源池中为指定集数挑选最合适的片源。
 * 优先级：同字幕组单集 > 其他字幕组单集 > 同字幕组合集 > 其他合集，同时兼顾画质、字幕语言、MP4 兼容性与热度。
 * 当指定了 episodeSort 但片源池中没有任何匹配集数或合集时，返回 null（由调用方决定是否补搜）。
 */
export function pickBestBtResourceForEpisode(
  items: BtResourceItem[],
  episodeSort: number | null,
  prefs?: BtSourcePreference
): BtResourceItem | null {
  if (!items || items.length === 0) return null

  const pool =
    episodeSort !== null
      ? items.filter((it) => doesBtItemMatchEpisode(it, episodeSort))
      : items

  if (pool.length === 0) return null

  const prefSubgroup = normalizeTag(prefs?.subgroup)
  const prefRes = normalizeTag(prefs?.resolution)
  const prefLang = normalizeTag(prefs?.subtitleLang)
  const prefFmt = prefs?.formatHint

  const scoreItem = (it: BtResourceItem): number => {
    let score = 0

    if (episodeSort !== null && it.episodeSort === episodeSort) {
      score += 220
    } else if (it.isCollection) {
      score += 90
    }

    if (prefSubgroup && normalizeTag(it.subgroup) === prefSubgroup) {
      score += 120
    }

    if (prefRes && normalizeTag(it.resolution) === prefRes) {
      score += 25
    } else if (it.resolution === '1080p') {
      score += 15
    } else if (it.resolution === '2160p') {
      score += 8
    }

    if (prefLang && normalizeTag(it.subtitleLang) === prefLang) {
      score += 20
    }

    if (it.formatHint === 'mp4') {
      score += prefFmt === 'mp4' ? 40 : 30
    }

    if (it.torrentUrl) {
      score += 10
    }

    if (typeof it.seeders === 'number' && it.seeders > 0) {
      score += Math.min(25, it.seeders)
    }

    return score
  }

  let best: BtResourceItem = pool[0]
  let bestScore = scoreItem(best)

  for (let i = 1; i < pool.length; i++) {
    const candidate = pool[i]
    const s = scoreItem(candidate)
    if (s > bestScore) {
      best = candidate
      bestScore = s
    }
  }

  return best
}

export function getEpisodeSourceAvailability(
  items: BtResourceItem[] | undefined,
  episodeSort: number | null | undefined,
  preferredSubgroup?: string | null
): EpisodeSourceAvailability {
  if (!items || items.length === 0 || episodeSort == null) return 'none'
  const matches = items.filter((it) => doesBtItemMatchEpisode(it, episodeSort))
  if (matches.length === 0) return 'none'
  if (
    preferredSubgroup &&
    matches.some((it) => isSameSubgroup(it.subgroup, preferredSubgroup))
  ) {
    return 'preferred'
  }
  return 'available'
}

export function mergeBtResourceItems(
  existing: BtResourceItem[] | undefined,
  incoming: BtResourceItem[] | undefined
): BtResourceItem[] {
  const map = new Map<string, BtResourceItem>()

  const upsert = (it: BtResourceItem) => {
    const key = it.magnetUrl || it.torrentUrl || it.id
    const prev = map.get(key)
    if (!prev) {
      map.set(key, it)
      return
    }
    map.set(key, {
      ...prev,
      ...it,
      magnetUrl: it.magnetUrl ?? prev.magnetUrl,
      torrentUrl: it.torrentUrl ?? prev.torrentUrl,
      sizeBytes: it.sizeBytes ?? prev.sizeBytes,
      sizeText: it.sizeText ?? prev.sizeText,
      seeders:
        typeof it.seeders === 'number' && it.seeders > (prev.seeders ?? -1)
          ? it.seeders
          : prev.seeders,
      leechers: it.leechers ?? prev.leechers
    })
  }

  for (const it of existing ?? []) upsert(it)
  for (const it of incoming ?? []) upsert(it)

  return Array.from(map.values())
}
