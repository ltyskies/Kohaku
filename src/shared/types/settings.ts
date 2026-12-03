import { DEFAULT_THEME_CONFIG, type ThemeConfig, type ThemePreset } from './theme'

export interface AppToolsConfig {
  localeEmulatorPath: string
  magpiePath: string
  mpvPath: string
  defaultBackupDir: string
  btCacheDir: string
  downloadDir: string
  /** BT 缓存自动过期天数：0 = 切集/退出时立即清理，>0 = 保留天数，-1 = 永不自动过期 */
  btCacheRetentionDays: number
  /** BT 缓存容量上限（GB）：0 = 不限制，>0 = 超出后按最旧优先清理 */
  btCacheMaxSizeGb: number
}

export interface ProxyConfig {
  enabled: boolean
  protocol: 'http' | 'socks5'
  host: string
  port: number
}

export interface GeneralConfig {
  nsfwSafeMode: boolean
  nsfwShortcut: string
  bangumiUsername: string
  dandanplayAppId: string
  autoSyncBangumiThreshold: number
}

export type SecretKey = 'bangumi_token' | 'dandanplay_secret' | 'ymgal_secret'

export interface SecretStatus {
  configured: boolean
  updatedAt?: number
}

export type SecretStatusMap = Record<SecretKey, SecretStatus>

export interface AppSettingsBundle {
  theme: ThemeConfig
  themePresets: ThemePreset[]
  tools: AppToolsConfig
  proxy: ProxyConfig
  general: GeneralConfig
}

export type SettingsSectionKey = keyof AppSettingsBundle

export const DEFAULT_TOOLS_CONFIG: AppToolsConfig = {
  localeEmulatorPath: '',
  magpiePath: '',
  mpvPath: '',
  defaultBackupDir: '',
  btCacheDir: '',
  downloadDir: '',
  btCacheRetentionDays: 7,
  btCacheMaxSizeGb: 10
}

export const DEFAULT_PROXY_CONFIG: ProxyConfig = {
  enabled: false,
  protocol: 'http',
  host: '127.0.0.1',
  port: 7890
}

export const DEFAULT_GENERAL_CONFIG: GeneralConfig = {
  nsfwSafeMode: false,
  nsfwShortcut: 'Ctrl+Shift+H',
  bangumiUsername: '',
  dandanplayAppId: '',
  autoSyncBangumiThreshold: 0.85
}

export const DEFAULT_SETTINGS_BUNDLE: AppSettingsBundle = {
  theme: DEFAULT_THEME_CONFIG,
  themePresets: [],
  tools: DEFAULT_TOOLS_CONFIG,
  proxy: DEFAULT_PROXY_CONFIG,
  general: DEFAULT_GENERAL_CONFIG
}
