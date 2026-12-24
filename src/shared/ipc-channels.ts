export const IPC_CHANNELS = {
  // 应用与窗口控制
  APP_GET_INFO: 'app:get-info',
  WINDOW_MINIMIZE: 'window:minimize',
  WINDOW_MAXIMIZE_TOGGLE: 'window:maximize-toggle',
  WINDOW_CLOSE: 'window:close',
  WINDOW_IS_MAXIMIZED: 'window:is-maximized',
  WINDOW_MAXIMIZED_CHANGED: 'window:maximized-changed',

  // 系统对话框与外部打开
  DIALOG_PICK_FILE: 'dialog:pick-file',
  DIALOG_PICK_DIRECTORY: 'dialog:pick-directory',
  SHELL_OPEN_EXTERNAL: 'shell:open-external',
  SHELL_OPEN_PATH: 'shell:open-path',

  // 设置与主题
  SETTINGS_GET_BUNDLE: 'settings:get-bundle',
  SETTINGS_UPDATE_SECTION: 'settings:update-section',
  SETTINGS_EXPORT_THEME: 'settings:export-theme',
  SETTINGS_IMPORT_THEME: 'settings:import-theme',

  // 敏感凭证（Electron safeStorage 加密）
  SECRET_SET: 'secret:set',
  SECRET_DELETE: 'secret:delete',
  SECRET_GET_STATUS: 'secret:get-status',

  // 本地资源管理（壁纸/封面导入 -> local-asset://）
  ASSET_IMPORT_WALLPAPER: 'asset:import-wallpaper',

  // 数据库维护
  DB_BACKUP: 'db:backup',
  DB_RESTORE: 'db:restore',

  // Galgame 库与分组
  GAL_LIST_GAMES: 'gal:list-games',
  GAL_GET_GAME: 'gal:get-game',
  GAL_INSPECT_IMPORT: 'gal:inspect-import',
  GAL_CREATE_GAME: 'gal:create-game',
  GAL_UPDATE_GAME: 'gal:update-game',
  GAL_DELETE_GAME: 'gal:delete-game',
  GAL_PICK_IMAGE: 'gal:pick-image',

  GAL_LIST_GROUPS: 'gal:list-groups',
  GAL_CREATE_GROUP: 'gal:create-group',
  GAL_RENAME_GROUP: 'gal:rename-group',
  GAL_DELETE_GROUP: 'gal:delete-group',
  GAL_SET_GAME_GROUPS: 'gal:set-game-groups',

  // Galgame 多源元数据搜索
  GAL_SCRAPE_SEARCH: 'gal:scrape-search',
  GAL_APPLY_METADATA: 'gal:apply-metadata',

  // Galgame 启动与时长监控
  GAL_LAUNCH_GAME: 'gal:launch-game',
  GAL_GET_RUNNING: 'gal:get-running',
  GAL_LIST_SESSIONS: 'gal:list-sessions',
  GAL_RUNNING_CHANGED: 'gal:running-changed',
  GAL_SESSION_RECORDED: 'gal:session-recorded',

  // Galgame 存档快照备份与恢复
  GAL_RESOLVE_SAVE_DIR: 'gal:resolve-save-dir',
  GAL_LIST_BACKUPS: 'gal:list-backups',
  GAL_CREATE_BACKUP: 'gal:create-backup',
  GAL_RESTORE_BACKUP: 'gal:restore-backup',
  GAL_DELETE_BACKUP: 'gal:delete-backup',

  // Bangumi 追番与进度同步
  ANIME_BGM_LOGIN_WINDOW: 'anime:bgm-login-window',
  ANIME_BGM_GET_ME: 'anime:bgm-get-me',
  ANIME_BGM_LOGOUT: 'anime:bgm-logout',
  ANIME_BGM_COLLECTIONS: 'anime:bgm-collections',
  ANIME_BGM_SEARCH: 'anime:bgm-search',
  ANIME_BGM_SUBJECT_DETAIL: 'anime:bgm-subject-detail',
  ANIME_BGM_UPDATE_EPISODE: 'anime:bgm-update-episode',
  ANIME_BGM_UPDATE_COLLECTION: 'anime:bgm-update-collection',

  // 追番外部规则订阅与数据源偏好
  ANIME_SUB_LIST: 'anime:sub-list',
  ANIME_SUB_ADD: 'anime:sub-add',
  ANIME_SUB_REFRESH: 'anime:sub-refresh',
  ANIME_SUB_TOGGLE: 'anime:sub-toggle',
  ANIME_SUB_DELETE: 'anime:sub-delete',
  ANIME_SOURCE_UPDATE_PREF: 'anime:source-update-pref',

  // 追番检索、解析与视频流嗅探
  ANIME_SEARCH_SOURCES: 'anime:search-sources',
  ANIME_FETCH_SOURCE_DETAIL: 'anime:fetch-source-detail',
  ANIME_RESOLVE_STREAM: 'anime:resolve-stream',
  ANIME_CANCEL_SNIFF: 'anime:cancel-sniff',

  // 内置公开字幕组 BT/RSS 源与内置 BT 边下边播
  ANIME_BT_SEARCH: 'anime:bt-search',
  ANIME_BT_START_STREAM: 'anime:bt-start-stream',
  ANIME_BT_SELECT_FILE: 'anime:bt-select-file',
  ANIME_BT_STOP_STREAM: 'anime:bt-stop-stream',
  ANIME_BT_GET_STATUS: 'anime:bt-get-status',
  ANIME_BT_CLEAR_CACHE: 'anime:bt-clear-cache',
  ANIME_BT_CACHE_STATS: 'anime:bt-cache-stats',
  ANIME_BT_STATUS_CHANGED: 'anime:bt-status-changed',

  // 内置 BT 批量下载任务管理
  ANIME_BT_DOWNLOAD_ENQUEUE: 'anime:bt-download-enqueue',
  ANIME_BT_DOWNLOAD_LIST: 'anime:bt-download-list',
  ANIME_BT_DOWNLOAD_CANCEL: 'anime:bt-download-cancel',
  ANIME_BT_DOWNLOAD_RETRY: 'anime:bt-download-retry',
  ANIME_BT_DOWNLOAD_REMOVE: 'anime:bt-download-remove',
  ANIME_BT_DOWNLOAD_CLEAR_FINISHED: 'anime:bt-download-clear-finished',
  ANIME_BT_DOWNLOAD_DEFAULT_DIR: 'anime:bt-download-default-dir',
  ANIME_BT_DOWNLOADS_CHANGED: 'anime:bt-downloads-changed',

  // 播放器防盗链 Header 代理、弹幕、历史与外部 MPV
  PLAYER_SET_STREAM_HEADERS: 'player:set-stream-headers',
  PLAYER_CLEAR_STREAM_HEADERS: 'player:clear-stream-headers',
  PLAYER_SEARCH_DANMAKU: 'player:search-danmaku',
  PLAYER_GET_DANMAKU: 'player:get-danmaku',
  PLAYER_DANMAKU_CACHE_STATS: 'player:danmaku-cache-stats',
  PLAYER_DANMAKU_CLEAR_CACHE: 'player:danmaku-clear-cache',
  PLAYER_LIST_HISTORY: 'player:list-history',
  PLAYER_LIST_WATCH_SUMMARIES: 'player:list-watch-summaries',
  PLAYER_SAVE_PROGRESS: 'player:save-progress',
  PLAYER_LAUNCH_MPV: 'player:launch-mpv',
  PLAYER_STOP_MPV: 'player:stop-mpv',
  PLAYER_GET_MPV_STATUS: 'player:get-mpv-status',
  PLAYER_MPV_STATUS_CHANGED: 'player:mpv-status-changed',
  PLAYER_PICK_LOCAL_VIDEO: 'player:pick-local-video',

  // 统一仪表盘与统计
  DASHBOARD_GET_SUMMARY: 'dashboard:get-summary',

  // 本地 / WebDAV / Jellyfin 私有媒体源
  MEDIA_LIST_SOURCES: 'media:list-sources',
  MEDIA_ADD_SOURCE: 'media:add-source',
  MEDIA_DELETE_SOURCE: 'media:delete-source',
  MEDIA_BROWSE_SOURCE: 'media:browse-source',

  // 历史数据迁移 (WhiteCloud / Playnite / 通用 JSON)
  MIGRATION_PICK_AND_PREVIEW: 'migration:pick-and-preview',
  MIGRATION_COMMIT_IMPORT: 'migration:commit-import'
} as const

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS]
