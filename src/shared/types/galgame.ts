export type GamePlayStatus = 'unplayed' | 'playing' | 'finished' | 'shelved'

export type LaunchMode = 'direct' | 'locale_emulator'

export interface LaunchConfig {
  mode: LaunchMode
  leProfile: string
  useMagpie: boolean
  extraArgs: string
}

export const DEFAULT_LAUNCH_CONFIG: LaunchConfig = {
  mode: 'direct',
  leProfile: '',
  useMagpie: false,
  extraArgs: ''
}

export interface GameRecord {
  id: string
  title: string
  originalTitle: string | null
  customName: string | null
  aliases: string[]
  exePath: string
  workDir: string | null
  monitorProcName: string | null
  saveDir: string | null
  coverUrl: string | null
  bgUrl: string | null
  description: string | null
  developer: string | null
  releaseDate: string | null
  tags: string[]
  playStatus: GamePlayStatus
  isNsfw: boolean
  totalPlaytimeSec: number
  lastPlayedAt: number | null
  launchConfig: LaunchConfig
  bangumiId: number | null
  vndbId: string | null
  ymgalId: number | null
  groupIds: string[]
  createdAt: number
  updatedAt: number
}

export interface GameGroup {
  id: string
  name: string
  sortOrder: number
  gameCount: number
}

export interface GameSession {
  id: string
  gameId: string
  startedAt: number
  endedAt: number
  durationSec: number
}

export interface GameBackup {
  id: string
  gameId: string
  zipPath: string
  sizeBytes: number
  note: string | null
  isAuto: boolean
  createdAt: number
}

export interface GameCreateInput {
  title: string
  exePath: string
  workDir?: string | null
  saveDir?: string | null
  monitorProcName?: string | null
  isNsfw?: boolean
  playStatus?: GamePlayStatus
  launchConfig?: Partial<LaunchConfig>
  groupIds?: string[]
}

export interface GameUpdateInput {
  title?: string
  originalTitle?: string | null
  customName?: string | null
  aliases?: string[]
  exePath?: string
  workDir?: string | null
  monitorProcName?: string | null
  saveDir?: string | null
  description?: string | null
  developer?: string | null
  releaseDate?: string | null
  tags?: string[]
  playStatus?: GamePlayStatus
  isNsfw?: boolean
  launchConfig?: LaunchConfig
  bangumiId?: number | null
  vndbId?: string | null
  ymgalId?: number | null
  groupIds?: string[]
}

export interface InspectImportResult {
  suggestedTitle: string
  exePath: string | null
  workDir: string
  candidates: string[]
}

export type MetadataSource = 'vndb' | 'bangumi' | 'ymgal'

export interface MetadataCandidate {
  source: MetadataSource
  sourceId: string
  title: string
  originalTitle: string | null
  aliases: string[]
  developer: string | null
  releaseDate: string | null
  description: string | null
  tags: string[]
  coverUrl: string | null
  bgUrl: string | null
  isNsfw: boolean
  score: number | null
  sourceUrl: string
}

export interface MetadataSearchResult {
  candidates: MetadataCandidate[]
  errors: Partial<Record<MetadataSource, string>>
}

export interface ApplyMetadataInput {
  gameId: string
  title?: string
  originalTitle?: string | null
  aliases?: string[]
  developer?: string | null
  releaseDate?: string | null
  description?: string | null
  tags?: string[]
  coverRemoteUrl?: string | null
  bgRemoteUrl?: string | null
  isNsfw?: boolean
  bangumiId?: number | null
  vndbId?: string | null
  ymgalId?: number | null
}

export interface RunningGameState {
  gameId: string
  title: string
  startedAt: number
  pid?: number
  trackingMode: 'child' | 'poll'
  monitoredProcName: string
}

export interface SaveDirCheckResult {
  rawPath: string
  resolvedPath: string
  exists: boolean
  isDirectory: boolean
}

export interface RestoreBackupPlan {
  backupId: string
  resolvedPath: string
  extraFiles: string[]
  keepFiles: string[]
}

export interface RestoreBackupResult {
  restoredBackupId: string
  autoBackup: GameBackup
}
