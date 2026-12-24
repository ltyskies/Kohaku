export type BgmCollectionType = 1 | 2 | 3 | 4 | 5
// 1: 想看 (wish), 2: 看过 (collect), 3: 在看 (doing), 4: 搁置 (on_hold), 5: 抛弃 (dropped)

export type BgmEpisodeStatus = 0 | 1 | 2 | 3
// 0: 未看, 1: 想看, 2: 看过, 3: 抛弃

export interface BgmAnimeSubject {
  id: number
  name: string
  nameCn: string
  summary: string
  date: string | null
  eps: number
  totalEpisodes: number
  score: number | null
  coverUrl: string | null
  tags: string[]
  isNsfw: boolean
}

export interface BgmCollectionItem {
  subjectId: number
  type: BgmCollectionType
  epStatus: number
  rate: number
  updatedAt: string
  subject: BgmAnimeSubject
}

export interface BgmEpisode {
  id: number
  subjectId: number
  sort: number
  ep: number | null
  name: string
  nameCn: string
  airdate: string
  duration: string
  type: number // 0=本篇, 1=SP, 2=OP, 3=ED
  watchedStatus: BgmEpisodeStatus
}

export interface BgmUserProfile {
  id: number
  username: string
  nickname: string
  avatarUrl: string | null
  sign?: string
}

export interface BgmLoginResult {
  success: boolean
  cancelled?: boolean
  profile?: BgmUserProfile
  message?: string
}

export interface BgmSubjectDetail {
  subject: BgmAnimeSubject
  episodes: BgmEpisode[]
  collectionType: BgmCollectionType | null
}

// ---------------- 外部规则订阅与数据源偏好 ----------------

export interface AnimeRuleSearchConfig {
  urlTemplate: string // 支持 {keyword} 占位符
  method?: 'GET' | 'POST'
  bodyTemplate?: string
  itemSelector: string
  titleSelector?: string
  titleAttr?: string
  urlSelector?: string
  urlAttr?: string
  coverSelector?: string
  coverAttr?: string
}

export interface AnimeRuleDetailConfig {
  channelSelector?: string
  channelNameSelector?: string
  episodeSelector: string
  episodeTitleSelector?: string
  episodeUrlSelector?: string
  episodeUrlAttr?: string
}

export interface AnimeRulePlayConfig {
  mode?: 'sniff' | 'direct' | 'selector'
  videoSelector?: string
  videoAttr?: string
  regex?: string
  referer?: string
  userAgent?: string
}

export interface AnimeSourceRule {
  id: string
  name: string
  baseUrl: string
  tier?: number
  iconUrl?: string
  headers?: Record<string, string>
  search: AnimeRuleSearchConfig
  detail?: AnimeRuleDetailConfig
  play?: AnimeRulePlayConfig
}

export interface AnimeSourcePref {
  sourceId: string
  enabled: boolean
  customTier: number | null
}

export interface AnimeResolvedSource {
  rule: AnimeSourceRule
  subscriptionId: string
  subscriptionName: string
  enabled: boolean
  defaultTier: number
  customTier: number | null
  effectiveTier: number
}

export interface AnimeSubscriptionRecord {
  id: string
  name: string
  url: string
  enabled: boolean
  updatedAt: number
  sourceCount: number
  sources: AnimeResolvedSource[]
}

export interface AddSubscriptionInput {
  name?: string
  url: string
  rawJsonOverride?: string // 允许本地直接粘贴或导入 JSON 规则
}

// ---------------- 追番检索、分集与视频流嗅探 ----------------

export interface AnimeSourceSearchItem {
  sourceId: string
  sourceName: string
  tier: number
  title: string
  pageUrl: string
  coverUrl: string | null
}

export interface AnimeSourceSearchError {
  sourceId: string
  sourceName: string
  message: string
}

export interface AnimeMultiSourceSearchResult {
  items: AnimeSourceSearchItem[]
  errors: AnimeSourceSearchError[]
}

export interface AnimeSourceEpisode {
  title: string
  url: string
  sortGuess: number | null
}

export interface AnimeSourceChannel {
  name: string
  episodes: AnimeSourceEpisode[]
}

export interface AnimeSourceDetailResult {
  sourceId: string
  pageUrl: string
  channels: AnimeSourceChannel[]
}

export interface StreamHeaders {
  referer?: string
  userAgent?: string
  cookie?: string
  extra?: Record<string, string>
}

export interface SniffedStreamResult {
  url: string
  contentType?: string
  headers: StreamHeaders
  isHls: boolean
}

// ---------------- 弹弹play 弹幕 ----------------

export type DanmakuMode = 'scroll' | 'top' | 'bottom'

export interface DanmakuItem {
  time: number
  mode: DanmakuMode
  color: string
  text: string
}

export interface DandanEpisodeMatch {
  animeId: number
  animeTitle: string
  episodeId: number
  episodeTitle: string
  typeDescription?: string
}

export interface DanmakuFetchResult {
  episodeId: number
  count: number
  items: DanmakuItem[]
  fromCache: boolean
}

export interface DanmakuCacheStats {
  cacheRoot: string
  totalBytes: number
  entryCount: number
}

// ---------------- 播放历史与混合播放器 ----------------

export interface AnimeWatchHistoryRecord {
  bangumiSubjectId: number
  episodeId: number
  episodeSort: number | null
  lastSourceId: string | null
  lastChannel: string | null
  positionSec: number
  durationSec: number
  completed: boolean
  syncedToBgm: boolean
  updatedAt: number
}

export interface SaveWatchProgressInput {
  bangumiSubjectId: number
  episodeId: number
  episodeSort?: number | null
  lastSourceId?: string | null
  lastChannel?: string | null
  positionSec: number
  durationSec: number
}

export interface SaveWatchProgressResult {
  history: AnimeWatchHistoryRecord
  autoSyncedToBgm: boolean
  syncError?: string
}

export interface AnimeSubjectWatchSummary {
  bangumiSubjectId: number
  watchedEpisodeCount: number
  latestEpisodeId: number
  latestEpisodeSort: number | null
  latestPositionSec: number
  latestDurationSec: number
  latestUpdatedAt: number
}

export interface PlayerPlaylistItem {
  id: string
  title: string
  episodeTitle?: string
  url?: string
  localFilePath?: string
  isHls?: boolean
  headers?: StreamHeaders
  bangumiSubjectId?: number
  episodeId?: number
  episodeSort?: number
  sourceId?: string
  sourcePageUrl?: string
  channelName?: string
  btFileIndex?: number
  /** 标记该剧集为在线字幕组片源，切集时按偏好自动选源开播 */
  btAutoResolve?: boolean
  /** 是否已在 Bangumi 标记看过 */
  watched?: boolean
  /** 历史观看位置（秒） */
  savedPositionSec?: number
  /** 历史总时长（秒） */
  savedDurationSec?: number
}

export interface PlayerBtSourceContext {
  keyword: string
  altKeyword?: string
  subjectId?: number
  preferredSubgroup?: string | null
  preferredResolution?: string | null
  preferredSubtitleLang?: string | null
  preferredFormatHint?: 'mp4' | 'mkv' | 'unknown'
  /** 已拉取到的同番剧片源缓存，用于选集时免重搜直接匹配 */
  cachedItems?: BtResourceItem[]
}

export interface PlayerMediaTarget {
  title: string
  episodeTitle?: string
  url: string
  localFilePath?: string
  isHls?: boolean
  headers?: StreamHeaders
  bangumiSubjectId?: number
  episodeId?: number
  episodeSort?: number
  sourceId?: string
  channelName?: string
  startPositionSec?: number
  btSessionId?: string
  btMagnetUrl?: string | null
  btCacheDir?: string | null
  btFileName?: string | null
  subjectCoverUrl?: string | null
  playlist?: PlayerPlaylistItem[]
  activePlaylistIndex?: number
  btSourceContext?: PlayerBtSourceContext
}

// ---------------- 内置公开字幕组 BT/RSS 源与边下边播 ----------------

export type BtSourceId = 'mikan' | 'dmhy' | 'acgrip' | 'nyaa'

export interface BtResourceItem {
  id: string
  sourceId: BtSourceId
  sourceName: string
  title: string
  magnetUrl: string | null
  torrentUrl: string | null
  pageUrl: string | null
  pubDate: string | null
  sizeBytes: number | null
  sizeText: string | null
  seeders: number | null
  leechers: number | null
  subgroup: string | null
  episodeSort: number | null
  isCollection: boolean
  resolution: string | null
  subtitleLang: string | null
  formatHint: 'mp4' | 'mkv' | 'unknown'
}

export interface BtSearchInput {
  keyword: string
  altKeyword?: string
  episodeSort?: number | null
  sources?: BtSourceId[]
}

export interface BtSourceError {
  sourceId: BtSourceId
  sourceName: string
  message: string
}

export interface BtSearchResult {
  items: BtResourceItem[]
  errors: BtSourceError[]
}

export interface BtStreamFileInfo {
  index: number
  name: string
  path: string
  length: number
  isVideo: boolean
  episodeGuess: number | null
}

export interface BtStreamStartInput {
  magnetOrTorrentUrl: string
  title: string
  preferredEpisodeSort?: number | null
  fileIndex?: number
}

export interface BtStreamStartResult {
  sessionId: string
  streamUrl: string
  fileName: string
  fileIndex: number
  fileSize: number
  files: BtStreamFileInfo[]
  cacheDir: string
  magnetUrl: string | null
}

export type BtStreamState =
  | 'idle'
  | 'fetching_metadata'
  | 'buffering'
  | 'streaming'
  | 'ready'
  | 'error'

export interface BtStreamStatus {
  active: boolean
  sessionId: string | null
  state: BtStreamState
  fileName: string | null
  fileIndex: number
  fileSize: number
  downloadedBytes: number
  downloadSpeedBytesPerSec: number
  uploadSpeedBytesPerSec: number
  peers: number
  progress: number
  cacheDir: string | null
  magnetUrl: string | null
  files: BtStreamFileInfo[]
  error?: string
}

export interface BtCacheStats {
  cacheRoot: string
  totalBytes: number
  entryCount: number
}

export type BtDownloadTaskState =
  | 'queued'
  | 'fetching_metadata'
  | 'downloading'
  | 'completed'
  | 'failed'
  | 'cancelled'

export interface BtDownloadEnqueueItem {
  subjectId: number
  subjectTitle: string
  episodeSorts: number[]
  episodeLabel: string
  title: string
  sourceName: string
  subgroup?: string | null
  torrentUrl?: string | null
  magnetUrl?: string | null
  saveDir?: string
}

export interface BtDownloadTask {
  id: string
  subjectId: number
  subjectTitle: string
  episodeSorts: number[]
  episodeLabel: string
  title: string
  sourceName: string
  subgroup: string | null
  saveDir: string
  fileNames: string[]
  state: BtDownloadTaskState
  progress: number
  downloadedBytes: number
  totalBytes: number
  downloadSpeedBytesPerSec: number
  peers: number
  error?: string
  createdAt: number
  updatedAt: number
}

export interface MpvLaunchInput {
  urlOrPath: string
  title: string
  startPositionSec?: number
  headers?: StreamHeaders
  bangumiSubjectId?: number
  episodeId?: number
  episodeSort?: number
  sourceId?: string
  channelName?: string
}

export interface MpvStatusEvent {
  running: boolean
  positionSec: number
  durationSec: number
  title?: string
  error?: string
  autoSyncedToBgm?: boolean
}

export interface PickedLocalVideo {
  filePath: string
  fileName: string
  playUrl: string
}
