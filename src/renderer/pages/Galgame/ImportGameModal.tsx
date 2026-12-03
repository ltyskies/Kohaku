import { useEffect, useState } from 'react'
import { FolderOpen, FileCode2, X } from 'lucide-react'
import type { GameGroup, GamePlayStatus, GameRecord } from '@shared/types'
import { AmberIcon } from '@renderer/components/AmberIcon'
import { useAppStore } from '@renderer/stores/useAppStore'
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
        pushToast('该目录下未自动发现 .exe，请手动选择启动程序', 'info')
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '解析路径失败', 'error')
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
      title: '选择 Galgame 可执行文件',
      filters: [{ name: '可执行文件', extensions: ['exe', 'bat', 'lnk'] }]
    })
    if (picked) {
      setTitle('')
      await inspectPath(picked)
    }
  }

  const handlePickFolder = async () => {
    const picked = await window.api.dialog.pickDirectory({
      title: '选择 Galgame 安装目录'
    })
    if (picked) {
      setTitle('')
      await inspectPath(picked)
    }
  }

  const handlePickSaveDir = async () => {
    const picked = await window.api.dialog.pickDirectory({
      title: '选择游戏存档目录'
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
      pushToast('请选择游戏启动 .exe 文件', 'error')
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
      pushToast(err instanceof Error ? err.message : '导入失败', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-y-0 right-0 left-[var(--sidebar-width,228px)] z-50 flex items-center justify-center bg-black/55 p-6 backdrop-blur-sm transition-[left] duration-200">
      <div className="glass-surface flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--glass-border)] px-5 py-3.5">
          <h2 className="text-base font-semibold">导入本地 Galgame</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[var(--text-muted)] transition hover:bg-white/10 hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
          {/* 快捷选择入口 */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => void handlePickExe()}
              className="glass-subtle flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium transition hover:border-[var(--accent-color)]"
            >
              <FileCode2 className="h-4 w-4 text-[var(--accent-color)]" />
              选择游戏 .exe
            </button>
            <button
              type="button"
              onClick={() => void handlePickFolder()}
              className="glass-subtle flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium transition hover:border-[var(--accent-color)]"
            >
              <FolderOpen className="h-4 w-4 text-[var(--accent-color)]" />
              扫描游戏目录
            </button>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              游戏标题 *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：月姬"
              className="w-full rounded-lg border border-[var(--glass-border)] bg-black/20 px-3 py-2 text-sm outline-none focus:border-[var(--accent-color)]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              可执行文件路径 (.exe) *
            </label>
            <input
              type="text"
              value={exePath}
              onChange={(e) => setExePath(e.target.value)}
              placeholder="D:\Games\Tsukihime\Tsukihime.exe"
              className="w-full rounded-lg border border-[var(--glass-border)] bg-black/20 px-3 py-2 text-xs font-mono outline-none focus:border-[var(--accent-color)]"
            />
            {candidates.length > 1 && (
              <div className="mt-2">
                <span className="text-[11px] text-[var(--text-muted)]">
                  目录内检测到多个可执行文件，点击切换：
                </span>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {candidates.map((c) => {
                    const name = c.split(/[\\/]/).pop() || c
                    const active = c === exePath
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setExePath(c)}
                        className={`rounded-md px-2 py-1 text-[11px] transition ${
                          active
                            ? 'bg-[var(--accent-color)] text-white'
                            : 'bg-white/10 text-[var(--text-secondary)] hover:bg-white/15'
                        }`}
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
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                工作目录（可选）
              </label>
              <input
                type="text"
                value={workDir}
                onChange={(e) => setWorkDir(e.target.value)}
                placeholder="默认取 .exe 所在目录"
                className="w-full rounded-lg border border-[var(--glass-border)] bg-black/20 px-3 py-2 text-xs font-mono outline-none focus:border-[var(--accent-color)]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                游玩状态
              </label>
              <select
                value={playStatus}
                onChange={(e) => setPlayStatus(e.target.value as GamePlayStatus)}
                className="w-full rounded-lg border border-[var(--glass-border)] bg-black/30 px-3 py-2 text-xs outline-none focus:border-[var(--accent-color)]"
              >
                {(Object.keys(PLAY_STATUS_LABELS) as GamePlayStatus[]).map((status) => (
                  <option key={status} value={status} className="bg-zinc-900 text-white">
                    {PLAY_STATUS_LABELS[status]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              存档目录（支持 %APPDATA% 等环境变量，可选）
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={saveDir}
                onChange={(e) => setSaveDir(e.target.value)}
                placeholder="例如：%APPDATA%\TYPE-MOON\Tsukihime"
                className="min-w-0 flex-1 rounded-lg border border-[var(--glass-border)] bg-black/20 px-3 py-2 text-xs font-mono outline-none focus:border-[var(--accent-color)]"
              />
              <button
                type="button"
                onClick={() => void handlePickSaveDir()}
                className="rounded-lg border border-[var(--glass-border)] bg-white/5 px-3 py-2 text-xs hover:bg-white/10"
              >
                浏览
              </button>
            </div>
          </div>

          {groups.length > 0 && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                加入自定义分组
              </label>
              <div className="flex flex-wrap gap-2">
                {groups.map((g) => {
                  const active = selectedGroups.includes(g.id)
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => toggleGroup(g.id)}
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

          <div className="flex flex-wrap items-center gap-5 pt-1 text-xs text-[var(--text-secondary)]">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={isNsfw}
                onChange={(e) => setIsNsfw(e.target.checked)}
                className="accent-[var(--accent-color)]"
              />
              标记为 NSFW（启用安全模式遮罩）
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={openScraperAfter}
                onChange={(e) => setOpenScraperAfter(e.target.checked)}
                className="accent-[var(--accent-color)]"
              />
              <AmberIcon className="h-3.5 w-3.5 text-[var(--accent-color)]" />
              导入后立即多源搜索元数据
            </label>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-[var(--glass-border)] px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-4 py-2 text-xs text-[var(--text-secondary)] hover:bg-white/10"
          >
            取消
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSubmit()}
            className="rounded-lg bg-[var(--accent-color)] px-4 py-2 text-xs font-medium text-white shadow transition hover:brightness-110 disabled:opacity-50"
          >
            {submitting ? '导入中...' : '确认导入'}
          </button>
        </div>
      </div>
    </div>
  )
}
