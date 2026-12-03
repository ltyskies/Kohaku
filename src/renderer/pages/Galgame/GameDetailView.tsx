import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Archive,
  ArrowLeft,
  Clock,
  ExternalLink,
  EyeOff,
  FolderOpen,
  ImagePlus,
  Play,
  RotateCcw,
  Save,
  Settings2,
  Trash2
} from 'lucide-react'
import { AmberIcon } from '@renderer/components/AmberIcon'
import type {
  GameGroup,
  GamePlayStatus,
  GameRecord,
  LaunchConfig,
  RunningGameState,
  SaveDirCheckResult
} from '@shared/types'
import { GlassCard } from '@renderer/components/GlassCard'
import { cn } from '@renderer/lib/cn'
import { useAppStore } from '@renderer/stores/useAppStore'
import {
  formatBytes,
  formatDateTime,
  formatPlaytime,
  PLAY_STATUS_LABELS
} from './utils'

interface GameDetailViewProps {
  game: GameRecord
  groups: GameGroup[]
  runningState: RunningGameState | undefined
  onBack: () => void
  onOpenScraper: () => void
  onDeleted: () => void
  onUpdated: (updated: GameRecord) => void
}

type DetailTab = 'overview' | 'launch' | 'saves' | 'sessions'

export function GameDetailView({
  game,
  groups,
  runningState,
  onBack,
  onOpenScraper,
  onDeleted,
  onUpdated
}: GameDetailViewProps) {
  const queryClient = useQueryClient()
  const pushToast = useAppStore((s) => s.pushToast)
  const nsfwSafeMode = useAppStore((s) => s.general.nsfwSafeMode)

  const [tab, setTab] = useState<DetailTab>('overview')
  const [launching, setLaunching] = useState(false)
  const [savingForm, setSavingForm] = useState(false)
  const [nowTs, setNowTs] = useState(() => Date.now())

  // 信息与启动表单状态
  const [customName, setCustomName] = useState(game.customName ?? '')
  const [developer, setDeveloper] = useState(game.developer ?? '')
  const [releaseDate, setReleaseDate] = useState(game.releaseDate ?? '')
  const [description, setDescription] = useState(game.description ?? '')
  const [tagsText, setTagsText] = useState(game.tags.join(', '))
  const [isNsfw, setIsNsfw] = useState(game.isNsfw)

  const [exePath, setExePath] = useState(game.exePath)
  const [workDir, setWorkDir] = useState(game.workDir ?? '')
  const [monitorProcName, setMonitorProcName] = useState(game.monitorProcName ?? '')
  const [launchConfig, setLaunchConfig] = useState<LaunchConfig>(game.launchConfig)

  const [saveDir, setSaveDir] = useState(game.saveDir ?? '')
  const [saveDirCheck, setSaveDirCheck] = useState<SaveDirCheckResult | null>(null)
  const [backupNote, setBackupNote] = useState('')
  const [backingUp, setBackingUp] = useState(false)
  const [restoringId, setRestoringId] = useState<string | null>(null)

  useEffect(() => {
    setCustomName(game.customName ?? '')
    setDeveloper(game.developer ?? '')
    setReleaseDate(game.releaseDate ?? '')
    setDescription(game.description ?? '')
    setTagsText(game.tags.join(', '))
    setIsNsfw(game.isNsfw)
    setExePath(game.exePath)
    setWorkDir(game.workDir ?? '')
    setMonitorProcName(game.monitorProcName ?? '')
    setLaunchConfig(game.launchConfig)
    setSaveDir(game.saveDir ?? '')
  }, [game])

  // 运行中实时计时刷新
  useEffect(() => {
    if (!runningState) return
    const timer = window.setInterval(() => setNowTs(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [runningState])

  // 存档目录环境变量实时解析校验
  useEffect(() => {
    if (!saveDir.trim()) {
      setSaveDirCheck(null)
      return
    }
    const timer = window.setTimeout(() => {
      void window.api.galgame.resolveSaveDir(saveDir).then(setSaveDirCheck)
    }, 260)
    return () => window.clearTimeout(timer)
  }, [saveDir])

  const backupsQuery = useQuery({
    queryKey: ['galgame', 'backups', game.id],
    queryFn: () => window.api.galgame.listBackups(game.id),
    enabled: tab === 'saves'
  })

  const sessionsQuery = useQuery({
    queryKey: ['galgame', 'sessions', game.id],
    queryFn: () => window.api.galgame.listSessions(game.id),
    enabled: tab === 'sessions'
  })

  const masked = nsfwSafeMode && game.isNsfw
  const displayTitle = game.customName || game.title

  const handleLaunch = async () => {
    setLaunching(true)
    try {
      await window.api.galgame.launchGame(game.id)
      pushToast(`已启动《${displayTitle}》，正在后台统计游玩时长`, 'success')
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '启动游戏失败', 'error')
    } finally {
      setLaunching(false)
    }
  }

  const handleStatusChange = async (playStatus: GamePlayStatus) => {
    try {
      const updated = await window.api.galgame.updateGame(game.id, { playStatus })
      onUpdated(updated)
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '更新状态失败', 'error')
    }
  }

  const handleToggleGroup = async (groupId: string) => {
    const next = game.groupIds.includes(groupId)
      ? game.groupIds.filter((id) => id !== groupId)
      : [...game.groupIds, groupId]
    try {
      const updated = await window.api.galgame.setGameGroups(game.id, next)
      onUpdated(updated)
      await queryClient.invalidateQueries({ queryKey: ['galgame', 'groups'] })
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '更新分组失败', 'error')
    }
  }

  const handleSaveOverview = async () => {
    setSavingForm(true)
    try {
      const tags = tagsText
        .split(/[,，]/)
        .map((t) => t.trim())
        .filter(Boolean)
      const updated = await window.api.galgame.updateGame(game.id, {
        customName: customName.trim() || null,
        developer: developer.trim() || null,
        releaseDate: releaseDate.trim() || null,
        description: description.trim() || null,
        tags,
        isNsfw
      })
      onUpdated(updated)
      pushToast('游戏信息已保存', 'success')
      onBack()
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '保存失败', 'error')
    } finally {
      setSavingForm(false)
    }
  }

  const handleSaveLaunchConfig = async () => {
    setSavingForm(true)
    try {
      const updated = await window.api.galgame.updateGame(game.id, {
        exePath: exePath.trim(),
        workDir: workDir.trim() || null,
        monitorProcName: monitorProcName.trim() || null,
        launchConfig
      })
      onUpdated(updated)
      pushToast('启动与监控配置已保存', 'success')
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '保存失败', 'error')
    } finally {
      setSavingForm(false)
    }
  }

  const handleSaveSaveDir = async () => {
    setSavingForm(true)
    try {
      const updated = await window.api.galgame.updateGame(game.id, {
        saveDir: saveDir.trim() || null
      })
      onUpdated(updated)
      pushToast('存档路径已保存', 'success')
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '保存失败', 'error')
    } finally {
      setSavingForm(false)
    }
  }

  const handleCreateBackup = async () => {
    if (saveDir.trim() !== (game.saveDir ?? '').trim()) {
      await handleSaveSaveDir()
    }
    setBackingUp(true)
    try {
      await window.api.galgame.createBackup(game.id, backupNote.trim() || undefined)
      setBackupNote('')
      await queryClient.invalidateQueries({ queryKey: ['galgame', 'backups', game.id] })
      pushToast('存档快照已创建', 'success')
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '创建存档备份失败', 'error')
    } finally {
      setBackingUp(false)
    }
  }

  const handleRestoreBackup = async (backupId: string) => {
    const confirmed = window.confirm(
      '确认恢复此存档快照？系统将在恢复前自动备份当前存档，确保不会丢失最新进度。'
    )
    if (!confirmed) return

    setRestoringId(backupId)
    try {
      await window.api.galgame.restoreBackup(game.id, backupId)
      await queryClient.invalidateQueries({ queryKey: ['galgame', 'backups', game.id] })
      pushToast('存档已恢复（已自动生成恢复前保护备份）', 'success')
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '恢复存档失败', 'error')
    } finally {
      setRestoringId(null)
    }
  }

  const handleDeleteBackup = async (backupId: string) => {
    try {
      await window.api.galgame.deleteBackup(backupId)
      await queryClient.invalidateQueries({ queryKey: ['galgame', 'backups', game.id] })
      pushToast('已删除该存档快照', 'info')
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '删除快照失败', 'error')
    }
  }

  const handlePickImage = async (kind: 'cover' | 'bg') => {
    try {
      const updated = await window.api.galgame.pickImage(game.id, kind)
      if (updated) {
        onUpdated(updated)
        pushToast(kind === 'cover' ? '封面已更新' : '背景图已更新', 'success')
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '更换图片失败', 'error')
    }
  }

  const handleDeleteGame = async () => {
    const confirmed = window.confirm(
      `确定要从库中移除《${displayTitle}》吗？（不会删除本地游戏安装文件）`
    )
    if (!confirmed) return
    try {
      await window.api.galgame.deleteGame(game.id)
      pushToast(`已移除《${displayTitle}》`, 'info')
      onDeleted()
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '删除失败', 'error')
    }
  }

  const runningElapsedSec = runningState
    ? Math.max(0, Math.floor((nowTs - runningState.startedAt) / 1000))
    : 0

  return (
    <div className="flex w-full flex-col gap-5">
      {/* 返回栏 */}
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-[var(--text-secondary)] transition hover:bg-white/10 hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-4 w-4" />
          返回 Galgame 库
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handlePickImage('bg')}
            className="glass-subtle flex items-center gap-1.5 px-3 py-1.5 text-xs hover:border-[var(--accent-color)]"
          >
            <ImagePlus className="h-3.5 w-3.5" />
            更换背景图
          </button>
          <button
            type="button"
            onClick={() => void handleDeleteGame()}
            className="flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-300 transition hover:bg-rose-500/20"
          >
            <Trash2 className="h-3.5 w-3.5" />
            移出库
          </button>
        </div>
      </div>

      {/* Hero 头部卡片 */}
      <GlassCard className="relative overflow-hidden p-0">
        {(game.bgUrl || game.coverUrl) && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-25">
            <img
              src={game.bgUrl || game.coverUrl || ''}
              alt=""
              className={cn(
                'h-full w-full object-cover',
                masked ? 'scale-125 blur-2xl' : 'blur-md scale-105'
              )}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent" />
          </div>
        )}

        <div className="relative flex flex-col gap-5 p-6 sm:flex-row">
          {/* 封面 */}
          <div
            onClick={() => void handlePickImage('cover')}
            title="点击更换本地封面"
            className="group relative h-52 w-36 shrink-0 cursor-pointer overflow-hidden rounded-xl border border-[var(--glass-border)] bg-black/35 shadow-lg"
          >
            {game.coverUrl ? (
              <img
                src={game.coverUrl}
                alt={displayTitle}
                className={cn(
                  'h-full w-full object-cover transition duration-300 group-hover:scale-105',
                  masked && 'scale-110 blur-lg'
                )}
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-1 text-xs text-[var(--text-muted)]">
                <ImagePlus className="h-5 w-5" />
                <span>点击上传封面</span>
              </div>
            )}
            {masked && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/35">
                <span className="flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-[11px] text-white">
                  <EyeOff className="h-3 w-3" />
                  NSFW 遮罩
                </span>
              </div>
            )}
          </div>

          {/* 标题与快捷操作 */}
          <div className="flex min-w-0 flex-1 flex-col justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight">{displayTitle}</h1>
                {game.isNsfw && (
                  <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
                    NSFW
                  </span>
                )}
              </div>
              {game.originalTitle && (
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  {game.originalTitle}
                </p>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[var(--text-secondary)]">
                {game.developer && <span>社团 / 开发商：{game.developer}</span>}
                {game.releaseDate && <span>发售日：{game.releaseDate}</span>}
                <span className="flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-[var(--accent-color)]" />
                  累计游玩：{formatPlaytime(game.totalPlaytimeSec)}
                </span>
                <span>最近游玩：{formatDateTime(game.lastPlayedAt)}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {runningState ? (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/20 px-4 py-2 text-xs font-medium text-emerald-300">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                  运行中 · 本次 {Math.floor(runningElapsedSec / 60)}m {runningElapsedSec % 60}s
                  <span className="text-[11px] opacity-80">
                    ({runningState.trackingMode === 'poll' ? '进程轮询' : '直接追踪'})
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={launching}
                  onClick={() => void handleLaunch()}
                  className="flex items-center gap-1.5 rounded-xl bg-[var(--accent-color)] px-5 py-2 text-xs font-semibold text-white shadow-lg transition hover:brightness-110 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  {launching
                    ? '启动中...'
                    : game.launchConfig.mode === 'locale_emulator'
                      ? 'LE 转区启动'
                      : '启动游戏'}
                </button>
              )}

              <button
                type="button"
                onClick={onOpenScraper}
                className="glass-subtle flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium hover:border-[var(--accent-color)]"
              >
                <AmberIcon className="h-3.5 w-3.5 text-[var(--accent-color)]" />
                多源搜索
              </button>

              <button
                type="button"
                onClick={() =>
                  void window.api.shell.openPath(game.workDir || game.exePath)
                }
                className="glass-subtle flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium hover:border-[var(--accent-color)]"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                打开目录
              </button>

              <select
                value={game.playStatus}
                onChange={(e) => void handleStatusChange(e.target.value as GamePlayStatus)}
                className="rounded-xl border border-[var(--glass-border)] bg-black/30 px-3 py-2 text-xs outline-none focus:border-[var(--accent-color)]"
              >
                {(Object.keys(PLAY_STATUS_LABELS) as GamePlayStatus[]).map((status) => (
                  <option key={status} value={status} className="bg-zinc-900 text-white">
                    状态：{PLAY_STATUS_LABELS[status]}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </GlassCard>

      {/* 子标签页切换 */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'overview', label: '概览与信息', icon: AmberIcon },
            { id: 'launch', label: '启动与监控配置', icon: Settings2 },
            { id: 'saves', label: '存档 .zip 快照', icon: Archive },
            { id: 'sessions', label: '游玩记录', icon: Clock }
          ] as const
        ).map((item) => {
          const Icon = item.icon
          const active = tab === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                'flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium transition',
                active
                  ? 'bg-[var(--accent-color)] text-white shadow'
                  : 'glass-subtle text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          )
        })}
      </div>

      {/* Tab 1: 概览与信息 */}
      {tab === 'overview' && (
        <GlassCard className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                自定义显示名称（留空则显示原标题）
              </label>
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder={game.title}
                className="w-full rounded-lg border border-[var(--glass-border)] bg-black/20 px-3 py-2 text-xs outline-none focus:border-[var(--accent-color)]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                开发商 / 社团
              </label>
              <input
                type="text"
                value={developer}
                onChange={(e) => setDeveloper(e.target.value)}
                className="w-full rounded-lg border border-[var(--glass-border)] bg-black/20 px-3 py-2 text-xs outline-none focus:border-[var(--accent-color)]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                发售日期
              </label>
              <input
                type="text"
                value={releaseDate}
                onChange={(e) => setReleaseDate(e.target.value)}
                placeholder="YYYY-MM-DD"
                className="w-full rounded-lg border border-[var(--glass-border)] bg-black/20 px-3 py-2 text-xs outline-none focus:border-[var(--accent-color)]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs text-[var(--text-secondary)]">
              标签（以逗号分隔）
            </label>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="废萌, 柚子社, 纯爱"
              className="w-full rounded-lg border border-[var(--glass-border)] bg-black/20 px-3 py-2 text-xs outline-none focus:border-[var(--accent-color)]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-[var(--text-secondary)]">作品简介</label>
            <textarea
              rows={5}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full resize-none rounded-lg border border-[var(--glass-border)] bg-black/20 p-3 text-xs leading-relaxed outline-none focus:border-[var(--accent-color)]"
            />
          </div>

          {groups.length > 0 && (
            <div>
              <label className="mb-1.5 block text-xs text-[var(--text-secondary)]">
                所属分组（点击即时切换）
              </label>
              <div className="flex flex-wrap gap-2">
                {groups.map((g) => {
                  const active = game.groupIds.includes(g.id)
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => void handleToggleGroup(g.id)}
                      className={`rounded-full px-3 py-1 text-xs transition ${
                        active
                          ? 'bg-[var(--accent-color)] text-white'
                          : 'border border-[var(--glass-border)] bg-white/5 text-[var(--text-secondary)] hover:bg-white/10'
                      }`}
                    >
                      {g.name}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={isNsfw}
                  onChange={(e) => setIsNsfw(e.target.checked)}
                  className="accent-[var(--accent-color)]"
                />
                NSFW 条目（受安全模式遮罩保护）
              </label>

              <div className="flex items-center gap-2 text-xs">
                {game.vndbId && (
                  <button
                    type="button"
                    onClick={() =>
                      void window.api.shell.openExternal(`https://vndb.org/${game.vndbId}`)
                    }
                    className="flex items-center gap-1 text-[var(--accent-color)] hover:underline"
                  >
                    VNDB <ExternalLink className="h-3 w-3" />
                  </button>
                )}
                {game.bangumiId && (
                  <button
                    type="button"
                    onClick={() =>
                      void window.api.shell.openExternal(
                        `https://bgm.tv/subject/${game.bangumiId}`
                      )
                    }
                    className="flex items-center gap-1 text-[var(--accent-color)] hover:underline"
                  >
                    Bangumi <ExternalLink className="h-3 w-3" />
                  </button>
                )}
                {game.ymgalId && (
                  <button
                    type="button"
                    onClick={() =>
                      void window.api.shell.openExternal(
                        `https://www.ymgal.games/GA${game.ymgalId}`
                      )
                    }
                    className="flex items-center gap-1 text-[var(--accent-color)] hover:underline"
                  >
                    YMGal <ExternalLink className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            <button
              type="button"
              disabled={savingForm}
              onClick={() => void handleSaveOverview()}
              className="flex items-center gap-1.5 rounded-lg bg-[var(--accent-color)] px-4 py-2 text-xs font-medium text-white hover:brightness-110 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              保存信息
            </button>
          </div>
        </GlassCard>
      )}

      {/* Tab 2: 启动与进程监控配置 */}
      {tab === 'launch' && (
        <GlassCard className="space-y-4">
          <div>
            <label className="mb-1 block text-xs text-[var(--text-secondary)]">
              游戏可执行文件 (.exe)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={exePath}
                onChange={(e) => setExePath(e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-[var(--glass-border)] bg-black/20 px-3 py-2 text-xs font-mono outline-none focus:border-[var(--accent-color)]"
              />
              <button
                type="button"
                onClick={async () => {
                  const picked = await window.api.dialog.pickFile({
                    title: '选择游戏可执行文件',
                    filters: [{ name: '可执行文件', extensions: ['exe', 'bat'] }]
                  })
                  if (picked) setExePath(picked)
                }}
                className="rounded-lg border border-[var(--glass-border)] bg-white/5 px-3 py-2 text-xs hover:bg-white/10"
              >
                浏览
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                工作目录（留空默认取 .exe 所在目录）
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={workDir}
                  onChange={(e) => setWorkDir(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-[var(--glass-border)] bg-black/20 px-3 py-2 text-xs font-mono outline-none focus:border-[var(--accent-color)]"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const picked = await window.api.dialog.pickDirectory({
                      title: '选择游戏工作目录'
                    })
                    if (picked) setWorkDir(picked)
                  }}
                  className="rounded-lg border border-[var(--glass-border)] bg-white/5 px-3 py-2 text-xs hover:bg-white/10"
                >
                  浏览
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                监控真实进程名（应对启动器 / 加密壳，可选）
              </label>
              <input
                type="text"
                value={monitorProcName}
                onChange={(e) => setMonitorProcName(e.target.value)}
                placeholder="例如：BGI.exe 或 SiglusEngine.exe"
                className="w-full rounded-lg border border-[var(--glass-border)] bg-black/20 px-3 py-2 text-xs font-mono outline-none focus:border-[var(--accent-color)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">启动方式</label>
              <select
                value={launchConfig.mode}
                onChange={(e) =>
                  setLaunchConfig({
                    ...launchConfig,
                    mode: e.target.value as LaunchConfig['mode']
                  })
                }
                className="w-full rounded-lg border border-[var(--glass-border)] bg-black/30 px-3 py-2 text-xs outline-none focus:border-[var(--accent-color)]"
              >
                <option value="direct" className="bg-zinc-900 text-white">
                  直接启动
                </option>
                <option value="locale_emulator" className="bg-zinc-900 text-white">
                  Locale Emulator 日区转码启动
                </option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                LE Profile 名称（留空使用默认配置）
              </label>
              <input
                type="text"
                disabled={launchConfig.mode !== 'locale_emulator'}
                value={launchConfig.leProfile}
                onChange={(e) =>
                  setLaunchConfig({ ...launchConfig, leProfile: e.target.value })
                }
                placeholder="例如：Run in Japanese"
                className="w-full rounded-lg border border-[var(--glass-border)] bg-black/20 px-3 py-2 text-xs outline-none focus:border-[var(--accent-color)] disabled:opacity-40"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                自定义命令行参数
              </label>
              <input
                type="text"
                value={launchConfig.extraArgs}
                onChange={(e) =>
                  setLaunchConfig({ ...launchConfig, extraArgs: e.target.value })
                }
                placeholder="例如：-windowed"
                className="w-full rounded-lg border border-[var(--glass-border)] bg-black/20 px-3 py-2 text-xs font-mono outline-none focus:border-[var(--accent-color)]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={launchConfig.useMagpie}
                onChange={(e) =>
                  setLaunchConfig({ ...launchConfig, useMagpie: e.target.checked })
                }
                className="accent-[var(--accent-color)]"
              />
              启动前自动联动 Magpie（需先在「设置 -&gt; 工具与代理」中配置 Magpie.exe）
            </label>

            <button
              type="button"
              disabled={savingForm}
              onClick={() => void handleSaveLaunchConfig()}
              className="flex items-center gap-1.5 rounded-lg bg-[var(--accent-color)] px-4 py-2 text-xs font-medium text-white hover:brightness-110 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              保存启动配置
            </button>
          </div>
        </GlassCard>
      )}

      {/* Tab 3: 存档快照管理 */}
      {tab === 'saves' && (
        <div className="space-y-4">
          <GlassCard className="space-y-3">
            <div>
              <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                游戏存档目录（支持 %APPDATA%、%USERPROFILE%、%LOCALAPPDATA%、%DOCUMENTS%）
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={saveDir}
                  onChange={(e) => setSaveDir(e.target.value)}
                  placeholder="例如：%APPDATA%\TYPE-MOON\Tsukihime"
                  className="min-w-[240px] flex-1 rounded-lg border border-[var(--glass-border)] bg-black/20 px-3 py-2 text-xs font-mono outline-none focus:border-[var(--accent-color)]"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const picked = await window.api.dialog.pickDirectory({
                      title: '选择游戏存档目录'
                    })
                    if (picked) setSaveDir(picked)
                  }}
                  className="rounded-lg border border-[var(--glass-border)] bg-white/5 px-3 py-2 text-xs hover:bg-white/10"
                >
                  浏览
                </button>
                <button
                  type="button"
                  disabled={savingForm}
                  onClick={() => void handleSaveSaveDir()}
                  className="rounded-lg bg-[var(--accent-color)] px-3.5 py-2 text-xs font-medium text-white hover:brightness-110 disabled:opacity-50"
                >
                  保存路径
                </button>
                {saveDirCheck?.exists && (
                  <button
                    type="button"
                    onClick={() => void window.api.shell.openPath(saveDirCheck.resolvedPath)}
                    className="rounded-lg border border-[var(--glass-border)] bg-white/5 px-3 py-2 text-xs hover:bg-white/10"
                  >
                    打开存档目录
                  </button>
                )}
              </div>

              {saveDirCheck && (
                <div className="mt-2 text-[11px]">
                  <span className="text-[var(--text-muted)]">解析路径：</span>
                  <span className="font-mono text-[var(--text-secondary)]">
                    {saveDirCheck.resolvedPath}
                  </span>
                  <span
                    className={cn(
                      'ml-2 rounded px-1.5 py-0.5',
                      saveDirCheck.exists && saveDirCheck.isDirectory
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-rose-500/20 text-rose-300'
                    )}
                  >
                    {saveDirCheck.exists && saveDirCheck.isDirectory
                      ? '目录有效'
                      : '目录不存在'}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-[var(--glass-border)] pt-3">
              <input
                type="text"
                value={backupNote}
                onChange={(e) => setBackupNote(e.target.value)}
                placeholder="备份备注（可选）"
                className="min-w-[220px] flex-1 rounded-lg border border-[var(--glass-border)] bg-black/20 px-3 py-2 text-xs outline-none focus:border-[var(--accent-color)]"
              />
              <button
                type="button"
                disabled={backingUp || !saveDir.trim()}
                onClick={() => void handleCreateBackup()}
                className="flex items-center gap-1.5 rounded-lg bg-[var(--accent-color)] px-4 py-2 text-xs font-medium text-white hover:brightness-110 disabled:opacity-50"
              >
                <Archive className="h-3.5 w-3.5" />
                {backingUp ? '正在打包 .zip...' : '立即创建存档快照'}
              </button>
            </div>
          </GlassCard>

          <GlassCard>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                历史存档快照（{backupsQuery.data?.length ?? 0}）
              </h3>
              <span className="text-[11px] text-[var(--text-muted)]">
                恢复快照前会自动备份当前存档，防止误操作丢档
              </span>
            </div>

            {!backupsQuery.data || backupsQuery.data.length === 0 ? (
              <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                暂无存档快照，配置存档目录后点击上方按钮即可创建 .zip 快照。
              </div>
            ) : (
              <div className="space-y-2">
                {backupsQuery.data.map((b) => (
                  <div
                    key={b.id}
                    className="glass-subtle flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium">
                          {formatDateTime(b.createdAt)}
                        </span>
                        <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                          {formatBytes(b.sizeBytes)}
                        </span>
                        {b.isAuto && (
                          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                            自动保护
                          </span>
                        )}
                      </div>
                      {b.note && (
                        <div className="mt-1 text-xs text-[var(--text-secondary)]">
                          {b.note}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={restoringId === b.id}
                        onClick={() => void handleRestoreBackup(b.id)}
                        className="flex items-center gap-1 rounded-lg bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-medium text-[var(--accent-color)] hover:brightness-110 disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {restoringId === b.id ? '恢复中...' : '恢复此存档'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteBackup(b.id)}
                        className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-rose-500/15 hover:text-rose-300"
                        title="删除快照"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>
      )}

      {/* Tab 4: 游玩时长流水 */}
      {tab === 'sessions' && (
        <GlassCard>
          <h3 className="mb-3 text-sm font-semibold">
            游玩记录（最近 {sessionsQuery.data?.length ?? 0} 次）
          </h3>
          {!sessionsQuery.data || sessionsQuery.data.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--text-muted)]">
              暂无游玩记录，通过 Kohaku 启动游戏后将自动统计每次游玩时长。
            </div>
          ) : (
            <div className="space-y-2">
              {sessionsQuery.data.map((s) => (
                <div
                  key={s.id}
                  className="glass-subtle flex items-center justify-between px-4 py-2.5 text-xs"
                >
                  <div className="text-[var(--text-secondary)]">
                    {formatDateTime(s.startedAt)} ~ {formatDateTime(s.endedAt)}
                  </div>
                  <div className="font-medium text-[var(--accent-color)]">
                    {formatPlaytime(s.durationSec)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      )}
    </div>
  )
}
