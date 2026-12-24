import {
  CheckCircle2,
  Download,
  FolderOpen,
  Loader2,
  RotateCw,
  Trash2,
  X,
  XCircle
} from 'lucide-react'
import { ModalOverlay } from '@renderer/components/ModalOverlay'
import { useDownloadStore } from '@renderer/stores/useDownloadStore'
import type { BtDownloadTask } from '@shared/types'

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB'
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '0 KB/s'
  if (bytesPerSec >= 1024 * 1024) {
    return `${(bytesPerSec / (1024 * 1024)).toFixed(2)} MB/s`
  }
  return `${Math.max(1, Math.round(bytesPerSec / 1024))} KB/s`
}

function getStateMeta(state: BtDownloadTask['state']): {
  label: string
  className: string
} {
  switch (state) {
    case 'queued':
      return {
        label: '排队中',
        className: 'bg-[var(--surface-chip)] text-[var(--text-secondary)]'
      }
    case 'fetching_metadata':
      return {
        label: '解析资源中',
        className: 'accent-pill'
      }
    case 'downloading':
      return {
        label: '下载中',
        className: 'accent-pill'
      }
    case 'completed':
      return {
        label: '已完成',
        className: 'ui-badge-success'
      }
    case 'failed':
      return {
        label: '失败',
        className: 'ui-badge-danger'
      }
    case 'cancelled':
      return {
        label: '已取消',
        className: 'bg-[var(--surface-chip)] text-[var(--text-muted)]'
      }
  }
}

export function DownloadManagerModal() {
  const tasks = useDownloadStore((s) => s.tasks)
  const managerOpen = useDownloadStore((s) => s.managerOpen)
  const closeManager = useDownloadStore((s) => s.closeManager)

  if (!managerOpen) return null

  const activeCount = tasks.filter(
    (t) =>
      t.state === 'queued' ||
      t.state === 'fetching_metadata' ||
      t.state === 'downloading'
  ).length
  const finishedCount = tasks.length - activeCount
  const sortedTasks = [...tasks].reverse()

  return (
    <ModalOverlay onClose={closeManager}>
      <div className="kohaku-modal flex max-h-[82vh] w-full max-w-2xl flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-4 border-b border-[var(--glass-border)] px-6 py-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-[var(--text-primary)]">
              <Download className="h-4 w-4 text-[var(--accent-color)]" />
              批量下载任务
              {tasks.length > 0 && (
                <span className="rounded-full bg-[var(--surface-chip)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                  进行中 {activeCount} / 共 {tasks.length}
                </span>
              )}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              后台并行下载番剧剧集，下载完成后可直接打开本地目录观看
            </p>
          </div>

          <div className="flex items-center gap-2">
            {finishedCount > 0 && (
              <button
                type="button"
                onClick={() => void window.api.anime.clearFinishedBtDownloads()}
                className="ui-btn-secondary flex cursor-pointer items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium"
              >
                <Trash2 className="h-3.5 w-3.5" />
                清理已结束
              </button>
            )}
            <button
              type="button"
              onClick={closeManager}
              className="ui-btn-secondary cursor-pointer rounded-xl p-1.5"
              title="关闭"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto px-6 py-4">
          {sortedTasks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--glass-border-strong)] py-14 text-center text-xs text-[var(--text-muted)]">
              当前没有下载任务。可以在番剧详情页点击「下载」勾选剧集并选择片源开始批量下载。
            </div>
          ) : (
            sortedTasks.map((task) => {
              const meta = getStateMeta(task.state)
              const pct = Math.min(100, Math.round(task.progress * 100))
              const isRunning =
                task.state === 'queued' ||
                task.state === 'fetching_metadata' ||
                task.state === 'downloading'

              return (
                <div
                  key={task.id}
                  className="space-y-2 rounded-xl border border-[var(--glass-border)] bg-[var(--surface-subtle)] p-3.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {task.subjectTitle}
                        </span>
                        <span className="rounded-md bg-[var(--surface-chip)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-primary)]">
                          {task.episodeLabel}
                        </span>
                        {task.subgroup && (
                          <span className="accent-pill rounded-md px-1.5 py-0.5 text-[10px]">
                            {task.subgroup}
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium ${meta.className}`}
                        >
                          {(task.state === 'fetching_metadata' ||
                            task.state === 'downloading') && (
                            <Loader2 className="h-2.5 w-2.5 animate-spin" />
                          )}
                          {task.state === 'completed' && (
                            <CheckCircle2 className="h-2.5 w-2.5" />
                          )}
                          {task.state === 'failed' && <XCircle className="h-2.5 w-2.5" />}
                          {meta.label}
                        </span>
                      </div>

                      <div
                        title={task.fileNames[0] || task.title}
                        className="mt-1 truncate text-[11px] text-[var(--text-muted)]"
                      >
                        {task.fileNames.length > 0 ? task.fileNames.join(' / ') : task.title}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void window.api.shell.openPath(task.saveDir)}
                        title="打开保存文件夹"
                        className="ui-btn-secondary flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                      </button>

                      {isRunning && (
                        <button
                          type="button"
                          onClick={() => void window.api.anime.cancelBtDownload(task.id)}
                          title="取消下载"
                          className="ui-btn-secondary flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px] hover:border-[var(--danger-border)] hover:text-[var(--danger-text)]"
                        >
                          取消
                        </button>
                      )}

                      {(task.state === 'failed' || task.state === 'cancelled') && (
                        <button
                          type="button"
                          onClick={() => void window.api.anime.retryBtDownload(task.id)}
                          title="重试下载"
                          className="ui-btn-secondary flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px]"
                        >
                          <RotateCw className="h-3 w-3" />
                          重试
                        </button>
                      )}

                      {!isRunning && (
                        <button
                          type="button"
                          onClick={() => void window.api.anime.removeBtDownload(task.id)}
                          title="移除记录"
                          className="ui-btn-secondary flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg hover:border-[var(--danger-border)] hover:text-[var(--danger-text)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 进度条与状态指标 */}
                  <div className="space-y-1">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-chip)]">
                      <div
                        className={`h-full transition-all duration-300 ${
                          task.state === 'completed'
                            ? 'bg-[var(--success-text)]'
                            : task.state === 'failed'
                              ? 'bg-[var(--danger-text)]'
                              : 'bg-[var(--accent-color)]'
                        }`}
                        style={{ width: `${task.state === 'completed' ? 100 : pct}%` }}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                      <span>
                        {task.totalBytes > 0
                          ? `${formatBytes(task.downloadedBytes)} / ${formatBytes(task.totalBytes)} (${pct}%)`
                          : task.state === 'fetching_metadata'
                            ? '正在连接节点并解析种子文件列表...'
                            : task.state === 'queued'
                              ? '等待空闲下载槽位...'
                              : `${pct}%`}
                      </span>

                      {task.state === 'downloading' && (
                        <span className="font-mono text-[var(--text-secondary)]">
                          {formatSpeed(task.downloadSpeedBytesPerSec)} · {task.peers} 连接
                        </span>
                      )}

                      {task.error && (
                        <span className="text-[var(--danger-text)]">{task.error}</span>
                      )}
                    </div>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>
    </ModalOverlay>
  )
}
