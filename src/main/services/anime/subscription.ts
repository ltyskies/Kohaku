import { randomUUID } from 'crypto'
import { desc, eq } from 'drizzle-orm'
import { getDb } from '@main/db/client'
import { animeSourcePrefs, animeSubscriptions } from '@main/db/schema'
import { fetchText } from '@main/services/api/http'
import type {
  AddSubscriptionInput,
  AnimeResolvedSource,
  AnimeSourcePref,
  AnimeSourceRule,
  AnimeSubscriptionRecord
} from '@shared/types'

interface ParsedSubscriptionPayload {
  name?: string
  sources: AnimeSourceRule[]
}

function isValidRule(raw: unknown): raw is AnimeSourceRule {
  if (!raw || typeof raw !== 'object') return false
  const obj = raw as Record<string, unknown>
  if (typeof obj.id !== 'string' || !obj.id.trim()) return false
  if (typeof obj.name !== 'string' || !obj.name.trim()) return false
  if (typeof obj.baseUrl !== 'string' || !obj.baseUrl.trim()) return false
  if (!obj.search || typeof obj.search !== 'object') return false
  const search = obj.search as Record<string, unknown>
  if (typeof search.urlTemplate !== 'string' || !search.urlTemplate.trim()) return false
  if (typeof search.itemSelector !== 'string' || !search.itemSelector.trim()) return false
  return true
}

export function parseSubscriptionJson(rawJson: string): ParsedSubscriptionPayload {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawJson)
  } catch (err) {
    throw new Error(
      `规则 JSON 格式无效：${err instanceof Error ? err.message : '解析失败'}`
    )
  }

  let name: string | undefined
  let candidateList: unknown[] = []

  if (Array.isArray(parsed)) {
    candidateList = parsed
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>
    if (typeof obj.name === 'string' && obj.name.trim()) {
      name = obj.name.trim()
    }
    if (Array.isArray(obj.sources)) {
      candidateList = obj.sources
    } else if (Array.isArray(obj.rules)) {
      candidateList = obj.rules
    }
  }

  const sources = candidateList.filter(isValidRule)
  if (sources.length === 0) {
    throw new Error(
      '规则 JSON 中未找到有效的数据源定义（需包含 id、name、baseUrl、search.urlTemplate、search.itemSelector）'
    )
  }

  return { name, sources }
}

function loadPrefsMap(): Map<string, AnimeSourcePref> {
  const db = getDb()
  const rows = db.select().from(animeSourcePrefs).all()
  const map = new Map<string, AnimeSourcePref>()
  for (const row of rows) {
    map.set(row.sourceId, {
      sourceId: row.sourceId,
      enabled: row.enabled === 1,
      customTier: row.customTier ?? null
    })
  }
  return map
}

function resolveSourcesForSubscription(
  sub: typeof animeSubscriptions.$inferSelect,
  prefsMap: Map<string, AnimeSourcePref>
): AnimeResolvedSource[] {
  try {
    const { sources } = parseSubscriptionJson(sub.rawJson)
    return sources.map((rule) => {
      const pref = prefsMap.get(rule.id)
      const defaultTier = typeof rule.tier === 'number' && Number.isFinite(rule.tier) ? rule.tier : 1
      const customTier = pref?.customTier ?? null
      return {
        rule,
        subscriptionId: sub.id,
        subscriptionName: sub.name,
        enabled: pref ? pref.enabled : true,
        defaultTier,
        customTier,
        effectiveTier: customTier ?? defaultTier
      }
    })
  } catch {
    return []
  }
}

export function listSubscriptions(): AnimeSubscriptionRecord[] {
  const db = getDb()
  const subs = db
    .select()
    .from(animeSubscriptions)
    .orderBy(desc(animeSubscriptions.updatedAt))
    .all()
  const prefsMap = loadPrefsMap()

  return subs.map((sub) => {
    const sources = resolveSourcesForSubscription(sub, prefsMap)
    return {
      id: sub.id,
      name: sub.name,
      url: sub.url,
      enabled: sub.enabled === 1,
      updatedAt: sub.updatedAt,
      sourceCount: sources.length,
      sources
    }
  })
}

export async function addSubscription(
  input: AddSubscriptionInput
): Promise<AnimeSubscriptionRecord> {
  const url = input.url.trim()
  let rawJson = input.rawJsonOverride?.trim()

  if (!rawJson) {
    if (!/^https?:\/\//i.test(url)) {
      throw new Error('请输入有效的 HTTP/HTTPS 订阅地址，或直接粘贴规则 JSON')
    }
    rawJson = await fetchText(url, { timeoutMs: 12000 })
  }

  const parsed = parseSubscriptionJson(rawJson)
  const name = input.name?.trim() || parsed.name || new URL(url || 'https://local.rule').hostname
  const id = randomUUID()
  const now = Date.now()

  const db = getDb()
  db.insert(animeSubscriptions)
    .values({
      id,
      name,
      url: url || `local://${id}`,
      rawJson,
      enabled: 1,
      updatedAt: now
    })
    .run()

  const prefsMap = loadPrefsMap()
  const row = db
    .select()
    .from(animeSubscriptions)
    .where(eq(animeSubscriptions.id, id))
    .get()!
  const sources = resolveSourcesForSubscription(row, prefsMap)

  return {
    id: row.id,
    name: row.name,
    url: row.url,
    enabled: row.enabled === 1,
    updatedAt: row.updatedAt,
    sourceCount: sources.length,
    sources
  }
}

/**
 * 热更新远端规则：严格只覆盖 anime_subscriptions.raw_json，绝不覆盖 anime_source_prefs 中的本地偏好
 */
export async function refreshSubscription(subId: string): Promise<AnimeSubscriptionRecord> {
  const db = getDb()
  const existing = db
    .select()
    .from(animeSubscriptions)
    .where(eq(animeSubscriptions.id, subId))
    .get()

  if (!existing) {
    throw new Error('订阅不存在')
  }
  if (!/^https?:\/\//i.test(existing.url)) {
    throw new Error('本地导入的规则集不支持远端刷新')
  }

  const rawJson = await fetchText(existing.url, { timeoutMs: 12000 })
  parseSubscriptionJson(rawJson) // 校验合法性

  const now = Date.now()
  db.update(animeSubscriptions)
    .set({
      rawJson,
      updatedAt: now
    })
    .where(eq(animeSubscriptions.id, subId))
    .run()

  const updated = db
    .select()
    .from(animeSubscriptions)
    .where(eq(animeSubscriptions.id, subId))
    .get()!
  const prefsMap = loadPrefsMap()
  const sources = resolveSourcesForSubscription(updated, prefsMap)

  return {
    id: updated.id,
    name: updated.name,
    url: updated.url,
    enabled: updated.enabled === 1,
    updatedAt: updated.updatedAt,
    sourceCount: sources.length,
    sources
  }
}

export function toggleSubscription(subId: string, enabled: boolean): void {
  const db = getDb()
  db.update(animeSubscriptions)
    .set({ enabled: enabled ? 1 : 0 })
    .where(eq(animeSubscriptions.id, subId))
    .run()
}

export function deleteSubscription(subId: string): void {
  const db = getDb()
  db.delete(animeSubscriptions).where(eq(animeSubscriptions.id, subId)).run()
}

export function updateSourcePref(pref: AnimeSourcePref): AnimeSourcePref {
  const db = getDb()
  const customTier =
    typeof pref.customTier === 'number' && Number.isFinite(pref.customTier)
      ? Math.max(0, Math.min(99, Math.round(pref.customTier)))
      : null

  db.insert(animeSourcePrefs)
    .values({
      sourceId: pref.sourceId,
      enabled: pref.enabled ? 1 : 0,
      customTier
    })
    .onConflictDoUpdate({
      target: animeSourcePrefs.sourceId,
      set: {
        enabled: pref.enabled ? 1 : 0,
        customTier
      }
    })
    .run()

  return {
    sourceId: pref.sourceId,
    enabled: pref.enabled,
    customTier
  }
}

export function getEnabledSourcesSorted(): AnimeResolvedSource[] {
  const subs = listSubscriptions()
  const result: AnimeResolvedSource[] = []
  const seen = new Set<string>()

  for (const sub of subs) {
    if (!sub.enabled) continue
    for (const src of sub.sources) {
      if (!src.enabled || seen.has(src.rule.id)) continue
      seen.add(src.rule.id)
      result.push(src)
    }
  }

  return result.sort((a, b) => a.effectiveTier - b.effectiveTier)
}

export function findSourceById(sourceId: string): AnimeResolvedSource | null {
  const subs = listSubscriptions()
  for (const sub of subs) {
    for (const src of sub.sources) {
      if (src.rule.id === sourceId) return src
    }
  }
  return null
}
