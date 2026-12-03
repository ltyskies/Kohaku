import type { GamePlayStatus } from './galgame'

// ==================== 仪表盘与年度热力图 ====================

export interface HeatmapDay {
  date: string // YYYY-MM-DD (本地日期)
  galgameSec: number
  animeSec: number
  animeEpisodes: number
  totalSec: number
  level: 0 | 1 | 2 | 3 | 4
}

export interface MonthlyActivity {
  month: string // YYYY-MM
  label: string // 如 "12月"
  galgameSec: number
  animeSec: number
  animeEpisodes: number
}

export interface RecentGameItem {
  id: string
  title: string
  customName: string | null
  coverPath: string | null
  isNsfw: boolean
  playStatus: GamePlayStatus
  totalPlaytimeSec: number
  lastPlayedAt: number | null
  developer: string | null
}

export interface RecentAnimeItem {
  bangumiSubjectId: number
  subjectTitle: string | null
  episodeId: number
  episodeSort: number | null
  lastSourceId: string | null
  lastChannel: string | null
  positionSec: number
  durationSec: number
  syncedToBgm: boolean
  updatedAt: number
}

export interface DashboardSummary {
  totalGames: number
  playingGames: number
  completedGames: number
  totalGalgameSec: number
  totalGameSessions: number
  totalAnimeEpisodesWatched: number
  totalAnimeSyncedCount: number
  totalAnimeWatchSec: number
  currentStreakDays: number
  longestStreakDays: number
  activeDaysLast30: number
  heatmapDays: HeatmapDay[]
  monthlyActivity: MonthlyActivity[]
  recentGames: RecentGameItem[]
  recentAnime: RecentAnimeItem[]
}

// ==================== 本地 / WebDAV / Jellyfin 私有媒体源 ====================

export type MediaSourceType = 'local' | 'webdav' | 'jellyfin'

export interface MediaSourceConfig {
  id: string
  name: string
  type: MediaSourceType
  /** local: 本地目录绝对路径; webdav/jellyfin: 服务基础 URL */
  endpoint: string
  /** webdav 用户名，或 jellyfin UserId（留空时尝试自动获取首个用户） */
  username?: string
  /** 是否已通过 safeStorage 保存密码 / API Key */
  hasCredential: boolean
  createdAt: number
}

export interface AddMediaSourceInput {
  name: string
  type: MediaSourceType
  endpoint: string
  username?: string
  /** webdav 密码或 jellyfin API Key（经主进程 safeStorage 加密保存） */
  credential?: string
}

export interface MediaBrowseItem {
  id: string
  name: string
  kind: 'folder' | 'video'
  /** 用于继续浏览目录的路径或 Jellyfin ItemId */
  pathOrId: string
  sizeBytes?: number
  extension?: string
  /** 仅 video 有值：内置播放器或外部 MPV 可播放地址 */
  playUrl?: string
  /** 本地文件绝对路径（供外部 MPV 直接打开） */
  localFilePath?: string
  /** 鉴权或防盗链请求头（如 WebDAV Authorization） */
  headers?: Record<string, string>
  /** 从文件名猜测的集数，便于弹幕与 Bangumi 匹配 */
  guessedEpisode?: number | null
}

export interface MediaBrowseResult {
  sourceId: string
  sourceType: MediaSourceType
  currentPath: string
  parentPath: string | null
  items: MediaBrowseItem[]
}

// ==================== 历史数据迁移（WhiteCloud / Playnite / 通用 JSON） ====================

export type MigrationFormat = 'auto' | 'whitecloud' | 'playnite' | 'generic'

export interface MigrationGameCandidate {
  title: string
  originalTitle?: string | null
  exePath: string
  workDir?: string | null
  saveDir?: string | null
  developer?: string | null
  releaseDate?: string | null
  description?: string | null
  tags: string[]
  playStatus: GamePlayStatus
  totalPlaytimeSec: number
  lastPlayedAt?: number | null
  bangumiId?: number | null
  vndbId?: string | null
  alreadyExists: boolean
  matchedGameId?: string
}

export interface MigrationPreviewResult {
  canceled: boolean
  filePath?: string
  detectedFormat?: Exclude<MigrationFormat, 'auto'>
  totalCount: number
  newCount: number
  duplicateCount: number
  candidates: MigrationGameCandidate[]
  warnings: string[]
}

export type DuplicateStrategy = 'skip' | 'merge_playtime'

export interface MigrationImportInput {
  candidates: MigrationGameCandidate[]
  duplicateStrategy: DuplicateStrategy
}

export interface MigrationImportResult {
  importedCount: number
  mergedCount: number
  skippedCount: number
}

// ==================== 数据库恢复 ====================

export interface DbRestoreResult {
  canceled: boolean
  restoredFrom?: string
  autoBackupPath?: string
}
