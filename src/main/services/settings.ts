import { safeStorage } from 'electron'
import { eq } from 'drizzle-orm'
import { getDb } from '@main/db/client'
import { appSettings } from '@main/db/schema'
import {
  DEFAULT_DANMAKU_CONFIG,
  DEFAULT_GENERAL_CONFIG,
  DEFAULT_PROXY_CONFIG,
  DEFAULT_SETTINGS_BUNDLE,
  DEFAULT_THEME_CONFIG,
  DEFAULT_TOOLS_CONFIG,
  type AppSettingsBundle,
  type SecretKey,
  type SecretStatusMap,
  type SettingsSectionKey
} from '@shared/types'

const SECRET_KEYS: SecretKey[] = ['bangumi_token', 'dandanplay_secret', 'ymgal_secret']

interface StoredSecretRecord {
  encryptedBase64: string
  updatedAt: number
}

function secretDbKey(key: SecretKey): string {
  return `secret:${key}`
}

function sectionDbKey(section: SettingsSectionKey): string {
  return `section:${section}`
}

function safeParseJson<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function getSettingsBundle(): AppSettingsBundle {
  const db = getDb()
  const rows = db.select().from(appSettings).all()
  const map = new Map(rows.map((r) => [r.key, r.valueJson]))

  return {
    theme: {
      ...DEFAULT_THEME_CONFIG,
      ...safeParseJson(map.get(sectionDbKey('theme')), {})
    },
    themePresets: safeParseJson(
      map.get(sectionDbKey('themePresets')),
      DEFAULT_SETTINGS_BUNDLE.themePresets
    ),
    tools: {
      ...DEFAULT_TOOLS_CONFIG,
      ...safeParseJson(map.get(sectionDbKey('tools')), {})
    },
    proxy: {
      ...DEFAULT_PROXY_CONFIG,
      ...safeParseJson(map.get(sectionDbKey('proxy')), {})
    },
    general: {
      ...DEFAULT_GENERAL_CONFIG,
      ...safeParseJson(map.get(sectionDbKey('general')), {})
    },
    danmaku: {
      ...DEFAULT_DANMAKU_CONFIG,
      ...safeParseJson(map.get(sectionDbKey('danmaku')), {})
    }
  }
}

export function updateSettingsSection<K extends SettingsSectionKey>(
  section: K,
  value: AppSettingsBundle[K]
): AppSettingsBundle[K] {
  const db = getDb()
  const key = sectionDbKey(section)
  const serialized = JSON.stringify(value)

  db.insert(appSettings)
    .values({ key, valueJson: serialized })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { valueJson: serialized }
    })
    .run()

  return value
}

export function setSecret(key: SecretKey, plainValue: string): SecretStatusMap {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('当前系统加密服务不可用，暂时无法安全保存登录信息')
  }

  const trimmed = plainValue.trim()
  if (!trimmed) {
    return deleteSecret(key)
  }

  const encrypted = safeStorage.encryptString(trimmed)
  const record: StoredSecretRecord = {
    encryptedBase64: encrypted.toString('base64'),
    updatedAt: Date.now()
  }

  const db = getDb()
  const dbKey = secretDbKey(key)
  db.insert(appSettings)
    .values({ key: dbKey, valueJson: JSON.stringify(record) })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { valueJson: JSON.stringify(record) }
    })
    .run()

  return getSecretStatus()
}

export function deleteSecret(key: SecretKey): SecretStatusMap {
  const db = getDb()
  db.delete(appSettings).where(eq(appSettings.key, secretDbKey(key))).run()
  return getSecretStatus()
}

export function getSecretPlaintext(key: SecretKey): string | null {
  if (!safeStorage.isEncryptionAvailable()) {
    return null
  }
  const db = getDb()
  const row = db
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, secretDbKey(key)))
    .get()
  if (!row) return null

  const parsed = safeParseJson<StoredSecretRecord | null>(row.valueJson, null)
  if (!parsed?.encryptedBase64) return null

  try {
    return safeStorage.decryptString(Buffer.from(parsed.encryptedBase64, 'base64'))
  } catch {
    return null
  }
}

export function getSecretStatus(): SecretStatusMap {
  const db = getDb()
  const rows = db.select().from(appSettings).all()
  const map = new Map(rows.map((r) => [r.key, r.valueJson]))

  const status = {} as SecretStatusMap
  for (const key of SECRET_KEYS) {
    const raw = map.get(secretDbKey(key))
    const parsed = safeParseJson<StoredSecretRecord | null>(raw, null)
    status[key] = parsed?.encryptedBase64
      ? { configured: true, updatedAt: parsed.updatedAt }
      : { configured: false }
  }
  return status
}
