import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileJson,
  FolderOpen,
  HardDriveDownload,
  HardDriveUpload,
  Info,
  Loader2,
  Upload
} from 'lucide-react'
import { GlassCard } from '@renderer/components/GlassCard'
import { useAppStore } from '@renderer/stores/useAppStore'
import { formatUserError } from '@shared/utils/error-message'
import type {
  DuplicateStrategy,
  MigrationFormat,
  MigrationPreviewResult
} from '@shared/types'

function formatHoursShort(sec: number): string {
  if (sec <= 0) return '0h'
  const h = sec / 3600
  return h < 1 ? `${Math.round(sec / 60)}m` : `${h.toFixed(1)}h`
}

export function AboutDataSettingsTab() {
  const queryClient = useQueryClient()
  const appInfo = useAppStore((s) => s.appInfo)
  const hydrate = useAppStore((s) => s.hydrate)
  const pushToast = useAppStore((s) => s.pushToast)

  const [restoringDb, setRestoringDb] = useState(false)
  const [format, setFormat] = useState<MigrationFormat>('auto')
  const [duplicateStrategy, setDuplicateStrategy] =
    useState<DuplicateStrategy>('merge_playtime')
  const [preview, setPreview] = useState<MigrationPreviewResult | null>(null)
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [importing, setImporting] = useState(false)

  const handleBackupDb = async () => {
    try {
      const res = await window.api.db.backup()
      if (res.canceled) return
      const kb = res.sizeBytes ? `（${(res.sizeBytes / 1024).toFixed(1)} KB）` : ''
      pushToast(`数据备份成功${kb}`, 'success')
    } catch (err) {
      pushToast(formatUserError(err, '数据备份失败，请稍后重试', '备份失败'), 'error')
    }
  }

  const handleRestoreDb = async () => {
    setRestoringDb(true)
    try {
      const res = await window.api.db.restore()
      if (res.canceled) return
      await hydrate()
      await queryClient.invalidateQueries()
      pushToast('数据恢复成功，旧数据已自动备份', 'success')
    } catch (err) {
      pushToast(formatUserError(err, '数据恢复失败，请确认备份文件有效', '恢复失败'), 'error')
    } finally {
      setRestoringDb(false)
    }
  }

  const handlePickMigrationFile = async () => {
    setLoadingPreview(true)
    try {
      const res = await window.api.migration.pickAndPreview(format)
      if (res.canceled) return
      setPreview(res)
    } catch (err) {
      pushToast(formatUserError(err, '读取导入文件失败，请确认文件格式正确', '解析失败'), 'error')
    } finally {
      setLoadingPreview(false)
    }
  }

  const handleCommitImport = async () => {
    if (!preview || preview.candidates.length === 0) return
    setImporting(true)
    try {
      const result = await window.api.migration.commitImport({
        candidates: preview.candidates,
        duplicateStrategy
      })
      await queryClient.invalidateQueries({ queryKey: ['galgame'] })
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      pushToast(
        `导入完成：新增 ${result.importedCount} 部，合并时长 ${result.mergedCount} 部，跳过 ${result.skippedCount} 部`,
        'success'
      )
      setPreview(null)
    } catch (err) {
      pushToast(formatUserError(err, '数据导入失败，请稍后重试', '导入失败'), 'error')
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* 本地数据备份与恢复 */}
      <GlassCard padding="lg">
        <div className="mb-4 flex items-center gap-2.5">
          <Database className="h-4 w-4 text-[var(--accent-color)]" />
          <div>
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              本地数据备份与恢复
            </h3>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              备份或恢复你的游戏库、追番收藏、游玩时长与全部偏好设置
            </p>
          </div>
        </div>

        <div className="glass-subtle mb-4 px-3.5 py-2.5 font-mono text-xs text-[var(--text-secondary)] break-all">
          {appInfo?.dbPath ?? '加载中...'}
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => void handleBackupDb()}
            className="accent-btn flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs cursor-pointer"
          >
            <HardDriveDownload className="h-3.5 w-3.5" />
            一键备份全部数据
          </button>

          <button
            type="button"
            disabled={restoringDb}
            onClick={() => void handleRestoreDb()}
            className="ui-btn-secondary flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium disabled:opacity-50 cursor-pointer"
          >
            {restoringDb ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <HardDriveUpload className="h-3.5 w-3.5" />
            )}
            从备份文件恢复
          </button>

          {appInfo?.userDataPath && (
            <button
              type="button"
              onClick={() => void window.api.shell.openPath(appInfo.userDataPath)}
              className="ui-btn-secondary flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium cursor-pointer"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              打开数据文件夹
            </button>
          )}
        </div>
        <p className="mt-3 text-[11px] text-[var(--text-muted)]">
          安全提示：恢复数据前会自动把当前记录备份到 data/backups 文件夹，防止误操作覆盖数据。
        </p>
      </GlassCard>

      {/* 从其他软件导入记录（WhiteCloud / Playnite / 通用 JSON） */}
      <GlassCard padding="lg">
        <div className="mb-3 flex items-center gap-2.5">
          <FileJson className="h-4 w-4 text-[var(--accent-color)]" />
          <div>
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              从其他软件导入记录（WhiteCloud / Playnite）
            </h3>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              支持导入 WhiteCloud、Playnite 或通用 JSON 导出的 Galgame 列表与游玩时长，导入后会自动汇总到首页的游玩统计中
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value as MigrationFormat)}
            className="ui-input px-3 py-2 text-xs"
          >
            <option value="auto">自动识别文件格式</option>
            <option value="whitecloud">WhiteCloud 导出文件</option>
            <option value="playnite">Playnite 导出文件</option>
            <option value="generic">通用游戏列表 JSON</option>
          </select>

          <button
            type="button"
            disabled={loadingPreview}
            onClick={() => void handlePickMigrationFile()}
            className="accent-btn flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs cursor-pointer"
          >
            {loadingPreview ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}
            选择文件并预览
          </button>
        </div>

        {preview && (
          <div className="glass-subtle mt-4 flex flex-col gap-3.5 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="accent-pill rounded-full px-2.5 py-0.5 text-[11px] font-medium">
                  识别格式：{preview.detectedFormat}
                </span>
                <span className="text-[var(--text-secondary)]">
                  共读取 <strong>{preview.totalCount}</strong> 部（新增{' '}
                  <strong className="text-[var(--success-text)]">{preview.newCount}</strong>，重复{' '}
                  <strong className="text-[var(--warning-text)]">{preview.duplicateCount}</strong>）
                </span>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span className="text-[var(--text-muted)]">遇到重复作品时：</span>
                <select
                  value={duplicateStrategy}
                  onChange={(e) =>
                    setDuplicateStrategy(e.target.value as DuplicateStrategy)
                  }
                  className="ui-input px-2.5 py-1 text-xs"
                >
                  <option value="merge_playtime">保留更高的游玩时长</option>
                  <option value="skip">跳过库中已有作品</option>
                </select>
              </div>
            </div>

            {preview.warnings.length > 0 && (
              <div className="ui-badge-warning rounded-xl p-3 text-[11px]">
                <div className="mb-1 flex items-center gap-1.5 font-medium">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  导入提示（显示前 {Math.min(5, preview.warnings.length)} 条）
                </div>
                <ul className="list-disc pl-4 space-y-0.5">
                  {preview.warnings.slice(0, 5).map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="max-h-52 overflow-y-auto rounded-xl border border-[var(--glass-border)] bg-[var(--surface-base)]/40">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--surface-subtle)] text-[11px] text-[var(--text-muted)]">
                  <tr>
                    <th className="px-3 py-2 font-medium">作品标题</th>
                    <th className="px-3 py-2 font-medium">游玩时长</th>
                    <th className="px-3 py-2 font-medium">状态</th>
                    <th className="px-3 py-2 font-medium">状态匹配</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--glass-border)]">
                  {preview.candidates.slice(0, 20).map((c, idx) => (
                    <tr key={idx} className="hover:bg-[var(--surface-hover)]">
                      <td className="max-w-[220px] truncate px-3 py-2 font-medium text-[var(--text-primary)]">
                        {c.title}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-[var(--text-secondary)]">
                        {formatHoursShort(c.totalPlaytimeSec)}
                      </td>
                      <td className="px-3 py-2 text-[11px] text-[var(--text-secondary)]">
                        {c.playStatus}
                      </td>
                      <td className="px-3 py-2 text-[11px] font-medium">
                        {c.alreadyExists ? (
                          <span className="text-[var(--warning-text)]">库中已存在</span>
                        ) : (
                          <span className="text-[var(--success-text)]">新作品</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="ui-btn-secondary rounded-xl px-3.5 py-1.5 text-xs font-medium cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={() => void handleCommitImport()}
                className="accent-btn flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs cursor-pointer"
              >
                {importing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                确认导入（{preview.totalCount} 部）
              </button>
            </div>
          </div>
        )}
      </GlassCard>

      {/* 关于 Kohaku */}
      <GlassCard padding="lg">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-color)]">
            <Info className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                关于 Kohaku
              </h3>
              <span className="accent-pill rounded-full px-2.5 py-0.5 font-mono text-[11px] font-medium">
                v{appInfo?.version ?? '0.1.0'}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              专为二次元玩家打造的本地 Galgame 管理与追番弹幕客户端
            </p>
          </div>
        </div>
      </GlassCard>
    </div>
  )
}
