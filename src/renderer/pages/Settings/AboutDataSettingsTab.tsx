import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Database,
  FileJson,
  FolderOpen,
  HardDriveDownload,
  HardDriveUpload,
  Loader2,
  Upload
} from 'lucide-react'
import { GlassCard } from '@renderer/components/GlassCard'
import { useAppStore } from '@renderer/stores/useAppStore'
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
      const kb = res.sizeBytes ? `${(res.sizeBytes / 1024).toFixed(1)} KB` : ''
      pushToast(`数据库备份成功 ${kb}`, 'success')
    } catch (err) {
      pushToast(
        err instanceof Error ? `备份失败：${err.message}` : '数据库备份失败',
        'error'
      )
    }
  }

  const handleRestoreDb = async () => {
    setRestoringDb(true)
    try {
      const res = await window.api.db.restore()
      if (res.canceled) return
      await hydrate()
      await queryClient.invalidateQueries()
      pushToast('数据库恢复成功（恢复前已自动备份旧库至 data/backups）', 'success')
    } catch (err) {
      pushToast(
        err instanceof Error ? `恢复失败：${err.message}` : '数据库恢复失败',
        'error'
      )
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
      pushToast(
        err instanceof Error ? `解析失败：${err.message}` : '解析迁移文件失败',
        'error'
      )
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
        `迁移完成：新增 ${result.importedCount} 部，合并时长 ${result.mergedCount} 部，跳过 ${result.skippedCount} 部`,
        'success'
      )
      setPreview(null)
    } catch (err) {
      pushToast(
        err instanceof Error ? `导入失败：${err.message}` : '数据迁移失败',
        'error'
      )
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {/* 数据库备份与恢复 */}
      <GlassCard>
        <div className="mb-4 flex items-center gap-2">
          <Database className="h-4 w-4 text-[var(--accent-color)]" />
          <h3 className="text-base font-semibold">本地 SQLite 数据库（WAL 模式）</h3>
        </div>

        <div className="mb-4 rounded-lg border border-[var(--glass-border)] bg-black/15 px-3.5 py-2.5 font-mono text-xs text-[var(--text-secondary)] break-all">
          {appInfo?.dbPath ?? '加载中...'}
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => void handleBackupDb()}
            className="accent-btn flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs cursor-pointer"
          >
            <HardDriveDownload className="h-3.5 w-3.5" />
            一键备份数据库 (.db)
          </button>

          <button
            type="button"
            disabled={restoringDb}
            onClick={() => void handleRestoreDb()}
            className="flex items-center gap-1.5 rounded-lg border border-[var(--glass-border)] px-4 py-2 text-xs text-[var(--text-secondary)] hover:border-[var(--accent-color)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {restoringDb ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <HardDriveUpload className="h-3.5 w-3.5" />
            )}
            从备份恢复数据库
          </button>

          {appInfo?.userDataPath && (
            <button
              type="button"
              onClick={() => void window.api.shell.openPath(appInfo.userDataPath)}
              className="flex items-center gap-1.5 rounded-lg border border-[var(--glass-border)] px-4 py-2 text-xs text-[var(--text-secondary)] hover:border-[var(--glass-border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              打开用户数据目录
            </button>
          )}
        </div>
        <p className="mt-2.5 text-[11px] text-[var(--text-muted)]">
          安全机制：恢复数据库前会自动将当前数据库快照保存至 `data/backups/`，防止误操作覆盖数据。
        </p>
      </GlassCard>

      {/* 历史数据迁移（WhiteCloud / Playnite / 通用 JSON） */}
      <GlassCard>
        <div className="mb-3 flex items-center gap-2">
          <FileJson className="h-4 w-4 text-[var(--accent-color)]" />
          <h3 className="text-base font-semibold">历史数据迁移（WhiteCloud / Playnite）</h3>
        </div>
        <p className="mb-4 text-xs text-[var(--text-muted)]">
          支持导入 WhiteCloud、Playnite 或通用 JSON 导出的 Galgame 列表与游玩时长记录，并自动补录历史时长以呈现在年度热力图中。
        </p>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value as MigrationFormat)}
            className="rounded-lg border border-[var(--glass-border)] bg-black/25 px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-color)]"
          >
            <option value="auto">自动识别 JSON 格式</option>
            <option value="whitecloud">WhiteCloud 导出 JSON</option>
            <option value="playnite">Playnite 导出 JSON</option>
            <option value="generic">通用游戏列表 JSON</option>
          </select>

          <button
            type="button"
            disabled={loadingPreview}
            onClick={() => void handlePickMigrationFile()}
            className="accent-btn flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs cursor-pointer"
          >
            {loadingPreview ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}
            选择 JSON 文件并预览
          </button>
        </div>

        {preview && (
          <div className="mt-4 flex flex-col gap-3 rounded-xl border border-[var(--glass-border)] bg-black/15 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="accent-pill rounded-full px-2.5 py-0.5 text-[11px]">
                  格式：{preview.detectedFormat}
                </span>
                <span className="text-[var(--text-secondary)]">
                  共解析 <strong>{preview.totalCount}</strong> 部（新增{' '}
                  <strong className="text-emerald-400">{preview.newCount}</strong>，重复{' '}
                  <strong className="text-amber-300">{preview.duplicateCount}</strong>）
                </span>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span className="text-[var(--text-muted)]">重复条目策略：</span>
                <select
                  value={duplicateStrategy}
                  onChange={(e) =>
                    setDuplicateStrategy(e.target.value as DuplicateStrategy)
                  }
                  className="rounded-md border border-[var(--glass-border)] bg-black/30 px-2.5 py-1 text-xs text-[var(--text-primary)] outline-none"
                >
                  <option value="merge_playtime">合并更高游玩时长</option>
                  <option value="skip">跳过已存在游戏</option>
                </select>
              </div>
            </div>

            {preview.warnings.length > 0 && (
              <div className="rounded-lg border border-amber-400/30 bg-amber-400/10 p-2.5 text-[11px] text-amber-200">
                <div className="mb-1 flex items-center gap-1.5 font-medium">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  解析提示（显示前 {preview.warnings.length} 条）
                </div>
                <ul className="list-disc pl-4 space-y-0.5">
                  {preview.warnings.slice(0, 5).map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="max-h-48 overflow-y-auto rounded-lg border border-[var(--glass-border)]">
              <table className="w-full text-left text-xs">
                <thead className="bg-white/5 text-[11px] text-[var(--text-muted)]">
                  <tr>
                    <th className="px-3 py-1.5">标题</th>
                    <th className="px-3 py-1.5">游玩时长</th>
                    <th className="px-3 py-1.5">状态</th>
                    <th className="px-3 py-1.5">匹配</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--glass-border)]">
                  {preview.candidates.slice(0, 20).map((c, idx) => (
                    <tr key={idx} className="hover:bg-white/[0.03]">
                      <td className="max-w-[220px] truncate px-3 py-1.5 font-medium">
                        {c.title}
                      </td>
                      <td className="px-3 py-1.5 font-mono text-[11px]">
                        {formatHoursShort(c.totalPlaytimeSec)}
                      </td>
                      <td className="px-3 py-1.5 text-[11px] text-[var(--text-secondary)]">
                        {c.playStatus}
                      </td>
                      <td className="px-3 py-1.5 text-[11px]">
                        {c.alreadyExists ? (
                          <span className="text-amber-300">库中已存在</span>
                        ) : (
                          <span className="text-emerald-400">新条目</span>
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
                className="rounded-lg border border-[var(--glass-border)] px-3.5 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={() => void handleCommitImport()}
                className="accent-btn flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs cursor-pointer"
              >
                {importing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                确认导入 ({preview.totalCount} 条)
              </button>
            </div>
          </div>
        )}
      </GlassCard>

      {/* 运行时与工程信息 */}
      <GlassCard>
        <div className="mb-4 flex items-center gap-2">
          <Cpu className="h-4 w-4 text-[var(--accent-color)]" />
          <h3 className="text-base font-semibold">运行时与工程信息</h3>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <InfoTile label="Kohaku" value={`v${appInfo?.version ?? '0.1.0'}`} />
          <InfoTile label="Electron" value={`v${appInfo?.electronVersion ?? '-'}`} />
          <InfoTile label="Chromium" value={`v${appInfo?.chromeVersion ?? '-'}`} />
          <InfoTile label="Node.js" value={`v${appInfo?.nodeVersion ?? '-'}`} />
        </div>
      </GlassCard>
    </div>
  )
}

function InfoTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="glass-subtle px-3.5 py-3">
      <div className="text-[11px] text-[var(--text-muted)]">{label}</div>
      <div className="mt-1 font-mono text-sm font-semibold text-[var(--text-primary)]">
        {value}
      </div>
    </div>
  )
}
