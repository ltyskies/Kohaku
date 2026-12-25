import { app } from 'electron'
import { randomUUID } from 'crypto'
import { constants, copyFileSync, existsSync, mkdirSync, renameSync, rmSync } from 'fs'
import { dirname, join, resolve } from 'path'
import Database from 'better-sqlite3'
import { getTableColumns, getTableName } from 'drizzle-orm'
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import * as schema from './schema'

let sqliteInstance: Database.Database | null = null
let dbInstance: BetterSQLite3Database<typeof schema> | null = null
let resolvedDbPath = ''
let restoring = false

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
  watched_sec        REAL,
  watched_at         INTEGER,
  watched_by_day     TEXT,
  completed_at       INTEGER,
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
  try {
    sqlite.pragma('journal_mode = WAL')
    sqlite.pragma('foreign_keys = ON')
    sqlite.exec(BOOTSTRAP_SQL)
    ensureWatchProgress(sqlite)
    dbInstance = drizzle(sqlite, { schema })
    sqliteInstance = sqlite
    return dbInstance
  } catch (err) {
    sqlite.close()
    throw err
  }
}

function ensureWatchProgress(sqlite: Database.Database): void {
  // CREATE TABLE IF NOT EXISTS 不会更新旧库。启动和恢复备份都走这里。
  sqlite.transaction(() => {
    const columns = sqlite.pragma('table_info(anime_watch_history)') as { name: string }[]
    for (const [name, type] of [
      ['watched_sec', 'REAL'],
      ['watched_at', 'INTEGER'],
      ['watched_by_day', 'TEXT'],
      ['completed_at', 'INTEGER']
    ]) {
      if (!columns.some((column) => column.name === name)) {
        sqlite.exec(`ALTER TABLE anime_watch_history ADD COLUMN ${name} ${type}`)
      }
    }
  })()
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
  if (resolve(destinationPath).toLowerCase() === getDbPath().toLowerCase()) {
    throw new Error('不能将备份写入当前使用的数据库')
  }
  const sqlite = getSqlite()
  await sqlite.backup(destinationPath)
}

async function prepareRestore(sourcePath: string, staged: string): Promise<void> {
  // 使用 SQLite 的快照接口，包含尚未合并进主文件的 WAL 数据。
  const source = new Database(sourcePath, { readonly: true, fileMustExist: true })
  try {
    await source.backup(staged)
  } finally {
    source.close()
  }

  const candidate = new Database(staged)
  try {
    if (candidate.pragma('integrity_check', { simple: true }) !== 'ok') {
      throw new Error('数据库完整性检查失败')
    }
    // 只在副本中补旧版进度列。禁止通过建空表把其他 SQLite 文件当成备份。
    ensureWatchProgress(candidate)
    for (const table of Object.values(schema)) {
      const name = getTableName(table)
      const columns = candidate.pragma(`table_info(${name})`) as { name: string }[]
      const names = new Set(columns.map((column) => column.name))
      if (Object.values(getTableColumns(table)).some((column) => !names.has(column.name))) {
        throw new Error(`备份表 ${name} 缺失或不兼容`)
      }
    }
  } finally {
    candidate.close()
  }
}

export async function restoreDatabase(sourcePath: string): Promise<{ autoBackupPath: string }> {
  if (restoring) throw new Error('正在恢复数据库，请稍后重试')
  if (!existsSync(sourcePath)) throw new Error('所选备份文件不存在')
  const dbPath = getDbPath()
  if (resolve(sourcePath).toLowerCase() === dbPath.toLowerCase()) {
    throw new Error('请选择备份文件，不能恢复当前使用的数据库')
  }
  const autoBackupDir = join(dirname(dbPath), 'backups')
  mkdirSync(autoBackupDir, { recursive: true })
  const id = randomUUID()
  const staged = join(dirname(dbPath), `restore-${id}.db`)
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const autoBackupPath = join(autoBackupDir, `auto-before-restore-${stamp}-${id}.db`)
  restoring = true
  try {
    try {
      await prepareRestore(sourcePath, staged)
    } catch (cause) {
      throw new Error('无法读取备份，请选择完整且兼容的 Kohaku 数据库文件', { cause })
    }

    // 关闭到重新打开之间不让其他 IPC 写入。保留被占用的 WAL，拒绝强行覆盖。
    const sqlite = getSqlite()
    if (sqlite.pragma('wal_checkpoint(TRUNCATE)', { simple: true }) !== 0) {
      throw new Error('当前数据库被占用，请稍后重试')
    }
    closeDatabase()
    try {
      if (existsSync(dbPath + '-wal') || existsSync(dbPath + '-shm')) {
        throw new Error('当前数据库仍被占用，请稍后重试')
      }
      copyFileSync(dbPath, autoBackupPath, constants.COPYFILE_EXCL)
      renameSync(staged, dbPath)
      try {
        initDatabase()
      } catch (err) {
        copyFileSync(autoBackupPath, staged, constants.COPYFILE_EXCL)
        renameSync(staged, dbPath)
        throw err
      }
    } finally {
      if (!sqliteInstance) initDatabase()
    }
    return { autoBackupPath }
  } finally {
    restoring = false
    for (const suffix of ['', '-wal', '-shm', '-journal']) {
      rmSync(staged + suffix, { force: true })
    }
  }
}

export function closeDatabase(): void {
  if (sqliteInstance) {
    sqliteInstance.close()
    sqliteInstance = null
    dbInstance = null
  }
}
