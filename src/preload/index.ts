import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { IPC_CHANNELS } from '@shared/ipc-channels'
import type {
  AddMediaSourceInput,
  AddSubscriptionInput,
  AnimeSourcePref,
  ApplyMetadataInput,
  AppSettingsBundle,
  BgmCollectionType,
  BtDownloadEnqueueItem,
  BtDownloadTask,
  BtSearchInput,
  BtStreamStartInput,
  BtStreamStatus,
  GameCreateInput,
  GameSession,
  GameUpdateInput,
  KohakuApi,
  MetadataSource,
  MigrationFormat,
  MigrationImportInput,
  MpvLaunchInput,
  MpvStatusEvent,
  PickDirectoryOptions,
  PickFileOptions,
  RunningGameState,
  SaveWatchProgressInput,
  SecretKey,
  SettingsSectionKey,
  StreamHeaders,
  ThemePreset
} from '@shared/types'

const api: KohakuApi = {
  app: {
    getInfo: () => ipcRenderer.invoke(IPC_CHANNELS.APP_GET_INFO)
  },
  window: {
    minimize: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_MINIMIZE),
    toggleMaximize: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_MAXIMIZE_TOGGLE),
    close: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_CLOSE),
    isMaximized: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_IS_MAXIMIZED),
    onMaximizedChange: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, maximized: boolean) => {
        callback(maximized)
      }
      ipcRenderer.on(IPC_CHANNELS.WINDOW_MAXIMIZED_CHANGED, listener)
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.WINDOW_MAXIMIZED_CHANGED, listener)
      }
    }
  },
  dialog: {
    pickFile: (options?: PickFileOptions) =>
      ipcRenderer.invoke(IPC_CHANNELS.DIALOG_PICK_FILE, options),
    pickDirectory: (options?: PickDirectoryOptions) =>
      ipcRenderer.invoke(IPC_CHANNELS.DIALOG_PICK_DIRECTORY, options)
  },
  shell: {
    openExternal: (url: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.SHELL_OPEN_EXTERNAL, url),
    openPath: (targetPath: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.SHELL_OPEN_PATH, targetPath)
  },
  settings: {
    getBundle: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_GET_BUNDLE),
    updateSection: <K extends SettingsSectionKey>(
      section: K,
      value: AppSettingsBundle[K]
    ) => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_UPDATE_SECTION, section, value),
    exportTheme: (preset: ThemePreset) =>
      ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_EXPORT_THEME, preset),
    importTheme: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_IMPORT_THEME)
  },
  secrets: {
    set: (key: SecretKey, plainValue: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.SECRET_SET, key, plainValue),
    delete: (key: SecretKey) => ipcRenderer.invoke(IPC_CHANNELS.SECRET_DELETE, key),
    getStatus: () => ipcRenderer.invoke(IPC_CHANNELS.SECRET_GET_STATUS)
  },
  assets: {
    importWallpaper: () => ipcRenderer.invoke(IPC_CHANNELS.ASSET_IMPORT_WALLPAPER),
    getPathForFile: (file: File) => webUtils.getPathForFile(file)
  },
  db: {
    backup: () => ipcRenderer.invoke(IPC_CHANNELS.DB_BACKUP),
    restore: () => ipcRenderer.invoke(IPC_CHANNELS.DB_RESTORE)
  },
  galgame: {
    listGames: () => ipcRenderer.invoke(IPC_CHANNELS.GAL_LIST_GAMES),
    inspectImport: (targetPath: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.GAL_INSPECT_IMPORT, targetPath),
    createGame: (input: GameCreateInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.GAL_CREATE_GAME, input),
    updateGame: (gameId: string, patch: GameUpdateInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.GAL_UPDATE_GAME, gameId, patch),
    deleteGame: (gameId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.GAL_DELETE_GAME, gameId),
    pickImage: (gameId: string, kind: 'cover' | 'bg') =>
      ipcRenderer.invoke(IPC_CHANNELS.GAL_PICK_IMAGE, gameId, kind),

    listGroups: () => ipcRenderer.invoke(IPC_CHANNELS.GAL_LIST_GROUPS),
    createGroup: (name: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.GAL_CREATE_GROUP, name),
    deleteGroup: (groupId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.GAL_DELETE_GROUP, groupId),
    setGameGroups: (gameId: string, groupIds: string[]) =>
      ipcRenderer.invoke(IPC_CHANNELS.GAL_SET_GAME_GROUPS, gameId, groupIds),

    scrapeSearch: (keyword: string, sources?: MetadataSource[]) =>
      ipcRenderer.invoke(IPC_CHANNELS.GAL_SCRAPE_SEARCH, keyword, sources),
    applyMetadata: (input: ApplyMetadataInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.GAL_APPLY_METADATA, input),

    launchGame: (gameId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.GAL_LAUNCH_GAME, gameId),
    onEarlyExit: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, title: string) => callback(title)
      ipcRenderer.on(IPC_CHANNELS.GAL_EARLY_EXIT, listener)
      return () => ipcRenderer.removeListener(IPC_CHANNELS.GAL_EARLY_EXIT, listener)
    },
    getRunning: () => ipcRenderer.invoke(IPC_CHANNELS.GAL_GET_RUNNING),
    listSessions: (gameId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.GAL_LIST_SESSIONS, gameId),
    onRunningChanged: (callback) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        running: RunningGameState[]
      ) => callback(running)
      ipcRenderer.on(IPC_CHANNELS.GAL_RUNNING_CHANGED, listener)
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.GAL_RUNNING_CHANGED, listener)
      }
    },
    onSessionRecorded: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, session: GameSession) =>
        callback(session)
      ipcRenderer.on(IPC_CHANNELS.GAL_SESSION_RECORDED, listener)
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.GAL_SESSION_RECORDED, listener)
      }
    },

    resolveSaveDir: (rawPath: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.GAL_RESOLVE_SAVE_DIR, rawPath),
    listBackups: (gameId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.GAL_LIST_BACKUPS, gameId),
    createBackup: (gameId: string, note?: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.GAL_CREATE_BACKUP, gameId, note),
    previewRestore: (gameId, backupId) =>
      ipcRenderer.invoke(IPC_CHANNELS.GAL_PREVIEW_RESTORE, gameId, backupId),
    restoreBackup: (gameId, plan) =>
      ipcRenderer.invoke(IPC_CHANNELS.GAL_RESTORE_BACKUP, gameId, plan),
    deleteBackup: (backupId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.GAL_DELETE_BACKUP, backupId)
  },
  anime: {
    loginBgmWithWindow: () => ipcRenderer.invoke(IPC_CHANNELS.ANIME_BGM_LOGIN_WINDOW),
    getBgmMe: () => ipcRenderer.invoke(IPC_CHANNELS.ANIME_BGM_GET_ME),
    logoutBgm: () => ipcRenderer.invoke(IPC_CHANNELS.ANIME_BGM_LOGOUT),
    getBgmCollections: (type?: BgmCollectionType) =>
      ipcRenderer.invoke(IPC_CHANNELS.ANIME_BGM_COLLECTIONS, type),
    searchBgmAnime: (keyword: string, limit?: number) =>
      ipcRenderer.invoke(IPC_CHANNELS.ANIME_BGM_SEARCH, keyword, limit),
    getBgmSubjectDetail: (subjectId: number) =>
      ipcRenderer.invoke(IPC_CHANNELS.ANIME_BGM_SUBJECT_DETAIL, subjectId),
    updateBgmCollectionType: (subjectId: number, type: BgmCollectionType) =>
      ipcRenderer.invoke(IPC_CHANNELS.ANIME_BGM_UPDATE_COLLECTION, subjectId, type),

    listSubscriptions: () => ipcRenderer.invoke(IPC_CHANNELS.ANIME_SUB_LIST),
    addSubscription: (input: AddSubscriptionInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.ANIME_SUB_ADD, input),
    refreshSubscription: (subId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.ANIME_SUB_REFRESH, subId),
    toggleSubscription: (subId: string, enabled: boolean) =>
      ipcRenderer.invoke(IPC_CHANNELS.ANIME_SUB_TOGGLE, subId, enabled),
    deleteSubscription: (subId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.ANIME_SUB_DELETE, subId),
    updateSourcePref: (pref: AnimeSourcePref) =>
      ipcRenderer.invoke(IPC_CHANNELS.ANIME_SOURCE_UPDATE_PREF, pref),

    searchSources: (keyword: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.ANIME_SEARCH_SOURCES, keyword),
    fetchSourceDetail: (sourceId: string, pageUrl: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.ANIME_FETCH_SOURCE_DETAIL, sourceId, pageUrl),
    resolveStream: (sourceId: string, episodeUrl: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.ANIME_RESOLVE_STREAM, sourceId, episodeUrl),
    cancelSniff: () => ipcRenderer.invoke(IPC_CHANNELS.ANIME_CANCEL_SNIFF),

    searchBtResources: (input: BtSearchInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.ANIME_BT_SEARCH, input),
    startBtStream: (input: BtStreamStartInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.ANIME_BT_START_STREAM, input),
    selectBtStreamFile: (fileIndex: number) =>
      ipcRenderer.invoke(IPC_CHANNELS.ANIME_BT_SELECT_FILE, fileIndex),
    stopBtStream: (removeCache?: boolean, sessionId?: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.ANIME_BT_STOP_STREAM, removeCache, sessionId),
    getBtStreamStatus: () => ipcRenderer.invoke(IPC_CHANNELS.ANIME_BT_GET_STATUS),
    getBtCacheStats: () => ipcRenderer.invoke(IPC_CHANNELS.ANIME_BT_CACHE_STATS),
    clearBtCache: () => ipcRenderer.invoke(IPC_CHANNELS.ANIME_BT_CLEAR_CACHE),
    onBtStatusChanged: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, status: BtStreamStatus) =>
        callback(status)
      ipcRenderer.on(IPC_CHANNELS.ANIME_BT_STATUS_CHANGED, listener)
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.ANIME_BT_STATUS_CHANGED, listener)
      }
    },

    enqueueBtDownloads: (items: BtDownloadEnqueueItem[]) =>
      ipcRenderer.invoke(IPC_CHANNELS.ANIME_BT_DOWNLOAD_ENQUEUE, items),
    listBtDownloads: () => ipcRenderer.invoke(IPC_CHANNELS.ANIME_BT_DOWNLOAD_LIST),
    cancelBtDownload: (taskId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.ANIME_BT_DOWNLOAD_CANCEL, taskId),
    retryBtDownload: (taskId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.ANIME_BT_DOWNLOAD_RETRY, taskId),
    removeBtDownload: (taskId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.ANIME_BT_DOWNLOAD_REMOVE, taskId),
    clearFinishedBtDownloads: () =>
      ipcRenderer.invoke(IPC_CHANNELS.ANIME_BT_DOWNLOAD_CLEAR_FINISHED),
    getDefaultDownloadDir: (subjectTitle?: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.ANIME_BT_DOWNLOAD_DEFAULT_DIR, subjectTitle),
    onBtDownloadsChanged: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, tasks: BtDownloadTask[]) =>
        callback(tasks)
      ipcRenderer.on(IPC_CHANNELS.ANIME_BT_DOWNLOADS_CHANGED, listener)
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.ANIME_BT_DOWNLOADS_CHANGED, listener)
      }
    }
  },
  player: {
    setStreamHeaders: (streamUrl: string, headers: StreamHeaders) =>
      ipcRenderer.invoke(IPC_CHANNELS.PLAYER_SET_STREAM_HEADERS, streamUrl, headers),
    clearStreamHeaders: () =>
      ipcRenderer.invoke(IPC_CHANNELS.PLAYER_CLEAR_STREAM_HEADERS),
    searchDanmakuEpisodes: (animeName: string, episodeName?: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.PLAYER_SEARCH_DANMAKU, animeName, episodeName),
    getDanmakuComments: (episodeId: number, forceRefresh?: boolean) =>
      ipcRenderer.invoke(IPC_CHANNELS.PLAYER_GET_DANMAKU, episodeId, forceRefresh),
    getDanmakuCacheStats: () =>
      ipcRenderer.invoke(IPC_CHANNELS.PLAYER_DANMAKU_CACHE_STATS),
    clearDanmakuCache: () =>
      ipcRenderer.invoke(IPC_CHANNELS.PLAYER_DANMAKU_CLEAR_CACHE),
    listWatchHistory: (bangumiSubjectId?: number) =>
      ipcRenderer.invoke(IPC_CHANNELS.PLAYER_LIST_HISTORY, bangumiSubjectId),
    listWatchSummaries: () =>
      ipcRenderer.invoke(IPC_CHANNELS.PLAYER_LIST_WATCH_SUMMARIES),
    saveWatchProgress: (input: SaveWatchProgressInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.PLAYER_SAVE_PROGRESS, input),
    launchMpv: (input: MpvLaunchInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.PLAYER_LAUNCH_MPV, input),
    stopMpv: (requestId) => ipcRenderer.invoke(IPC_CHANNELS.PLAYER_STOP_MPV, requestId),
    checkMpv: () => ipcRenderer.invoke(IPC_CHANNELS.PLAYER_CHECK_MPV),
    onMpvStatusChanged: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, status: MpvStatusEvent) =>
        callback(status)
      ipcRenderer.on(IPC_CHANNELS.PLAYER_MPV_STATUS_CHANGED, listener)
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.PLAYER_MPV_STATUS_CHANGED, listener)
      }
    },
    pickLocalVideo: () => ipcRenderer.invoke(IPC_CHANNELS.PLAYER_PICK_LOCAL_VIDEO)
  },
  dashboard: {
    getSummary: () => ipcRenderer.invoke(IPC_CHANNELS.DASHBOARD_GET_SUMMARY)
  },
  media: {
    listSources: () => ipcRenderer.invoke(IPC_CHANNELS.MEDIA_LIST_SOURCES),
    addSource: (input: AddMediaSourceInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.MEDIA_ADD_SOURCE, input),
    deleteSource: (sourceId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.MEDIA_DELETE_SOURCE, sourceId),
    browseSource: (sourceId: string, pathOrId?: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.MEDIA_BROWSE_SOURCE, sourceId, pathOrId)
  },
  migration: {
    pickAndPreview: (format?: MigrationFormat) =>
      ipcRenderer.invoke(IPC_CHANNELS.MIGRATION_PICK_AND_PREVIEW, format),
    commitImport: (input: MigrationImportInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.MIGRATION_COMMIT_IMPORT, input)
  }
}

contextBridge.exposeInMainWorld('api', api)
