import {
  integer,
  primaryKey,
  real,
  sqliteTable,
  text
} from 'drizzle-orm/sqlite-core'

// 1. Galgame 主表
export const games = sqliteTable('games', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  originalTitle: text('original_title'),
  customName: text('custom_name'),
  aliasesJson: text('aliases_json').notNull().default('[]'),
  exePath: text('exe_path').notNull(),
  workDir: text('work_dir'),
  monitorProcName: text('monitor_proc_name'),
  saveDir: text('save_dir'),
  coverPath: text('cover_path'),
  bgPath: text('bg_path'),
  description: text('description'),
  developer: text('developer'),
  releaseDate: text('release_date'),
  tagsJson: text('tags_json').notNull().default('[]'),
  playStatus: text('play_status').notNull().default('unplayed'),
  isNsfw: integer('is_nsfw').notNull().default(0),
  totalPlaytimeSec: integer('total_playtime_sec').notNull().default(0),
  lastPlayedAt: integer('last_played_at'),
  launchConfigJson: text('launch_config_json').notNull().default('{}'),
  bangumiId: integer('bangumi_id'),
  vndbId: text('vndb_id'),
  ymgalId: integer('ymgal_id'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull()
})

// 2. Galgame 分组与关联表
export const gameGroups = sqliteTable('game_groups', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  sortOrder: integer('sort_order').notNull().default(0)
})

export const gameGroupItems = sqliteTable(
  'game_group_items',
  {
    groupId: text('group_id')
      .notNull()
      .references(() => gameGroups.id, { onDelete: 'cascade' }),
    gameId: text('game_id')
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    sortOrder: integer('sort_order').notNull().default(0)
  },
  (table) => [primaryKey({ columns: [table.groupId, table.gameId] })]
)

// 3. Galgame 游玩时长记录表
export const gameSessions = sqliteTable('game_sessions', {
  id: text('id').primaryKey(),
  gameId: text('game_id')
    .notNull()
    .references(() => games.id, { onDelete: 'cascade' }),
  startedAt: integer('started_at').notNull(),
  endedAt: integer('ended_at').notNull(),
  durationSec: integer('duration_sec').notNull()
})

// 4. Galgame 存档快照表
export const gameBackups = sqliteTable('game_backups', {
  id: text('id').primaryKey(),
  gameId: text('game_id')
    .notNull()
    .references(() => games.id, { onDelete: 'cascade' }),
  zipPath: text('zip_path').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  note: text('note'),
  isAuto: integer('is_auto').notNull().default(0),
  createdAt: integer('created_at').notNull()
})

// 5. 追番外部规则订阅表
export const animeSubscriptions = sqliteTable('anime_subscriptions', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  url: text('url').notNull(),
  rawJson: text('raw_json').notNull(),
  enabled: integer('enabled').notNull().default(1),
  updatedAt: integer('updated_at').notNull()
})

// 6. 单数据源本地偏好覆盖表（按规则唯一 id 绑定，热更新不丢配置）
export const animeSourcePrefs = sqliteTable('anime_source_prefs', {
  sourceId: text('source_id').primaryKey(),
  enabled: integer('enabled').notNull().default(1),
  customTier: integer('custom_tier')
})

// 7. 追番本地断点与播放历史表
export const animeWatchHistory = sqliteTable(
  'anime_watch_history',
  {
    bangumiSubjectId: integer('bangumi_subject_id').notNull(),
    episodeId: integer('episode_id').notNull(),
    episodeSort: real('episode_sort'),
    lastSourceId: text('last_source_id'),
    lastChannel: text('last_channel'),
    positionSec: real('position_sec').notNull().default(0),
    durationSec: real('duration_sec').notNull().default(0),
    watchedSec: real('watched_sec'),
    watchedAt: integer('watched_at'),
    watchedByDay: text('watched_by_day', { mode: 'json' }).$type<Record<string, number>>(),
    completedAt: integer('completed_at'),
    syncedToBgm: integer('synced_to_bgm').notNull().default(0),
    updatedAt: integer('updated_at').notNull()
  },
  (table) => [primaryKey({ columns: [table.bangumiSubjectId, table.episodeId] })]
)

// 8. 全局配置与主题 KV 表
export const appSettings = sqliteTable('app_settings', {
  key: text('key').primaryKey(),
  valueJson: text('value_json').notNull()
})
