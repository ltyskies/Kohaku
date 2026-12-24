import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Archive,
  ArrowLeft,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  ExternalLink,
  EyeOff,
  FolderOpen,
  Gamepad2,
  ImagePlus,
  Play,
  RotateCcw,
  Save,
  Settings2,
  Tag,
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
import { formatUserError } from '@shared/utils/error-message'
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

type DetailTab = 'overview' | 'edit' | 'launch' | 'saves' | 'sessions'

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
  const [showAdvancedLaunch, setShowAdvancedLaunch] = useState(false)
  const [nowTs, setNowTs] = useState(() => Date.now())

  // 资料编辑状态
  const [customName, setCustomName] = useState(game.customName ?? '')
  const [developer, setDeveloper] = useState(game.developer ?? '')
  const [releaseDate, setReleaseDate] = useState(game.releaseDate ?? '')
  const [description, setDescription] = useState(game.description ?? '')
  const [tagsText, setTagsText] = useState(game.tags.join(', '))
  const [isNsfw, setIsNsfw] = useState(game.isNsfw)

  // 启动设置状态
  const [exePath, setExePath] = useState(game.exePath)
  const [workDir, setWorkDir] = useState(game.workDir ?? '')
  const [monitorProcName, setMonitorProcName] = useState(game.monitorProcName ?? '')
  const [launchConfig, setLaunchConfig] = useState<LaunchConfig>(game.launchConfig)

  // 存档备份状态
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

  // 存档目录实时校验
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
      pushToast(`已启动《${displayTitle}》，正在后台记录游玩时长`, 'success')
    } catch (err) {
      pushToast(formatUserError(err, '启动游戏失败，请检查启动设置'), 'error')
    } finally {
      setLaunching(false)
    }
  }

  const handleStatusChange = async (playStatus: GamePlayStatus) => {
    try {
      const updated = await window.api.galgame.updateGame(game.id, { playStatus })
      onUpdated(updated)
    } catch (err) {
      pushToast(formatUserError(err, '更新状态失败，请稍后重试'), 'error')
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
      pushToast(formatUserError(err, '更新分组失败，请稍后重试'), 'error')
    }
  }

  const handleSaveDetails = async () => {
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
      pushToast('作品资料已保存', 'success')
      setTab('overview')
    } catch (err) {
      pushToast(formatUserError(err, '保存资料失败，请稍后重试'), 'error')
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
      pushToast('启动设置已保存', 'success')
    } catch (err) {
      pushToast(formatUserError(err, '保存启动设置失败，请稍后重试'), 'error')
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
      pushToast('存档文件夹已保存', 'success')
    } catch (err) {
      pushToast(formatUserError(err, '保存存档目录失败，请稍后重试'), 'error')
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
      pushToast('存档备份已创建', 'success')
    } catch (err) {
      pushToast(formatUserError(err, '创建存档备份失败，请检查存档目录'), 'error')
    } finally {
      setBackingUp(false)
    }
  }

  const handleRestoreBackup = async (backupId: string) => {
    const confirmed = window.confirm(
      '确认恢复这份存档备份？恢复前会自动为你备份一份当前进度，避免误操作丢档。'
    )
    if (!confirmed) return

    setRestoringId(backupId)
    try {
      await window.api.galgame.restoreBackup(game.id, backupId)
      await queryClient.invalidateQueries({ queryKey: ['galgame', 'backups', game.id] })
      pushToast('存档已恢复（已自动生成恢复前保护备份）', 'success')
    } catch (err) {
      pushToast(formatUserError(err, '恢复存档失败，请确认备份文件完好'), 'error')
    } finally {
      setRestoringId(null)
    }
  }

  const handleDeleteBackup = async (backupId: string) => {
    try {
      await window.api.galgame.deleteBackup(backupId)
      await queryClient.invalidateQueries({ queryKey: ['galgame', 'backups', game.id] })
      pushToast('已删除该存档备份', 'info')
    } catch (err) {
      pushToast(formatUserError(err, '删除备份失败，请稍后重试'), 'error')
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
      pushToast(formatUserError(err, '更换图片失败，请重新选择图片'), 'error')
    }
  }

  const handleDeleteGame = async () => {
    const confirmed = window.confirm(
      `确定要从库中移除《${displayTitle}》吗？（不会删除电脑里的游戏文件）`
    )
    if (!confirmed) return
    try {
      await window.api.galgame.deleteGame(game.id)
      pushToast(`已移除《${displayTitle}》`, 'info')
      onDeleted()
    } catch (err) {
      pushToast(formatUserError(err, '移除游戏失败，请稍后重试'), 'error')
    }
  }

  const runningElapsedSec = runningState
    ? Math.max(0, Math.floor((nowTs - runningState.startedAt) / 1000))
    : 0
  const runningMins = Math.floor(runningElapsedSec / 60)
  const runningSecs = runningElapsedSec % 60

  return (
    <div className="flex w-full flex-col gap-6 pb-8">
      {/* 顶部返回与快捷操作栏 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="ui-btn-secondary flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          返回 Galgame 库
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handlePickImage('bg')}
            className="ui-btn-secondary flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium cursor-pointer"
          >
            <ImagePlus className="h-3.5 w-3.5" />
            更换背景图
          </button>
          <button
            type="button"
            onClick={() => void handleDeleteGame()}
            className="ui-badge-danger flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition hover:brightness-110 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            移出库
          </button>
        </div>
      </div>

      {/* 沉浸式氛围 Hero Banner */}
      <div className="glass-surface relative overflow-hidden">
        {(game.bgUrl || game.coverUrl) && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <img
              src={game.bgUrl || game.coverUrl || ''}
              alt=""
              className={cn(
                'h-full w-full object-cover opacity-35',
                masked ? 'scale-125 blur-3xl' : 'scale-110 blur-xl'
              )}
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, transparent 0%, var(--hero-fade) 76%, var(--hero-fade) 100%)'
              }}
            />
          </div>
        )}

        <div className="relative flex flex-col gap-6 p-6 sm:flex-row sm:items-end sm:p-7">
          {/* 左侧竖版海报 */}
          <div
            onClick={() => void handlePickImage('cover')}
            title="点击更换封面"
            className="group relative aspect-[3/4] w-40 shrink-0 cursor-pointer overflow-hidden rounded-2xl border border-[var(--glass-border-strong)] bg-[var(--surface-subtle)] shadow-xl sm:w-44"
          >
            {game.coverUrl ? (
              <img
                src={game.coverUrl}
                alt={displayTitle}
                className={cn(
                  'h-full w-full object-cover transition duration-300 group-hover:scale-105',
                  masked && 'scale-110 blur-xl'
                )}
              />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center text-xs text-[var(--text-muted)]">
                <ImagePlus className="h-6 w-6 opacity-70" />
                <span>点击添加封面</span>
              </div>
            )}

            {masked ? (
              <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                <span className="flex items-center gap-1 rounded-full bg-black/75 px-3 py-1 text-[11px] font-medium text-white">
                  <EyeOff className="h-3.5 w-3.5" />
                  隐私模糊
                </span>
              </div>
            ) : (
              <div className="absolute inset-x-0 bottom-0 flex items-center justify-center bg-black/60 py-1.5 text-[11px] font-medium text-white opacity-0 transition group-hover:opacity-100">
                更换封面
              </div>
            )}
          </div>

          {/* 右侧标题、状态与主行动区 */}
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
                  {displayTitle}
                </h1>
                {game.isNsfw && (
                  <span className="ui-badge-danger rounded-full px-2.5 py-0.5 text-[11px] font-medium">
                    隐私保护
                  </span>
                )}
              </div>
              {game.originalTitle && (
                <p className="text-sm text-[var(--text-muted)]">{game.originalTitle}</p>
              )}

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs text-[var(--text-secondary)]">
                {game.developer && (
                  <span className="flex items-center gap-1.5">
                    <Gamepad2 className="h-3.5 w-3.5 text-[var(--accent-color)]" />
                    {game.developer}
                  </span>
                )}
                {game.releaseDate && (
                  <span className="flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                    {game.releaseDate}
                  </span>
                )}
                <span className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                  <Clock className="h-3.5 w-3.5 text-[var(--accent-color)]" />
                  已玩 {formatPlaytime(game.totalPlaytimeSec)}
                </span>
              </div>
            </div>

            {/* 游玩状态分段切换 */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(Object.keys(PLAY_STATUS_LABELS) as GamePlayStatus[]).map((status) => {
                const active = game.playStatus === status
                return (
                  <button
                    key={status}
                    type="button"
                    onClick={() => void handleStatusChange(status)}
                    className={cn(
                      'rounded-full px-3.5 py-1.5 text-xs font-medium transition cursor-pointer',
                      active
                        ? 'accent-pill font-semibold'
                        : 'bg-[var(--surface-subtle)] border border-[var(--glass-border)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                    )}
                  >
                    {PLAY_STATUS_LABELS[status]}
                  </button>
                )
              })}
            </div>

            {/* 行动按钮行 */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {runningState ? (
                <div className="ui-badge-success flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                  游玩中 · 本次 {runningMins} 分 {runningSecs} 秒
                </div>
              ) : (
                <button
                  type="button"
                  disabled={launching}
                  onClick={() => void handleLaunch()}
                  className="accent-btn flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm shadow-lg cursor-pointer"
                >
                  <Play className="h-4 w-4 fill-current" />
                  {launching
                    ? '正在启动...'
                    : game.launchConfig.mode === 'locale_emulator'
                      ? '转区开始游玩'
                      : '开始游玩'}
                </button>
              )}

              <button
                type="button"
                onClick={onOpenScraper}
                className="ui-btn-secondary flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-medium cursor-pointer"
              >
                <AmberIcon className="h-3.5 w-3.5 text-[var(--accent-color)]" />
                搜图与简介
              </button>

              <button
                type="button"
                onClick={() =>
                  void window.api.shell.openPath(game.workDir || game.exePath)
                }
                className="ui-btn-secondary flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-medium cursor-pointer"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                打开文件夹
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 子标签页导航 */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'overview', label: '作品概览', icon: BookOpen },
            { id: 'edit', label: '编辑资料', icon: Edit3 },
            { id: 'launch', label: '启动设置', icon: Settings2 },
            { id: 'saves', label: '存档备份', icon: Archive },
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
                'flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium transition cursor-pointer',
                active
                  ? 'accent-btn shadow-sm'
                  : 'ui-btn-secondary'
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          )
        })}
      </div>

      {/* Tab 1: 作品概览（对称双栏阅读体验） */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* 左栏：简介与标签 */}
          <div className="flex flex-col gap-5 lg:col-span-7">
            <GlassCard className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">故事简介</h2>
                <button
                  type="button"
                  onClick={() => setTab('edit')}
                  className="text-xs text-[var(--accent-color)] hover:underline cursor-pointer"
                >
                  编辑
                </button>
              </div>
              {game.description ? (
                <p className="whitespace-pre-line text-sm leading-7 text-[var(--text-secondary)]">
                  {game.description}
                </p>
              ) : (
                <div className="flex flex-col items-start gap-2.5 rounded-xl border border-dashed border-[var(--glass-border-strong)] bg-[var(--surface-subtle)] p-5 text-xs text-[var(--text-muted)]">
                  <span>还没有填写这部作品的简介。</span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={onOpenScraper}
                      className="accent-pill rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
                    >
                      去全网搜简介
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('edit')}
                      className="ui-btn-secondary rounded-lg px-3 py-1.5 text-xs cursor-pointer"
                    >
                      手动填写
                    </button>
                  </div>
                </div>
              )}
            </GlassCard>

            <GlassCard className="flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <Tag className="h-4 w-4 text-[var(--accent-color)]" />
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">作品标签</h2>
              </div>
              {game.tags.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {game.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full border border-[var(--glass-border)] bg-[var(--surface-chip)] px-3 py-1 text-xs text-[var(--text-secondary)]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[var(--text-muted)]">
                  暂无标签，可通过「搜图与简介」自动补全或前往「编辑资料」添加。
                </p>
              )}
            </GlassCard>
          </div>

          {/* 右栏：游玩数据、分组与资料摘要 */}
          <div className="flex flex-col gap-5 lg:col-span-5">
            <GlassCard className="flex flex-col gap-3.5">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">游玩概览</h2>
              <div className="grid grid-cols-2 gap-3">
                <div className="glass-subtle flex flex-col gap-1 p-3.5">
                  <span className="text-[11px] text-[var(--text-muted)]">累计游玩</span>
                  <span className="text-base font-bold text-[var(--text-primary)]">
                    {formatPlaytime(game.totalPlaytimeSec)}
                  </span>
                </div>
                <div className="glass-subtle flex flex-col gap-1 p-3.5">
                  <span className="text-[11px] text-[var(--text-muted)]">当前进度</span>
                  <span className="text-base font-bold text-[var(--accent-color)]">
                    {PLAY_STATUS_LABELS[game.playStatus]}
                  </span>
                </div>
                <div className="glass-subtle flex flex-col gap-1 p-3.5">
                  <span className="text-[11px] text-[var(--text-muted)]">最近游玩</span>
                  <span className="text-xs font-medium text-[var(--text-primary)]">
                    {formatDateTime(game.lastPlayedAt)}
                  </span>
                </div>
                <div className="glass-subtle flex flex-col gap-1 p-3.5">
                  <span className="text-[11px] text-[var(--text-muted)]">启动方式</span>
                  <span className="text-xs font-medium text-[var(--text-primary)]">
                    {game.launchConfig.mode === 'locale_emulator' ? '转区启动' : '直接启动'}
                  </span>
                </div>
              </div>
            </GlassCard>

            {groups.length > 0 && (
              <GlassCard className="flex flex-col gap-3">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">所属分组</h2>
                <div className="flex flex-wrap gap-2">
                  {groups.map((g) => {
                    const active = game.groupIds.includes(g.id)
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => void handleToggleGroup(g.id)}
                        className={cn(
                          'rounded-full px-3.5 py-1.5 text-xs font-medium transition cursor-pointer',
                          active ? 'accent-btn' : 'ui-btn-secondary'
                        )}
                      >
                        {g.name}
                      </button>
                    )
                  })}
                </div>
              </GlassCard>
            )}

            <GlassCard className="flex flex-col gap-3">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">作品信息与外部条目</h2>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between gap-4 border-b border-[var(--glass-border)] pb-2">
                  <span className="text-[var(--text-muted)]">社团 / 开发商</span>
                  <span className="truncate font-medium text-[var(--text-primary)]">
                    {game.developer || '未填写'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4 border-b border-[var(--glass-border)] pb-2">
                  <span className="text-[var(--text-muted)]">发售日期</span>
                  <span className="font-medium text-[var(--text-primary)]">
                    {game.releaseDate || '未填写'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[var(--text-muted)]">存档目录</span>
                  <span className="truncate font-medium text-[var(--text-primary)]">
                    {game.saveDir ? '已设置' : '未设置'}
                  </span>
                </div>
              </div>

              {(game.vndbId || game.bangumiId || game.ymgalId) && (
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  {game.vndbId && (
                    <button
                      type="button"
                      onClick={() =>
                        void window.api.shell.openExternal(`https://vndb.org/${game.vndbId}`)
                      }
                      className="ui-btn-secondary flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs cursor-pointer"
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
                      className="ui-btn-secondary flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs cursor-pointer"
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
                      className="ui-btn-secondary flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs cursor-pointer"
                    >
                      YMGal <ExternalLink className="h-3 w-3" />
                    </button>
                  )}
                </div>
              )}
            </GlassCard>
          </div>
        </div>
      )}

      {/* Tab 2: 编辑资料 */}
      {tab === 'edit' && (
        <GlassCard className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--glass-border)] pb-3.5">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">编辑作品资料</h2>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                可手动修改展示信息，也可以点右上角「搜图与简介」自动补全
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handlePickImage('cover')}
                className="ui-btn-secondary flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs cursor-pointer"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                更换封面
              </button>
              <button
                type="button"
                onClick={onOpenScraper}
                className="accent-pill flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
              >
                <AmberIcon className="h-3.5 w-3.5" />
                搜图与简介
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                显示名称（留空使用原标题）
              </label>
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder={game.title}
                className="ui-input w-full px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                社团 / 开发商
              </label>
              <input
                type="text"
                value={developer}
                onChange={(e) => setDeveloper(e.target.value)}
                placeholder="例如：柚子社"
                className="ui-input w-full px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                发售日期
              </label>
              <input
                type="text"
                value={releaseDate}
                onChange={(e) => setReleaseDate(e.target.value)}
                placeholder="例如：2024-06-28"
                className="ui-input w-full px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
              标签（多个标签用逗号隔开）
            </label>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="纯爱, 校园, 治愈"
              className="ui-input w-full px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
              作品简介
            </label>
            <textarea
              rows={6}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="写一点关于这部作品的故事简介或个人印象..."
              className="ui-input w-full resize-none p-3 text-xs leading-relaxed"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--glass-border)] pt-4">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={isNsfw}
                onChange={(e) => setIsNsfw(e.target.checked)}
                className="accent-[var(--accent-color)]"
              />
              隐私保护条目（开启顶部「隐私模糊」时自动遮罩封面与背景）
            </label>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setTab('overview')}
                className="ui-btn-secondary rounded-lg px-4 py-2 text-xs cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                disabled={savingForm}
                onClick={() => void handleSaveDetails()}
                className="accent-btn flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                {savingForm ? '保存中...' : '保存资料'}
              </button>
            </div>
          </div>
        </GlassCard>
      )}

      {/* Tab 3: 启动设置（简洁常用项 + 可折叠高级选项） */}
      {tab === 'launch' && (
        <GlassCard className="space-y-5">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">启动设置</h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              设置游戏主程序与日区转码启动方式
            </p>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
              游戏主程序
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={exePath}
                onChange={(e) => setExePath(e.target.value)}
                className="ui-input min-w-0 flex-1 px-3 py-2 text-xs font-mono"
              />
              <button
                type="button"
                onClick={async () => {
                  const picked = await window.api.dialog.pickFile({
                    title: '选择游戏主程序',
                    filters: [{ name: '可执行文件', extensions: ['exe', 'bat'] }]
                  })
                  if (picked) setExePath(picked)
                }}
                className="ui-btn-secondary rounded-lg px-3.5 py-2 text-xs font-medium cursor-pointer"
              >
                浏览
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                启动方式
              </label>
              <select
                value={launchConfig.mode}
                onChange={(e) =>
                  setLaunchConfig({
                    ...launchConfig,
                    mode: e.target.value as LaunchConfig['mode']
                  })
                }
                className="ui-input w-full px-3 py-2 text-xs"
              >
                <option value="direct">直接启动</option>
                <option value="locale_emulator">日区转码启动（Locale Emulator）</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                转区配置名（留空使用默认配置）
              </label>
              <input
                type="text"
                disabled={launchConfig.mode !== 'locale_emulator'}
                value={launchConfig.leProfile}
                onChange={(e) =>
                  setLaunchConfig({ ...launchConfig, leProfile: e.target.value })
                }
                placeholder="例如：Run in Japanese"
                className="ui-input w-full px-3 py-2 text-xs disabled:opacity-45"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={launchConfig.useMagpie}
              onChange={(e) =>
                setLaunchConfig({ ...launchConfig, useMagpie: e.target.checked })
              }
              className="accent-[var(--accent-color)]"
            />
            启动游戏时自动联动 Magpie 缩放（需先在设置中指定 Magpie 路径）
          </label>

          {/* 高级选项折叠区 */}
          <div className="rounded-xl border border-[var(--glass-border)] bg-[var(--surface-subtle)]">
            <button
              type="button"
              onClick={() => setShowAdvancedLaunch((prev) => !prev)}
              className="flex w-full items-center justify-between px-4 py-3 text-xs font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] cursor-pointer"
            >
              <span>更多启动选项</span>
              {showAdvancedLaunch ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>

            {showAdvancedLaunch && (
              <div className="space-y-4 border-t border-[var(--glass-border)] p-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs text-[var(--text-secondary)]">
                      游戏文件夹（留空默认取主程序所在目录）
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={workDir}
                        onChange={(e) => setWorkDir(e.target.value)}
                        className="ui-input min-w-0 flex-1 px-3 py-2 text-xs font-mono"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const picked = await window.api.dialog.pickDirectory({
                            title: '选择游戏文件夹'
                          })
                          if (picked) setWorkDir(picked)
                        }}
                        className="ui-btn-secondary rounded-lg px-3 py-2 text-xs cursor-pointer"
                      >
                        浏览
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs text-[var(--text-secondary)]">
                      实际计时程序名（遇到启动器无法自动计时时填写）
                    </label>
                    <input
                      type="text"
                      value={monitorProcName}
                      onChange={(e) => setMonitorProcName(e.target.value)}
                      placeholder="例如：BGI.exe 或 SiglusEngine.exe"
                      className="ui-input w-full px-3 py-2 text-xs font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs text-[var(--text-secondary)]">
                    附加启动参数（可选）
                  </label>
                  <input
                    type="text"
                    value={launchConfig.extraArgs}
                    onChange={(e) =>
                      setLaunchConfig({ ...launchConfig, extraArgs: e.target.value })
                    }
                    placeholder="例如：-windowed"
                    className="ui-input w-full px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end border-t border-[var(--glass-border)] pt-4">
            <button
              type="button"
              disabled={savingForm}
              onClick={() => void handleSaveLaunchConfig()}
              className="accent-btn flex items-center gap-1.5 rounded-lg px-5 py-2 text-xs cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              {savingForm ? '保存中...' : '保存启动设置'}
            </button>
          </div>
        </GlassCard>
      )}

      {/* Tab 4: 存档备份 */}
      {tab === 'saves' && (
        <div className="space-y-5">
          <GlassCard className="space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">存档文件夹设置</h2>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                选择游戏保存进度的文件夹后，可随时一键备份与还原（支持快捷变量路径）
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={saveDir}
                onChange={(e) => setSaveDir(e.target.value)}
                placeholder="选择或粘贴游戏的存档文件夹路径"
                className="ui-input min-w-[240px] flex-1 px-3 py-2 text-xs font-mono"
              />
              <button
                type="button"
                onClick={async () => {
                  const picked = await window.api.dialog.pickDirectory({
                    title: '选择游戏存档文件夹'
                  })
                  if (picked) setSaveDir(picked)
                }}
                className="ui-btn-secondary rounded-lg px-3.5 py-2 text-xs font-medium cursor-pointer"
              >
                浏览
              </button>
              <button
                type="button"
                disabled={savingForm}
                onClick={() => void handleSaveSaveDir()}
                className="accent-btn rounded-lg px-4 py-2 text-xs cursor-pointer"
              >
                保存路径
              </button>
              {saveDirCheck?.exists && (
                <button
                  type="button"
                  onClick={() => void window.api.shell.openPath(saveDirCheck.resolvedPath)}
                  className="ui-btn-secondary rounded-lg px-3.5 py-2 text-xs font-medium cursor-pointer"
                >
                  打开文件夹
                </button>
              )}
            </div>

            {saveDirCheck && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-[var(--text-muted)]">实际位置：</span>
                <span className="truncate font-mono text-[11px] text-[var(--text-secondary)]">
                  {saveDirCheck.resolvedPath}
                </span>
                <span
                  className={cn(
                    'rounded-full px-2.5 py-0.5 text-[11px] font-medium',
                    saveDirCheck.exists && saveDirCheck.isDirectory
                      ? 'ui-badge-success'
                      : 'ui-badge-danger'
                  )}
                >
                  {saveDirCheck.exists && saveDirCheck.isDirectory ? '文件夹有效' : '未找到该文件夹'}
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5 border-t border-[var(--glass-border)] pt-4">
              <input
                type="text"
                value={backupNote}
                onChange={(e) => setBackupNote(e.target.value)}
                placeholder="备份备注，例如：共通线结束 / 进入个人线前（可选）"
                className="ui-input min-w-[220px] flex-1 px-3 py-2 text-xs"
              />
              <button
                type="button"
                disabled={backingUp || !saveDir.trim()}
                onClick={() => void handleCreateBackup()}
                className="accent-btn flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs cursor-pointer"
              >
                <Archive className="h-3.5 w-3.5" />
                {backingUp ? '正在备份存档...' : '立即备份存档'}
              </button>
            </div>
          </GlassCard>

          <GlassCard>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                历史存档备份（{backupsQuery.data?.length ?? 0}）
              </h3>
              <span className="text-xs text-[var(--text-muted)]">
                还原前会自动备份当前进度，不用担心误操作丢档
              </span>
            </div>

            {!backupsQuery.data || backupsQuery.data.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--glass-border-strong)] py-12 text-center text-xs text-[var(--text-muted)]">
                暂无存档备份，设置好存档文件夹后点击上方按钮即可创建。
              </div>
            ) : (
              <div className="space-y-2.5">
                {backupsQuery.data.map((b) => (
                  <div
                    key={b.id}
                    className="glass-subtle flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-[var(--text-primary)]">
                          {formatDateTime(b.createdAt)}
                        </span>
                        <span className="rounded-full bg-[var(--surface-chip)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]">
                          {formatBytes(b.sizeBytes)}
                        </span>
                        {b.isAuto && (
                          <span className="ui-badge-warning rounded-full px-2 py-0.5 text-[10px] font-medium">
                            自动保护
                          </span>
                        )}
                      </div>
                      {b.note && (
                        <div className="mt-1 text-xs text-[var(--text-secondary)]">{b.note}</div>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={restoringId === b.id}
                        onClick={() => void handleRestoreBackup(b.id)}
                        className="accent-pill flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium transition hover:brightness-105 disabled:opacity-50 cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {restoringId === b.id ? '恢复中...' : '恢复此存档'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteBackup(b.id)}
                        className="rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)] cursor-pointer"
                        title="删除备份"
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

      {/* Tab 5: 游玩记录 */}
      {tab === 'sessions' && (
        <GlassCard>
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              游玩记录（最近 {sessionsQuery.data?.length ?? 0} 次）
            </h3>
            <span className="text-xs text-[var(--text-muted)]">
              累计 {formatPlaytime(game.totalPlaytimeSec)}
            </span>
          </div>
          {!sessionsQuery.data || sessionsQuery.data.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--glass-border-strong)] py-12 text-center text-xs text-[var(--text-muted)]">
              暂无游玩记录，点击上方「开始游玩」后会自动为你记录每次游玩时长。
            </div>
          ) : (
            <div className="space-y-2">
              {sessionsQuery.data.map((s) => (
                <div
                  key={s.id}
                  className="glass-subtle flex items-center justify-between px-4 py-3 text-xs"
                >
                  <div className="text-[var(--text-secondary)]">
                    {formatDateTime(s.startedAt)} ~ {formatDateTime(s.endedAt)}
                  </div>
                  <div className="font-semibold text-[var(--accent-color)]">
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
