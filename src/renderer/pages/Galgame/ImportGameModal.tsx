import { useEffect, useState } from 'react'
import { FolderOpen, FileCode2, X } from 'lucide-react'
import type { GameGroup, GamePlayStatus, GameRecord } from '@shared/types'
import { AmberIcon } from '@renderer/components/AmberIcon'
import { ModalOverlay } from '@renderer/components/ModalOverlay'
import { cn } from '@renderer/lib/cn'
import { useAppStore } from '@renderer/stores/useAppStore'
import { formatUserError } from '@shared/utils/error-message'
import { PLAY_STATUS_LABELS } from './utils'

interface ImportGameModalProps {
  open: boolean
  initialPath: string | null
  groups: GameGroup[]
  onClose: () => void
  onCreated: (game: GameRecord, openScraper: boolean) => void
}

export function ImportGameModal({
  open,
  initialPath,
  groups,
  onClose,
  onCreated
}: ImportGameModalProps) {
  const pushToast = useAppStore((s) => s.pushToast)

  const [title, setTitle] = useState('')
  const [exePath, setExePath] = useState('')
  const [workDir, setWorkDir] = useState('')
  const [saveDir, setSaveDir] = useState('')
  const [candidates, setCandidates] = useState<string[]>([])
  const [playStatus, setPlayStatus] = useState<GamePlayStatus>('unplayed')
  const [isNsfw, setIsNsfw] = useState(true)
  const [selectedGroups, setSelectedGroups] = useState<string[]>([])
  const [openScraperAfter, setOpenScraperAfter] = useState(true)
  const [submitting, setSubmitting] = useState(false)

  const inspectPath = async (targetPath: string) => {
    try {
      const info = await window.api.galgame.inspectImport(targetPath)
      setTitle((prev) => prev.trim() || info.suggestedTitle)
      setWorkDir(info.workDir)
      setCandidates(info.candidates)
      if (info.exePath) {
        setExePath(info.exePath)
      } else {
        pushToast('文件夹内未自动识别到启动程序，请手动选择', 'info')
      }
    } catch (err) {
      pushToast(formatUserError(err, '读取游戏目录失败，请重新选择'), 'error')
    }
  }

  useEffect(() => {
    if (!open) return
    setTitle('')
    setExePath('')
    setWorkDir('')
    setSaveDir('')
    setCandidates([])
    setPlayStatus('unplayed')
    setIsNsfw(true)
    setSelectedGroups([])
    setOpenScraperAfter(true)

    if (initialPath) {
      void inspectPath(initialPath)
    }
  }, [open, initialPath])

  if (!open) return null

  const handlePickExe = async () => {
    const picked = await window.api.dialog.pickFile({
      title: '选择游戏主程序',
      filters: [{ name: '可执行文件', extensions: ['exe', 'bat', 'lnk'] }]
    })
    if (picked) {
      setTitle('')
      await inspectPath(picked)
    }
  }

  const handlePickFolder = async () => {
    const picked = await window.api.dialog.pickDirectory({
      title: '选择游戏文件夹'
    })
    if (picked) {
      setTitle('')
      await inspectPath(picked)
    }
  }

  const handlePickSaveDir = async () => {
    const picked = await window.api.dialog.pickDirectory({
      title: '选择游戏存档文件夹'
    })
    if (picked) setSaveDir(picked)
  }

  const toggleGroup = (groupId: string) => {
    setSelectedGroups((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    )
  }

  const handleSubmit = async () => {
    if (!title.trim()) {
      pushToast('请填写游戏标题', 'error')
      return
    }
    if (!exePath.trim()) {
      pushToast('请选择游戏主程序', 'error')
      return
    }
    setSubmitting(true)
    try {
      const created = await window.api.galgame.createGame({
        title: title.trim(),
        exePath: exePath.trim(),
        workDir: workDir.trim() || null,
        saveDir: saveDir.trim() || null,
        playStatus,
        isNsfw,
        groupIds: selectedGroups
      })
      pushToast(`已导入《${created.title}》`, 'success')
      onCreated(created, openScraperAfter)
    } catch (err) {
      pushToast(formatUserError(err, '导入游戏失败，请稍后重试'), 'error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <ModalOverlay onClose={onClose} closeDisabled={submitting}>
      <div className="kohaku-modal flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-4 border-b border-[var(--glass-border)] px-6 py-5">
          <h2 className="text-[length:var(--fs-h2)] leading-snug font-semibold text-[var(--text-primary)]">
            导入本地游戏
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[var(--r-sm)] text-[var(--text-muted)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            title="关闭"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
          {/* 快捷选择入口 */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => void handlePickExe()}
              className="ui-btn-secondary flex items-center justify-center gap-2 rounded-[var(--r-sm)] px-3.5 py-3 text-[length:var(--fs-label)] font-medium cursor-pointer"
            >
              <FileCode2 className="h-4 w-4 text-[var(--accent-color)]" />
              选择游戏主程序
            </button>
            <button
              type="button"
              onClick={() => void handlePickFolder()}
              className="ui-btn-secondary flex items-center justify-center gap-2 rounded-[var(--r-sm)] px-3.5 py-3 text-[length:var(--fs-label)] font-medium cursor-pointer"
            >
              <FolderOpen className="h-4 w-4 text-[var(--accent-color)]" />
              选择游戏文件夹
            </button>
          </div>

          <div>
            <label className="mb-1.5 block text-[length:var(--fs-label)] font-medium text-[var(--text-secondary)]">
              游戏标题 *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：月姬"
              className="ui-input w-full px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-[length:var(--fs-label)] font-medium text-[var(--text-secondary)]">
              游戏主程序 *
            </label>
            <input
              type="text"
              value={exePath}
              onChange={(e) => setExePath(e.target.value)}
              placeholder="D:\Games\Tsukihime\Tsukihime.exe"
              className="ui-input w-full px-3 py-2 text-[length:var(--fs-label)] font-mono"
            />
            {candidates.length > 1 && (
              <div className="mt-2">
                <span className="text-xs text-[var(--text-muted)]">
                  检测到多个启动程序，可点击切换：
                </span>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {candidates.map((c) => {
                    const name = c.split(/[\\/]/).pop() || c
                    const active = c === exePath
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setExePath(c)}
                        className={cn(
                          'rounded-[var(--r-sm)] px-2.5 py-1 text-xs transition cursor-pointer',
                          active ? 'accent-btn' : 'ui-btn-secondary'
                        )}
                      >
                        {name}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-[length:var(--fs-label)] font-medium text-[var(--text-secondary)]">
                游戏文件夹（可选）
              </label>
              <input
                type="text"
                value={workDir}
                onChange={(e) => setWorkDir(e.target.value)}
                placeholder="留空默认取主程序所在目录"
                className="ui-input w-full px-3 py-2 text-[length:var(--fs-label)] font-mono"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-[length:var(--fs-label)] font-medium text-[var(--text-secondary)]">
                游玩状态
              </label>
              <select
                value={playStatus}
                onChange={(e) => setPlayStatus(e.target.value as GamePlayStatus)}
                className="ui-input w-full px-3 py-2 text-sm"
              >
                {(Object.keys(PLAY_STATUS_LABELS) as GamePlayStatus[]).map((status) => (
                  <option key={status} value={status}>
                    {PLAY_STATUS_LABELS[status]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-[length:var(--fs-label)] font-medium text-[var(--text-secondary)]">
              存档文件夹（可选，用于一键备份存档）
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={saveDir}
                onChange={(e) => setSaveDir(e.target.value)}
                placeholder="可稍后再设置"
                className="ui-input min-w-0 flex-1 px-3 py-2 text-[length:var(--fs-label)] font-mono"
              />
              <button
                type="button"
                onClick={() => void handlePickSaveDir()}
                className="ui-btn-secondary rounded-[var(--r-sm)] px-3.5 py-2 text-[length:var(--fs-label)] font-medium cursor-pointer"
              >
                浏览
              </button>
            </div>
          </div>

          {groups.length > 0 && (
            <div>
              <label className="mb-1.5 block text-[length:var(--fs-label)] font-medium text-[var(--text-secondary)]">
                加入分组
              </label>
              <div className="flex flex-wrap gap-2">
                {groups.map((g) => {
                  const active = selectedGroups.includes(g.id)
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => toggleGroup(g.id)}
                      className={cn(
                        'rounded-full px-3 py-1 text-[length:var(--fs-label)] transition cursor-pointer',
                        active ? 'accent-btn' : 'ui-btn-secondary'
                      )}
                    >
                      {g.name}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-2.5 pt-1 text-[length:var(--fs-label)] text-[var(--text-secondary)]">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={isNsfw}
                onChange={(e) => setIsNsfw(e.target.checked)}
                className="accent-[var(--accent-color)]"
              />
              隐私保护条目（开启顶部「隐私模糊」时自动遮罩封面）
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={openScraperAfter}
                onChange={(e) => setOpenScraperAfter(e.target.checked)}
                className="accent-[var(--accent-color)]"
              />
              <AmberIcon className="h-3.5 w-3.5 text-[var(--accent-color)]" />
              导入后自动搜索封面与作品简介
            </label>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-[var(--glass-border)] px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="ui-btn-secondary rounded-[var(--r-sm)] px-4 py-2 text-[length:var(--fs-label)] cursor-pointer"
          >
            取消
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSubmit()}
            className="accent-btn rounded-[var(--r-sm)] px-5 py-2 text-[length:var(--fs-label)] shadow-sm cursor-pointer"
          >
            {submitting ? '导入中...' : '确认导入'}
          </button>
        </div>
      </div>
    </ModalOverlay>
  )
}
