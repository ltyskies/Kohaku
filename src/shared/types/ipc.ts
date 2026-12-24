import type {
  AddSubscriptionInput,
  AnimeMultiSourceSearchResult,
  AnimeSourceDetailResult,
  AnimeSourcePref,
  AnimeSubscriptionRecord,
  AnimeSubjectWatchSummary,
  AnimeWatchHistoryRecord,
  BgmAnimeSubject,
  BgmCollectionItem,
  BgmCollectionType,
  BgmEpisodeStatus,
  BgmLoginResult,
  BgmSubjectDetail,
  BgmUserProfile,
  BtCacheStats,
  BtDownloadEnqueueItem,
  BtDownloadTask,
  BtSearchInput,
  BtSearchResult,
  BtStreamStartInput,
  BtStreamStartResult,
  BtStreamStatus,
  DanmakuCacheStats,
  DanmakuFetchResult,
  DandanEpisodeMatch,
  MpvLaunchInput,
  MpvStatusEvent,
  PickedLocalVideo,
  SaveWatchProgressInput,
  SaveWatchProgressResult,
  SniffedStreamResult,
  StreamHeaders
} from './anime'
import type {
  ApplyMetadataInput,
  GameBackup,
  GameCreateInput,
  GameGroup,
  GameRecord,
  GameSession,
  GameUpdateInput,
  InspectImportResult,
  MetadataSearchResult,
  MetadataSource,
  RestoreBackupResult,
  RunningGameState,
  SaveDirCheckResult
} from './galgame'
import type {
  AddMediaSourceInput,
  DashboardSummary,
  DbRestoreResult,
  MediaBrowseResult,
  MediaSourceConfig,
  MigrationFormat,
  MigrationImportInput,
  MigrationImportResult,
  MigrationPreviewResult
} from './phase4'
import type {
  AppSettingsBundle,
  SecretKey,
  SecretStatusMap,
  SettingsSectionKey
} from './settings'
import type { ThemePreset } from './theme'

export interface AppInfo {
  name: string
  version: string
  electronVersion: string
  chromeVersion: string
  nodeVersion: string
  platform: string
  userDataPath: string
  dbPath: string
  safeStorageAvailable: boolean
}

export interface FileFilter {
  name: string
  extensions: string[]
}

export interface PickFileOptions {
  title?: string
  defaultPath?: string
  filters?: FileFilter[]
}

export interface PickDirectoryOptions {
  title?: string
  defaultPath?: string
}

export interface BackupResult {
  canceled: boolean
  filePath?: string
  sizeBytes?: number
}

export interface ThemeImportResult {
  canceled: boolean
  preset?: ThemePreset
  error?: string
}

export interface ThemeExportResult {
  canceled: boolean
  filePath?: string
}

export interface WallpaperImportResult {
  canceled: boolean
  assetUrl?: string
  fileName?: string
}

export interface KohakuApi {
  app: {
    getInfo: () => Promise<AppInfo>
  }
  window: {
    minimize: () => Promise<void>
    toggleMaximize: () => Promise<boolean>
    close: () => Promise<void>
    isMaximized: () => Promise<boolean>
    onMaximizedChange: (callback: (maximized: boolean) => void) => () => void
  }
  dialog: {
    pickFile: (options?: PickFileOptions) => Promise<string | null>
    pickDirectory: (options?: PickDirectoryOptions) => Promise<string | null>
  }
  shell: {
    openExternal: (url: string) => Promise<void>
    openPath: (targetPath: string) => Promise<string>
  }
  settings: {
    getBundle: () => Promise<AppSettingsBundle>
    updateSection: <K extends SettingsSectionKey>(
      section: K,
      value: AppSettingsBundle[K]
    ) => Promise<AppSettingsBundle[K]>
    exportTheme: (preset: ThemePreset) => Promise<ThemeExportResult>
    importTheme: () => Promise<ThemeImportResult>
  }
  secrets: {
    set: (key: SecretKey, plainValue: string) => Promise<SecretStatusMap>
    delete: (key: SecretKey) => Promise<SecretStatusMap>
    getStatus: () => Promise<SecretStatusMap>
  }
  assets: {
    importWallpaper: () => Promise<WallpaperImportResult>
    getPathForFile: (file: File) => string
  }
  db: {
    backup: () => Promise<BackupResult>
    restore: () => Promise<DbRestoreResult>
  }
  galgame: {
    listGames: () => Promise<GameRecord[]>
    getGame: (gameId: string) => Promise<GameRecord | null>
    inspectImport: (targetPath: string) => Promise<InspectImportResult>
    createGame: (input: GameCreateInput) => Promise<GameRecord>
    updateGame: (gameId: string, patch: GameUpdateInput) => Promise<GameRecord>
    deleteGame: (gameId: string) => Promise<void>
    pickImage: (gameId: string, kind: 'cover' | 'bg') => Promise<GameRecord | null>

    listGroups: () => Promise<GameGroup[]>
    createGroup: (name: string) => Promise<GameGroup>
    renameGroup: (groupId: string, name: string) => Promise<GameGroup>
    deleteGroup: (groupId: string) => Promise<void>
    setGameGroups: (gameId: string, groupIds: string[]) => Promise<GameRecord>

    scrapeSearch: (
      keyword: string,
      sources?: MetadataSource[]
    ) => Promise<MetadataSearchResult>
    applyMetadata: (input: ApplyMetadataInput) => Promise<GameRecord>

    launchGame: (gameId: string) => Promise<RunningGameState>
    getRunning: () => Promise<RunningGameState[]>
    listSessions: (gameId: string) => Promise<GameSession[]>
    onRunningChanged: (callback: (running: RunningGameState[]) => void) => () => void
    onSessionRecorded: (callback: (session: GameSession) => void) => () => void

    resolveSaveDir: (rawPath: string) => Promise<SaveDirCheckResult>
    listBackups: (gameId: string) => Promise<GameBackup[]>
    createBackup: (gameId: string, note?: string) => Promise<GameBackup>
    restoreBackup: (gameId: string, backupId: string) => Promise<RestoreBackupResult>
    deleteBackup: (backupId: string) => Promise<void>
  }
  anime: {
    loginBgmWithWindow: () => Promise<BgmLoginResult>
    getBgmMe: () => Promise<BgmUserProfile | null>
    logoutBgm: () => Promise<void>
    getBgmCollections: (type?: BgmCollectionType) => Promise<BgmCollectionItem[]>
    searchBgmAnime: (keyword: string, limit?: number) => Promise<BgmAnimeSubject[]>
    getBgmSubjectDetail: (subjectId: number) => Promise<BgmSubjectDetail>
    updateBgmEpisodeStatus: (
      episodeId: number,
      status: BgmEpisodeStatus
    ) => Promise<void>
    updateBgmCollectionType: (
      subjectId: number,
      type: BgmCollectionType
    ) => Promise<void>

    listSubscriptions: () => Promise<AnimeSubscriptionRecord[]>
    addSubscription: (input: AddSubscriptionInput) => Promise<AnimeSubscriptionRecord>
    refreshSubscription: (subId: string) => Promise<AnimeSubscriptionRecord>
    toggleSubscription: (subId: string, enabled: boolean) => Promise<void>
    deleteSubscription: (subId: string) => Promise<void>
    updateSourcePref: (pref: AnimeSourcePref) => Promise<AnimeSourcePref>

    searchSources: (keyword: string) => Promise<AnimeMultiSourceSearchResult>
    fetchSourceDetail: (
      sourceId: string,
      pageUrl: string
    ) => Promise<AnimeSourceDetailResult>
    resolveStream: (
      sourceId: string,
      episodeUrl: string
    ) => Promise<SniffedStreamResult>
    cancelSniff: () => Promise<void>

    searchBtResources: (input: BtSearchInput) => Promise<BtSearchResult>
    startBtStream: (input: BtStreamStartInput) => Promise<BtStreamStartResult>
    selectBtStreamFile: (fileIndex: number) => Promise<BtStreamStartResult>
    stopBtStream: (removeCache?: boolean) => Promise<void>
    getBtStreamStatus: () => Promise<BtStreamStatus>
    getBtCacheStats: () => Promise<BtCacheStats>
    clearBtCache: () => Promise<{ cleared: boolean; freedBytes: number }>
    onBtStatusChanged: (callback: (status: BtStreamStatus) => void) => () => void

    enqueueBtDownloads: (items: BtDownloadEnqueueItem[]) => Promise<BtDownloadTask[]>
    listBtDownloads: () => Promise<BtDownloadTask[]>
    cancelBtDownload: (taskId: string) => Promise<void>
    retryBtDownload: (taskId: string) => Promise<void>
    removeBtDownload: (taskId: string) => Promise<void>
    clearFinishedBtDownloads: () => Promise<void>
    getDefaultDownloadDir: (subjectTitle?: string) => Promise<string>
    onBtDownloadsChanged: (callback: (tasks: BtDownloadTask[]) => void) => () => void
  }
  player: {
    setStreamHeaders: (streamUrl: string, headers: StreamHeaders) => Promise<void>
    clearStreamHeaders: () => Promise<void>
    searchDanmakuEpisodes: (
      animeName: string,
      episodeName?: string
    ) => Promise<DandanEpisodeMatch[]>
    getDanmakuComments: (
      episodeId: number,
      forceRefresh?: boolean
    ) => Promise<DanmakuFetchResult>
    getDanmakuCacheStats: () => Promise<DanmakuCacheStats>
    clearDanmakuCache: () => Promise<{ cleared: boolean; freedBytes: number }>
    listWatchHistory: (
      bangumiSubjectId?: number
    ) => Promise<AnimeWatchHistoryRecord[]>
    listWatchSummaries: () => Promise<AnimeSubjectWatchSummary[]>
    saveWatchProgress: (
      input: SaveWatchProgressInput
    ) => Promise<SaveWatchProgressResult>
    launchMpv: (input: MpvLaunchInput) => Promise<MpvStatusEvent>
    stopMpv: () => Promise<void>
    getMpvStatus: () => Promise<MpvStatusEvent>
    onMpvStatusChanged: (callback: (status: MpvStatusEvent) => void) => () => void
    pickLocalVideo: () => Promise<PickedLocalVideo | null>
  }
  dashboard: {
    getSummary: () => Promise<DashboardSummary>
  }
  media: {
    listSources: () => Promise<MediaSourceConfig[]>
    addSource: (input: AddMediaSourceInput) => Promise<MediaSourceConfig>
    deleteSource: (sourceId: string) => Promise<void>
    browseSource: (sourceId: string, pathOrId?: string) => Promise<MediaBrowseResult>
  }
  migration: {
    pickAndPreview: (format?: MigrationFormat) => Promise<MigrationPreviewResult>
    commitImport: (input: MigrationImportInput) => Promise<MigrationImportResult>
  }
}
