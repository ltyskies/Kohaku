import { app } from 'electron'
import { copyFileSync, existsSync, mkdirSync, openSync, readSync, closeSync, unlinkSync } from 'fs'
import { dirname, join } from 'path'
import Database from 'better-sqlite3'
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import * as schema from './schema'

let sqliteInstance: Database.Database | null = null
let dbInstance: BetterSQLite3Database<typeof schema> | null = null
let resolvedDbPath = ''

const BOOTSTRAP_SQL = `
CREATE TABLE IF NOT EXISTS games (
  id                 TEXT PRIMARY KEY,
  title              TEXT NOT NULL,
  original_title     TEXT,
  custom_name        TEXT,
  aliases_json       TEXT NOT NULL DEFAULT '[]',
  exe_path           TEXT NOT NULL,
  work_dir           TEXT,
  monitor_proc_name  TEXT,
  save_dir           TEXT,
  cover_path         TEXT,
  bg_path            TEXT,
  description        TEXT,
  developer          TEXT,
  release_date       TEXT,
  tags_json          TEXT NOT NULL DEFAULT '[]',
  play_status        TEXT NOT NULL DEFAULT 'unplayed',
  is_nsfw            INTEGER NOT NULL DEFAULT 0,
  total_playtime_sec INTEGER NOT NULL DEFAULT 0,
  last_played_at     INTEGER,
  launch_config_json TEXT NOT NULL DEFAULT '{}',
  bangumi_id         INTEGER,
  vndb_id            TEXT,
  ymgal_id           INTEGER,
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS game_groups (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS game_group_items (
  group_id   TEXT NOT NULL REFERENCES game_groups(id) ON DELETE CASCADE,
  game_id    TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (group_id, game_id)
);

CREATE TABLE IF NOT EXISTS game_sessions (
  id           TEXT PRIMARY KEY,
  game_id      TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  started_at   INTEGER NOT NULL,
  ended_at     INTEGER NOT NULL,
  duration_sec INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS game_backups (
  id         TEXT PRIMARY KEY,
  game_id    TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  zip_path   TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  note       TEXT,
  is_auto    INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS anime_subscriptions (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  url        TEXT NOT NULL,
  raw_json   TEXT NOT NULL,
  enabled    INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS anime_source_prefs (
  source_id   TEXT PRIMARY KEY,
  enabled     INTEGER NOT NULL DEFAULT 1,
  custom_tier INTEGER
);

CREATE TABLE IF NOT EXISTS anime_watch_history (
  bangumi_subject_id INTEGER NOT NULL,
  episode_id         INTEGER NOT NULL,
  episode_sort       REAL,
  last_source_id     TEXT,
  last_channel       TEXT,
  position_sec       REAL NOT NULL DEFAULT 0,
  duration_sec       REAL NOT NULL DEFAULT 0,
  synced_to_bgm      INTEGER NOT NULL DEFAULT 0,
  updated_at         INTEGER NOT NULL,
  PRIMARY KEY (bangumi_subject_id, episode_id)
);

CREATE TABLE IF NOT EXISTS app_settings (
  key        TEXT PRIMARY KEY,
  value_json TEXT NOT NULL
);
`

export function initDatabase(): BetterSQLite3Database<typeof schema> {
  if (dbInstance) return dbInstance

  resolvedDbPath = join(app.getPath('userData'), 'data', 'app.db')
  mkdirSync(dirname(resolvedDbPath), { recursive: true })

  const sqlite = new Database(resolvedDbPath)
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('foreign_keys = ON')
  sqlite.exec(BOOTSTRAP_SQL)

  sqliteInstance = sqlite
  dbInstance = drizzle(sqlite, { schema })
  return dbInstance
}

export function getDb(): BetterSQLite3Database<typeof schema> {
  if (!dbInstance) {
    return initDatabase()
  }
  return dbInstance
}

export function getSqlite(): Database.Database {
  if (!sqliteInstance) {
    initDatabase()
  }
  return sqliteInstance!
}

export function getDbPath(): string {
  if (!resolvedDbPath) {
    resolvedDbPath = join(app.getPath('userData'), 'data', 'app.db')
  }
  return resolvedDbPath
}

export async function backupDatabase(destinationPath: string): Promise<void> {
  const sqlite = getSqlite()
  await sqlite.backup(destinationPath)
}

export async function restoreDatabase(sourcePath: string): Promise<{ autoBackupPath: string }> {
  if (!existsSync(sourcePath)) {
    throw new Error('所选备份文件不存在')
  }

  // 校验 SQLite 文件头（前 16 字节为 "SQLite format 3\0"）
  const headerBuf = Buffer.alloc(16)
  const fd = openSync(sourcePath, 'r')
  try {
    readSync(fd, headerBuf, 0, 16, 0)
  } finally {
    closeSync(fd)
  }
  if (headerBuf.toString('utf8', 0, 15) !== 'SQLite format 3') {
    throw new Error('所选文件不是有效的 SQLite 数据库文件')
  }

  const dbPath = getDbPath()
  const autoBackupDir = join(dirname(dbPath), 'backups')
  mkdirSync(autoBackupDir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const autoBackupPath = join(autoBackupDir, `auto-before-restore-${stamp}.db`)

  // 恢复前强制先自动备份当前数据库
  await backupDatabase(autoBackupPath)

  // 关闭当前连接并清理 WAL / SHM
  closeDatabase()
  for (const suffix of ['-wal', '-shm']) {
    const walPath = `${dbPath}${suffix}`
    if (existsSync(walPath)) {
      try {
        unlinkSync(walPath)
      } catch {
        // ignore
      }
    }
  }

  copyFileSync(sourcePath, dbPath)
  initDatabase()
  return { autoBackupPath }
}

export function closeDatabase(): void {
  if (sqliteInstance) {
    sqliteInstance.close()
    sqliteInstance = null
    dbInstance = null
  }
}
