import type {
  MetadataCandidate,
  MetadataSearchResult,
  MetadataSource
} from '@shared/types'
import { searchBangumiGames } from './bangumi'
import { searchVndb } from './vndb'
import { searchYmgal } from './ymgal'
import { formatUserError } from '@shared/utils/error-message'

const ALL_SOURCES: MetadataSource[] = ['vndb', 'bangumi', 'ymgal']

async function runSourceSearch(
  source: MetadataSource,
  keyword: string
): Promise<MetadataCandidate[]> {
  switch (source) {
    case 'vndb':
      return searchVndb(keyword, 8)
    case 'bangumi':
      return searchBangumiGames(keyword, 8)
    case 'ymgal':
      return searchYmgal(keyword, 8)
  }
}

export async function scrapeMetadataMultiSource(
  keyword: string,
  sources: MetadataSource[] = ALL_SOURCES
): Promise<MetadataSearchResult> {
  const activeSources = sources.length > 0 ? sources : ALL_SOURCES
  const errors: Partial<Record<MetadataSource, string>> = {}
  const candidates: MetadataCandidate[] = []

  const settled = await Promise.allSettled(
    activeSources.map(async (source) => ({
      source,
      items: await runSourceSearch(source, keyword)
    }))
  )

  for (let i = 0; i < settled.length; i++) {
    const result = settled[i]
    const source = activeSources[i]
    if (result.status === 'fulfilled') {
      candidates.push(...result.value.items)
    } else {
      const reason = result.reason
      errors[source] = formatUserError(reason, '搜索失败，请检查网络或代理设置')
    }
  }

  return { candidates, errors }
}
