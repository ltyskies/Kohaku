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

export type DanmakuChineseConvert = 'none' | 'simplified' | 'traditional'

export interface DanmakuConfig {
  /** 自定义弹幕库地址，留空则使用内置弹弹play 弹幕库 */
  customApiBaseUrl: string
  /** 播放视频时自动匹配弹幕 */
  autoMatch: boolean
  /** 合并 B 站、A 站等关联站点弹幕 */
  includeRelatedSources: boolean
  /** 弹幕文字繁简转换 */
  chineseConvert: DanmakuChineseConvert
  /** 默认开启弹幕 */
  enabled: boolean
  /** 不透明度 0.2 ~ 1 */
  opacity: number
  /** 字号大小 16 ~ 34 */
  fontSize: number
  /** 滚动速度 0.6 ~ 2.0 */
  speed: number
  /** 显示区域占比 0.25 ~ 1.0 */
  areaRatio: number
  showScroll: boolean
  showTop: boolean
  showBottom: boolean
  /** 全局屏蔽关键词（每行一条） */
  blockRulesText: string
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
  danmaku: DanmakuConfig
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

export const DEFAULT_DANMAKU_APPEARANCE = {
  enabled: true,
  opacity: 0.88,
  fontSize: 22,
  speed: 1.0,
  areaRatio: 0.75,
  showScroll: true,
  showTop: true,
  showBottom: true
} as const

export const DEFAULT_DANMAKU_CONFIG: DanmakuConfig = {
  customApiBaseUrl: '',
  autoMatch: true,
  includeRelatedSources: true,
  chineseConvert: 'simplified',
  ...DEFAULT_DANMAKU_APPEARANCE,
  blockRulesText: ''
}

export const DEFAULT_SETTINGS_BUNDLE: AppSettingsBundle = {
  theme: DEFAULT_THEME_CONFIG,
  themePresets: [],
  tools: DEFAULT_TOOLS_CONFIG,
  proxy: DEFAULT_PROXY_CONFIG,
  general: DEFAULT_GENERAL_CONFIG,
  danmaku: DEFAULT_DANMAKU_CONFIG
}
