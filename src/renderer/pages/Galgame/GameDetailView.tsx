import { useEffect, useRef, useState } from 'react'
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
  MoreHorizontal,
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
  RestoreBackupPlan,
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
  const [showMoreMenu, setShowMoreMenu] = useState(false)
  const [nowTs, setNowTs] = useState(() => Date.now())
  const moreMenuRef = useRef<HTMLDivElement | null>(null)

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
  const [restorePlan, setRestorePlan] = useState<RestoreBackupPlan | null>(null)

  useEffect(() => {
    setRestorePlan(null)
  }, [game.id, saveDir])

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

  // 更多操作菜单外部点击与 Esc 关闭
  useEffect(() => {
    if (!showMoreMenu) return
    const onPointerDown = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setShowMoreMenu(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowMoreMenu(false)
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [showMoreMenu])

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

  const handlePreviewRestore = async (backupId: string) => {
    if (saveDir.trim() !== game.saveDir) {
      pushToast('请先保存存档路径，再恢复备份', 'error')
      return
    }
    setRestoringId(backupId)
    try {
      setRestorePlan(await window.api.galgame.previewRestore(game.id, backupId))
    } catch (err) {
      pushToast(formatUserError(err, '无法读取存档，请确认备份文件完好'), 'error')
    } finally {
      setRestoringId(null)
    }
  }

  const handleRestoreBackup = async () => {
    if (!restorePlan) return
    setRestoringId(restorePlan.backupId)
    try {
      await window.api.galgame.restoreBackup(game.id, restorePlan)
      pushToast('存档已恢复（已自动生成恢复前保护备份）', 'success')
    } catch (err) {
      pushToast(formatUserError(err, '恢复存档失败，请确认备份文件完好'), 'error')
    } finally {
      void queryClient.invalidateQueries({ queryKey: ['galgame', 'backups', game.id] })
      setRestorePlan(null)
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

  const backdropUrl = game.bgUrl || game.coverUrl

  return (
    <div className="flex w-full flex-col gap-[var(--space-block)] pb-8">
      {/* 沉浸式主视觉区：模糊放大背景 + 底部渐变融入页面底色 */}
      <section className="relative rounded-[var(--r-lg)]">
        {backdropUrl ? (
          <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[var(--r-lg)]">
            <img
              src={backdropUrl}
              alt=""
              aria-hidden="true"
              className={cn(
                'h-full w-full object-cover object-center',
                masked
                  ? 'scale-125 opacity-35 blur-3xl'
                  : 'scale-110 opacity-65 blur-2xl'
              )}
            />
            <div className="detail-hero-scrim absolute inset-0" />
          </div>
        ) : (
          <div className="hero-empty-bg pointer-events-none absolute inset-0 rounded-[var(--r-lg)]" />
        )}

        <div className="relative z-10 flex flex-col gap-6 px-6 pt-5 pb-7 sm:px-8 sm:pt-6 sm:pb-8">
          {/* 顶部返回导航 */}
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onBack}
              className="detail-hero-control inline-flex h-9 cursor-pointer items-center gap-1.5 px-3.5 text-[length:var(--fs-label)] font-medium"
            >
              <ArrowLeft className="h-4 w-4" />
              返回 Galgame 库
            </button>
          </div>

          {/* 封面 + 标题 + 信息 + 操作栏 */}
          <div className="flex flex-col gap-6 sm:flex-row sm:items-stretch sm:gap-7">
            {/* 左侧 2:3 竖版海报 */}
            <button
              type="button"
              onClick={() => void handlePickImage('cover')}
              title="点击更换封面"
              className="poster-cover group relative aspect-[2/3] w-[152px] shrink-0 self-start cursor-pointer overflow-hidden rounded-[var(--r-md)] bg-[var(--surface-subtle)] text-left transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 sm:w-[168px]"
            >
              {game.coverUrl ? (
                <img
                  src={game.coverUrl}
                  alt={displayTitle}
                  className={cn(
                    'h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]',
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
                  <span className="flex items-center gap-1 rounded-[var(--r-sm)] bg-black/75 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
                    <EyeOff className="h-3.5 w-3.5" />
                    隐私模糊
                  </span>
                </div>
              ) : (
                <div className="absolute inset-x-0 bottom-0 flex items-center justify-center bg-black/60 py-1.5 text-xs font-medium text-white opacity-0 transition group-hover:opacity-100">
                  更换封面
                </div>
              )}
            </button>

            {/* 右侧标题、元数据与行动区（顶部与封面齐平，行动栏贴底对齐） */}
            <div className="flex min-w-0 flex-1 flex-col justify-between gap-5">
              <div className="flex flex-col gap-3.5">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h1 className="text-[length:var(--fs-h1)] leading-[1.2] font-bold tracking-tight text-[var(--text-primary)]">
                      {displayTitle}
                    </h1>
                    <span className="accent-pill rounded-full px-2.5 py-0.5 text-xs font-medium">
                      {PLAY_STATUS_LABELS[game.playStatus]}
                    </span>
                    {game.isNsfw && (
                      <span className="ui-badge-danger rounded-full px-2.5 py-0.5 text-xs font-medium">
                        隐私保护
                      </span>
                    )}
                  </div>
                  {game.originalTitle && game.originalTitle !== displayTitle && (
                    <p className="text-sm leading-snug text-[var(--text-muted)]">
                      {game.originalTitle}
                    </p>
                  )}
                </div>

                {/* 社团 · 发售日 · 游玩时长 */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[length:var(--fs-label)] text-[var(--text-secondary)]">
                  {game.developer && (
                    <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                      <Gamepad2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent-color)]" />
                      {game.developer}
                    </span>
                  )}
                  {game.developer && game.releaseDate && (
                    <span className="text-[var(--text-muted)]/60">·</span>
                  )}
                  {game.releaseDate && (
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                      {game.releaseDate}
                    </span>
                  )}
                  {(game.developer || game.releaseDate) && (
                    <span className="text-[var(--text-muted)]/60">·</span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--accent-color)]" />
                    已玩 {formatPlaytime(game.totalPlaytimeSec)}
                  </span>
                </div>

                {/* 作品标签预览 */}
                {game.tags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {game.tags.slice(0, 8).map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full bg-[var(--surface-chip)] px-2.5 py-1 text-xs leading-none text-[var(--text-secondary)]"
                      >
                        {tag}
                      </span>
                    ))}
                    {game.tags.length > 8 && (
                      <span className="rounded-full bg-[var(--surface-subtle)] px-2 py-1 text-xs leading-none text-[var(--text-muted)]">
                        +{game.tags.length - 8}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* 主操作行：唯一醒目主按钮 + 精简次级操作 + 更多菜单 */}
              <div className="flex flex-wrap items-center gap-2.5">
                {runningState ? (
                  <div className="ui-badge-success inline-flex h-10 items-center gap-2 rounded-[var(--r-sm)] px-5 text-sm font-semibold">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                    游玩中 · 本次 {runningMins} 分 {runningSecs} 秒
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={launching}
                    onClick={() => void handleLaunch()}
                    className="accent-btn inline-flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-[var(--r-sm)] px-6 text-sm shadow-sm"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    {launching
                      ? '正在启动...'
                      : game.launchConfig.mode === 'locale_emulator'
                        ? '转区开始游戏'
                        : '开始游戏'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setTab('saves')}
                  className={cn(
                    'inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-4 text-[length:var(--fs-label)] font-medium transition',
                    tab === 'saves' ? 'accent-pill' : 'detail-hero-control'
                  )}
                >
                  <Archive className="h-3.5 w-3.5" />
                  存档
                </button>

                <button
                  type="button"
                  onClick={() =>
                    void window.api.shell.openPath(game.workDir || game.exePath)
                  }
                  className="detail-hero-control inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 px-4 text-[length:var(--fs-label)] font-medium"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  文件夹
                </button>

                <button
                  type="button"
                  onClick={onOpenScraper}
                  className="detail-hero-control inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 px-4 text-[length:var(--fs-label)] font-medium"
                >
                  <AmberIcon className="h-3.5 w-3.5 text-[var(--accent-color)]" />
                  搜图与简介
                </button>

                {/* 更多操作下拉菜单 */}
                <div ref={moreMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setShowMoreMenu((prev) => !prev)}
                    className="detail-hero-control inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center"
                    title="更多操作"
                    aria-label="更多操作"
                    aria-expanded={showMoreMenu}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>

                  {showMoreMenu && (
                    <div className="kohaku-modal absolute right-0 z-30 mt-2 w-44 p-1.5 text-[length:var(--fs-label)]">
                      <button
                        type="button"
                        onClick={() => {
                          setShowMoreMenu(false)
                          void handlePickImage('cover')
                        }}
                        className="flex w-full cursor-pointer items-center gap-2 rounded-[var(--r-sm)] px-3 py-2 text-left text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
                      >
                        <ImagePlus className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                        更换封面
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowMoreMenu(false)
                          void handlePickImage('bg')
                        }}
                        className="flex w-full cursor-pointer items-center gap-2 rounded-[var(--r-sm)] px-3 py-2 text-left text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
                      >
                        <ImagePlus className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                        更换背景图
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowMoreMenu(false)
                          setTab('edit')
                        }}
                        className="flex w-full cursor-pointer items-center gap-2 rounded-[var(--r-sm)] px-3 py-2 text-left text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
                      >
                        <Edit3 className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                        编辑资料
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowMoreMenu(false)
                          setTab('launch')
                        }}
                        className="flex w-full cursor-pointer items-center gap-2 rounded-[var(--r-sm)] px-3 py-2 text-left text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
                      >
                        <Settings2 className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                        启动设置
                      </button>
                      <div className="my-1 border-t border-[var(--glass-border)]" />
                      <button
                        type="button"
                        onClick={() => {
                          setShowMoreMenu(false)
                          void handleDeleteGame()
                        }}
                        className="flex w-full cursor-pointer items-center gap-2 rounded-[var(--r-sm)] px-3 py-2 text-left text-[var(--danger-text)] transition hover:bg-[var(--danger-bg)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        移出库
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 子标签页导航（轻量下划线式，不与顶部主按钮争抢焦点） */}
      <nav
        aria-label="作品详情分区"
        className="flex flex-wrap items-center gap-1 border-b border-[var(--glass-border)]"
      >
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
                'relative inline-flex h-10 cursor-pointer items-center gap-1.5 px-3.5 text-sm font-medium transition',
                active
                  ? 'text-[var(--accent-text)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
              {active && (
                <span className="absolute right-2 bottom-0 left-2 h-0.5 rounded-full bg-[var(--accent-color)]" />
              )}
            </button>
          )
        })}
      </nav>

      {/* Tab 1: 作品概览（8:4 分栏：左栏简介与标签，右栏单张合并信息卡） */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 items-start gap-[var(--space-block)] lg:grid-cols-12">
          {/* 左栏（8 列）：故事简介 + 作品标签 */}
          <GlassCard padding="lg" className="flex flex-col gap-6 lg:col-span-8">
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[length:var(--fs-title)] font-semibold text-[var(--text-primary)]">
                  故事简介
                </h2>
                <button
                  type="button"
                  onClick={() => setTab('edit')}
                  className="cursor-pointer text-[length:var(--fs-label)] text-[var(--accent-text)] hover:underline"
                >
                  编辑
                </button>
              </div>
              {game.description ? (
                <p className="whitespace-pre-line text-sm leading-7 text-[var(--text-secondary)]">
                  {game.description}
                </p>
              ) : (
                <div className="flex flex-col items-start gap-3 rounded-[var(--r-md)] bg-[var(--surface-subtle)] p-5 text-sm text-[var(--text-muted)]">
                  <span>还没有填写这部作品的简介。</span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={onOpenScraper}
                      className="accent-pill cursor-pointer rounded-[var(--r-sm)] px-3 py-1.5 text-[length:var(--fs-label)] font-medium"
                    >
                      去全网搜简介
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('edit')}
                      className="ui-btn-secondary cursor-pointer rounded-[var(--r-sm)] px-3 py-1.5 text-[length:var(--fs-label)]"
                    >
                      手动填写
                    </button>
                  </div>
                </div>
              )}
            </section>

            <section className="flex flex-col gap-3 border-t border-[var(--glass-border)] pt-6">
              <div className="flex items-center gap-2">
                <Tag className="h-4 w-4 text-[var(--accent-color)]" />
                <h2 className="text-[length:var(--fs-title)] font-semibold text-[var(--text-primary)]">
                  作品标签
                </h2>
              </div>
              {game.tags.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {game.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full bg-[var(--surface-chip)] px-3 py-1 text-xs text-[var(--text-secondary)]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-[var(--text-muted)]">
                  暂无标签，可通过「搜图与简介」自动补全或前往「编辑资料」添加。
                </p>
              )}
            </section>
          </GlassCard>

          {/* 右栏（4 列）：单张卡片整合游玩概览 / 所属分组 / 作品信息 */}
          <GlassCard padding="lg" className="flex flex-col gap-5 lg:col-span-4">
            {/* 分区 1：游玩概览 */}
            <section className="flex flex-col gap-3.5">
              <h2 className="text-[length:var(--fs-title)] font-semibold text-[var(--text-primary)]">
                游玩概览
              </h2>

              <div className="grid grid-cols-2 gap-[var(--space-item)]">
                <div className="rounded-[var(--r-md)] bg-[var(--surface-subtle)] px-3.5 py-3">
                  <div className="text-xs text-[var(--text-muted)]">累计游玩</div>
                  <div className="mt-1 text-base font-bold text-[var(--text-primary)]">
                    {formatPlaytime(game.totalPlaytimeSec)}
                  </div>
                </div>
                <div className="rounded-[var(--r-md)] bg-[var(--surface-subtle)] px-3.5 py-3">
                  <div className="text-xs text-[var(--text-muted)]">启动方式</div>
                  <div className="mt-1 text-[length:var(--fs-label)] font-semibold text-[var(--text-primary)]">
                    {game.launchConfig.mode === 'locale_emulator' ? '转区启动' : '直接启动'}
                  </div>
                </div>
                <div className="col-span-2 flex items-center justify-between gap-3 rounded-[var(--r-md)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-[length:var(--fs-label)]">
                  <span className="text-[var(--text-muted)]">最近游玩</span>
                  <span className="font-medium text-[var(--text-primary)]">
                    {formatDateTime(game.lastPlayedAt)}
                  </span>
                </div>
              </div>

              {/* 游玩状态切换 */}
              <div className="flex flex-col gap-2 pt-0.5">
                <span className="text-xs text-[var(--text-muted)]">游玩状态</span>
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(PLAY_STATUS_LABELS) as GamePlayStatus[]).map((status) => {
                    const active = game.playStatus === status
                    return (
                      <button
                        key={status}
                        type="button"
                        onClick={() => void handleStatusChange(status)}
                        className={cn(
                          'cursor-pointer rounded-[var(--r-sm)] px-2.5 py-1 text-xs font-medium transition',
                          active
                            ? 'accent-pill font-semibold'
                            : 'bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                        )}
                      >
                        {PLAY_STATUS_LABELS[status]}
                      </button>
                    )
                  })}
                </div>
              </div>
            </section>

            {/* 分区 2：所属分组 */}
            {groups.length > 0 && (
              <section className="flex flex-col gap-3 border-t border-[var(--glass-border)] pt-5">
                <h2 className="text-[length:var(--fs-title)] font-semibold text-[var(--text-primary)]">
                  所属分组
                </h2>
                <div className="flex flex-wrap gap-1.5">
                  {groups.map((g) => {
                    const active = game.groupIds.includes(g.id)
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => void handleToggleGroup(g.id)}
                        className={cn(
                          'cursor-pointer rounded-[var(--r-sm)] px-3 py-1 text-[length:var(--fs-label)] font-medium transition',
                          active
                            ? 'accent-pill font-semibold'
                            : 'bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                        )}
                      >
                        {g.name}
                      </button>
                    )
                  })}
                </div>
              </section>
            )}

            {/* 分区 3：作品信息与外部条目 */}
            <section className="flex flex-col gap-3 border-t border-[var(--glass-border)] pt-5">
              <h2 className="text-[length:var(--fs-title)] font-semibold text-[var(--text-primary)]">
                作品信息
              </h2>
              <div className="space-y-2.5 text-[length:var(--fs-label)]">
                <div className="flex items-center justify-between gap-4">
                  <span className="shrink-0 text-[var(--text-muted)]">社团 / 开发商</span>
                  <span className="truncate font-medium text-[var(--text-primary)]">
                    {game.developer || '未填写'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="shrink-0 text-[var(--text-muted)]">发售日期</span>
                  <span className="font-medium text-[var(--text-primary)]">
                    {game.releaseDate || '未填写'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="shrink-0 text-[var(--text-muted)]">存档目录</span>
                  <button
                    type="button"
                    onClick={() => setTab('saves')}
                    className="cursor-pointer truncate font-medium text-[var(--accent-text)] hover:underline"
                  >
                    {game.saveDir ? '已设置 · 去管理' : '未设置 · 去设置'}
                  </button>
                </div>
              </div>

              {(game.vndbId || game.bangumiId || game.ymgalId) && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {game.vndbId && (
                    <button
                      type="button"
                      onClick={() =>
                        void window.api.shell.openExternal(`https://vndb.org/${game.vndbId}`)
                      }
                      className="ui-btn-secondary inline-flex cursor-pointer items-center gap-1 rounded-[var(--r-sm)] px-2.5 py-1.5 text-xs font-medium"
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
                      className="ui-btn-secondary inline-flex cursor-pointer items-center gap-1 rounded-[var(--r-sm)] px-2.5 py-1.5 text-xs font-medium"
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
                      className="ui-btn-secondary inline-flex cursor-pointer items-center gap-1 rounded-[var(--r-sm)] px-2.5 py-1.5 text-xs font-medium"
                    >
                      YMGal <ExternalLink className="h-3 w-3" />
                    </button>
                  )}
                </div>
              )}
            </section>
          </GlassCard>
        </div>
      )}

      {/* Tab 2: 编辑资料 */}
      {tab === 'edit' && (
        <GlassCard className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--glass-border)] pb-3.5">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">编辑作品资料</h2>
              <p className="mt-0.5 text-[length:var(--fs-label)] text-[var(--text-muted)]">
                可手动修改展示信息，也可以点右上角「搜图与简介」自动补全
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handlePickImage('cover')}
                className="ui-btn-secondary flex items-center gap-1.5 rounded-[var(--r-sm)] px-3 py-1.5 text-[length:var(--fs-label)] cursor-pointer"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                更换封面
              </button>
              <button
                type="button"
                onClick={onOpenScraper}
                className="accent-pill flex items-center gap-1.5 rounded-[var(--r-sm)] px-3 py-1.5 text-[length:var(--fs-label)] font-medium cursor-pointer"
              >
                <AmberIcon className="h-3.5 w-3.5" />
                搜图与简介
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-[length:var(--fs-label)] font-medium text-[var(--text-secondary)]">
                显示名称（留空使用原标题）
              </label>
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder={game.title}
                className="ui-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-[length:var(--fs-label)] font-medium text-[var(--text-secondary)]">
                社团 / 开发商
              </label>
              <input
                type="text"
                value={developer}
                onChange={(e) => setDeveloper(e.target.value)}
                placeholder="例如：柚子社"
                className="ui-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-[length:var(--fs-label)] font-medium text-[var(--text-secondary)]">
                发售日期
              </label>
              <input
                type="text"
                value={releaseDate}
                onChange={(e) => setReleaseDate(e.target.value)}
                placeholder="例如：2024-06-28"
                className="ui-input w-full px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-[length:var(--fs-label)] font-medium text-[var(--text-secondary)]">
              标签（多个标签用逗号隔开）
            </label>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="纯爱, 校园, 治愈"
              className="ui-input w-full px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-[length:var(--fs-label)] font-medium text-[var(--text-secondary)]">
              作品简介
            </label>
            <textarea
              rows={6}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="写一点关于这部作品的故事简介或个人印象..."
              className="ui-input w-full resize-none p-3 text-sm leading-relaxed"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--glass-border)] pt-4">
            <label className="flex cursor-pointer items-center gap-2 text-[length:var(--fs-label)] text-[var(--text-secondary)]">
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
                className="ui-btn-secondary rounded-[var(--r-sm)] px-4 py-2 text-[length:var(--fs-label)] cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                disabled={savingForm}
                onClick={() => void handleSaveDetails()}
                className="accent-btn flex items-center gap-1.5 rounded-[var(--r-sm)] px-4 py-2 text-[length:var(--fs-label)] cursor-pointer"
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
            <h2 className="text-base font-semibold text-[var(--text-primary)]">启动设置</h2>
            <p className="mt-0.5 text-[length:var(--fs-label)] text-[var(--text-muted)]">
              设置游戏主程序与日区转码启动方式
            </p>
          </div>

          <div>
            <label className="mb-1.5 block text-[length:var(--fs-label)] font-medium text-[var(--text-secondary)]">
              游戏主程序
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={exePath}
                onChange={(e) => setExePath(e.target.value)}
                className="ui-input min-w-0 flex-1 px-3 py-2 text-[length:var(--fs-label)] font-mono"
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
                className="ui-btn-secondary rounded-[var(--r-sm)] px-3.5 py-2 text-[length:var(--fs-label)] font-medium cursor-pointer"
              >
                浏览
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-[length:var(--fs-label)] font-medium text-[var(--text-secondary)]">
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
                className="ui-input w-full px-3 py-2 text-sm"
              >
                <option value="direct">直接启动</option>
                <option value="locale_emulator">日区转码启动（Locale Emulator）</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-[length:var(--fs-label)] font-medium text-[var(--text-secondary)]">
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
                className="ui-input w-full px-3 py-2 text-sm disabled:opacity-45"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-[length:var(--fs-label)] text-[var(--text-secondary)]">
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
          <div className="rounded-[var(--r-md)] bg-[var(--surface-subtle)]">
            <button
              type="button"
              onClick={() => setShowAdvancedLaunch((prev) => !prev)}
              className="flex w-full items-center justify-between px-4 py-3 text-[length:var(--fs-label)] font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] cursor-pointer"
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
                    <label className="mb-1.5 block text-[length:var(--fs-label)] text-[var(--text-secondary)]">
                      游戏文件夹（留空默认取主程序所在目录）
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={workDir}
                        onChange={(e) => setWorkDir(e.target.value)}
                        className="ui-input min-w-0 flex-1 px-3 py-2 text-[length:var(--fs-label)] font-mono"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const picked = await window.api.dialog.pickDirectory({
                            title: '选择游戏文件夹'
                          })
                          if (picked) setWorkDir(picked)
                        }}
                        className="ui-btn-secondary rounded-[var(--r-sm)] px-3 py-2 text-[length:var(--fs-label)] cursor-pointer"
                      >
                        浏览
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-[length:var(--fs-label)] text-[var(--text-secondary)]">
                      实际计时程序名（遇到启动器无法自动计时时填写）
                    </label>
                    <input
                      type="text"
                      value={monitorProcName}
                      onChange={(e) => setMonitorProcName(e.target.value)}
                      placeholder="例如：BGI.exe 或 SiglusEngine.exe"
                      className="ui-input w-full px-3 py-2 text-[length:var(--fs-label)] font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-[length:var(--fs-label)] text-[var(--text-secondary)]">
                    附加启动参数（可选）
                  </label>
                  <input
                    type="text"
                    value={launchConfig.extraArgs}
                    onChange={(e) =>
                      setLaunchConfig({ ...launchConfig, extraArgs: e.target.value })
                    }
                    placeholder="例如：-windowed"
                    className="ui-input w-full px-3 py-2 text-[length:var(--fs-label)] font-mono"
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
              className="accent-btn flex items-center gap-1.5 rounded-[var(--r-sm)] px-5 py-2 text-[length:var(--fs-label)] cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              {savingForm ? '保存中...' : '保存启动设置'}
            </button>
          </div>
        </GlassCard>
      )}

      {/* Tab 4: 存档备份 */}
      {tab === 'saves' && (
        <div className="space-y-6">
          <GlassCard className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[var(--text-primary)]">存档文件夹设置</h2>
              <p className="mt-0.5 text-[length:var(--fs-label)] text-[var(--text-muted)]">
                请选择游戏专用的存档文件夹。恢复时会按快照替换文件夹内容，请先退出游戏。
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={saveDir}
                onChange={(e) => setSaveDir(e.target.value)}
                placeholder="选择或粘贴游戏的存档文件夹路径"
                className="ui-input min-w-[240px] flex-1 px-3 py-2 text-[length:var(--fs-label)] font-mono"
              />
              <button
                type="button"
                onClick={async () => {
                  const picked = await window.api.dialog.pickDirectory({
                    title: '选择游戏存档文件夹'
                  })
                  if (picked) setSaveDir(picked)
                }}
                className="ui-btn-secondary rounded-[var(--r-sm)] px-3.5 py-2 text-[length:var(--fs-label)] font-medium cursor-pointer"
              >
                浏览
              </button>
              <button
                type="button"
                disabled={savingForm}
                onClick={() => void handleSaveSaveDir()}
                className="accent-btn rounded-[var(--r-sm)] px-4 py-2 text-[length:var(--fs-label)] cursor-pointer"
              >
                保存路径
              </button>
              {saveDirCheck?.exists && (
                <button
                  type="button"
                  onClick={() => void window.api.shell.openPath(saveDirCheck.resolvedPath)}
                  className="ui-btn-secondary rounded-[var(--r-sm)] px-3.5 py-2 text-[length:var(--fs-label)] font-medium cursor-pointer"
                >
                  打开文件夹
                </button>
              )}
            </div>

            {saveDirCheck && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-[var(--text-muted)]">实际位置：</span>
                <span className="truncate font-mono text-xs text-[var(--text-secondary)]">
                  {saveDirCheck.resolvedPath}
                </span>
                <span
                  className={cn(
                    'rounded-full px-2.5 py-0.5 text-xs font-medium',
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
                className="ui-input min-w-[220px] flex-1 px-3 py-2 text-sm"
              />
              <button
                type="button"
                disabled={backingUp || !saveDir.trim()}
                onClick={() => void handleCreateBackup()}
                className="accent-btn flex items-center gap-1.5 rounded-[var(--r-sm)] px-4 py-2 text-[length:var(--fs-label)] cursor-pointer"
              >
                <Archive className="h-3.5 w-3.5" />
                {backingUp ? '正在备份存档...' : '立即备份存档'}
              </button>
            </div>
          </GlassCard>

          <GlassCard>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                历史存档备份（{backupsQuery.data?.length ?? 0}）
              </h3>
              <span className="text-xs text-[var(--text-muted)]">
                还原前会自动备份当前进度，不用担心误操作丢档
              </span>
            </div>

            {!backupsQuery.data || backupsQuery.data.length === 0 ? (
              <div className="rounded-[var(--r-md)] bg-[var(--surface-subtle)] py-12 text-center text-sm text-[var(--text-muted)]">
                暂无存档备份，设置好存档文件夹后点击上方按钮即可创建。
              </div>
            ) : (
              <div className="space-y-3">
                {backupsQuery.data.map((b) => (
                  <div
                    key={b.id}
                    className="glass-subtle flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[var(--text-primary)]">
                          {formatDateTime(b.createdAt)}
                        </span>
                        <span className="rounded-full bg-[var(--surface-chip)] px-2 py-0.5 text-xs text-[var(--text-secondary)]">
                          {formatBytes(b.sizeBytes)}
                        </span>
                        {b.isAuto && (
                          <span className="ui-badge-warning rounded-full px-2 py-0.5 text-xs font-medium">
                            自动保护
                          </span>
                        )}
                      </div>
                      {b.note && (
                        <div className="mt-1 text-[length:var(--fs-label)] text-[var(--text-secondary)]">{b.note}</div>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {restorePlan?.backupId === b.id ? (
                        <button
                          type="button"
                          disabled={restoringId !== null}
                          onClick={() => setRestorePlan(null)}
                          className="ui-btn-secondary rounded-[var(--r-sm)] px-3 py-1.5 text-xs"
                        >
                          取消
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={restoringId !== null}
                          onClick={() => void handlePreviewRestore(b.id)}
                          className="accent-pill flex items-center gap-1 rounded-[var(--r-sm)] px-3 py-1.5 text-[length:var(--fs-label)] font-medium transition hover:brightness-105 disabled:opacity-50 cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          {restoringId === b.id ? '读取中...' : '恢复此存档'}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={restoringId !== null || restorePlan?.backupId === b.id}
                        onClick={() => void handleDeleteBackup(b.id)}
                        className="rounded-[var(--r-sm)] p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)] cursor-pointer"
                        title="删除备份"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {restorePlan?.backupId === b.id && (
                      <div className="w-full space-y-2 border-t border-[var(--glass-border)] pt-3 text-xs text-[var(--text-secondary)]">
                        <p className="break-all">
                          将自动备份当前进度，再用此快照替换 {restorePlan.resolvedPath} 的内容。
                        </p>
                        {restorePlan.extraFiles.length > 0 && (
                          <>
                            <p>以下文件不在快照中。请勾选需要原地保留的文件，其余文件仅保留在保护备份中。</p>
                            <div className="max-h-44 space-y-1 overflow-y-auto">
                              {restorePlan.extraFiles.map((file) => (
                                <label key={file} className="flex items-center gap-2 break-all py-1">
                                  <input
                                    type="checkbox"
                                    disabled={restoringId !== null}
                                    checked={restorePlan.keepFiles.includes(file)}
                                    onChange={(e) => setRestorePlan({
                                      ...restorePlan,
                                      keepFiles: e.target.checked
                                        ? [...restorePlan.keepFiles, file]
                                        : restorePlan.keepFiles.filter((name) => name !== file)
                                    })}
                                  />
                                  {file}
                                </label>
                              ))}
                            </div>
                          </>
                        )}
                        <button
                          type="button"
                          disabled={restoringId !== null}
                          onClick={() => void handleRestoreBackup()}
                          className="accent-btn rounded-[var(--r-sm)] px-3 py-1.5 text-[length:var(--fs-label)] disabled:opacity-50 cursor-pointer"
                        >
                          {restoringId === b.id ? '恢复中...' : '确认恢复'}
                        </button>
                      </div>
                    )}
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
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              游玩记录（最近 {sessionsQuery.data?.length ?? 0} 次）
            </h3>
            <span className="text-xs text-[var(--text-muted)]">
              累计 {formatPlaytime(game.totalPlaytimeSec)}
            </span>
          </div>
          {!sessionsQuery.data || sessionsQuery.data.length === 0 ? (
            <div className="rounded-[var(--r-md)] bg-[var(--surface-subtle)] py-12 text-center text-sm text-[var(--text-muted)]">
              暂无游玩记录，点击上方「开始游玩」后会自动为你记录每次游玩时长。
            </div>
          ) : (
            <div className="space-y-2.5">
              {sessionsQuery.data.map((s) => (
                <div
                  key={s.id}
                  className="glass-subtle flex items-center justify-between px-4 py-3 text-[length:var(--fs-label)]"
                >
                  <div className="text-[var(--text-secondary)]">
                    {formatDateTime(s.startedAt)} ~ {formatDateTime(s.endedAt)}
                  </div>
                  <div className="font-semibold text-[var(--accent-text)]">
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
