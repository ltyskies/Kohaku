import type { MetadataCandidate } from '@shared/types'
import { getSecretPlaintext } from '@main/services/settings'
import { buildKohakuUserAgent, fetchJson } from './http'

interface YmgalTokenResponse {
  access_token?: string
  expires_in?: number
}

interface YmgalGameItem {
  id: number
  name?: string
  chineseName?: string
  mainImg?: string
  releaseDate?: string
  orgName?: string
  introduction?: string
  haveChinese?: boolean
  restricted?: boolean
}

interface YmgalSearchResponse {
  success?: boolean
  code?: number
  msg?: string
  data?: {
    result?: YmgalGameItem[]
  }
}

let cachedToken: { value: string; expiresAt: number } | null = null

async function getYmgalAccessToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt - 60_000) {
    return cachedToken.value
  }

  const customSecret = getSecretPlaintext('ymgal_secret')?.trim()
  let clientId = 'ymgal'
  let clientSecret = 'luna0327'

  if (customSecret) {
    if (customSecret.includes(':')) {
      const [id, secret] = customSecret.split(':', 2)
      if (id && secret) {
        clientId = id.trim()
        clientSecret = secret.trim()
      }
    } else {
      // 允许用户直接粘贴 Bearer Token
      return customSecret
    }
  }

  const tokenUrl = `https://www.ymgal.games/oauth/token?grant_type=client_credentials&client_id=${encodeURIComponent(clientId)}&client_secret=${encodeURIComponent(clientSecret)}`
  const tokenRes = await fetchJson<YmgalTokenResponse>(tokenUrl, {
    method: 'POST',
    timeoutMs: 8000,
    headers: {
      'User-Agent': buildKohakuUserAgent()
    }
  })

  if (!tokenRes.access_token) {
    throw new Error('YMGal 授权令牌获取失败')
  }

  cachedToken = {
    value: tokenRes.access_token,
    expiresAt: Date.now() + (tokenRes.expires_in ?? 3600) * 1000
  }

  return cachedToken.value
}

export async function searchYmgal(keyword: string, limit = 8): Promise<MetadataCandidate[]> {
  const trimmed = keyword.trim()
  if (!trimmed) return []

  const token = await getYmgalAccessToken()
  const url = `https://www.ymgal.games/open/archive/search-game?mode=list&keyword=${encodeURIComponent(trimmed)}&pageNum=1&pageSize=${limit}`

  const data = await fetchJson<YmgalSearchResponse>(url, {
    method: 'GET',
    timeoutMs: 10000,
    headers: {
      Authorization: `Bearer ${token}`,
      version: '1',
      'User-Agent': buildKohakuUserAgent()
    }
  })

  const items = Array.isArray(data.data?.result) ? data.data.result : []

  return items.map((item) => {
    const title = item.chineseName?.trim() || item.name?.trim() || `YMGal #${item.id}`
    const originalTitle =
      item.name && item.name.trim() !== title ? item.name.trim() : null

    return {
      source: 'ymgal',
      sourceId: String(item.id),
      title,
      originalTitle,
      aliases: [],
      developer: item.orgName?.trim() || null,
      releaseDate: item.releaseDate || null,
      description: item.introduction?.trim() || null,
      tags: item.haveChinese ? ['官方中文'] : [],
      coverUrl: item.mainImg || null,
      bgUrl: null,
      isNsfw: item.restricted ?? true,
      score: null,
      sourceUrl: `https://www.ymgal.games/GA${item.id}`
    }
  })
}
