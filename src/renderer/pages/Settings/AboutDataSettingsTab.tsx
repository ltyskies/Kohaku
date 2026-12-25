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
import { SettingsRow, SettingsSectionHeader } from './SettingsLayout'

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
        `导入完成：新增 ${result.importedCount} 部，合并 ${result.mergedCount} 条，跳过 ${result.skippedCount} 条`,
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
    <div className="flex flex-col gap-[var(--space-block)]">
      {/* 本地数据备份与恢复 */}
      <GlassCard padding="lg">
        <SettingsSectionHeader
          icon={<Database className="h-4 w-4" />}
          title="本地数据备份与恢复"
          description="备份或恢复你的游戏库、追番收藏、游玩时长与全部偏好设置"
        />

        <div className="divide-y divide-[var(--glass-border)]">
          <SettingsRow label="数据库文件位置" description="恢复数据前会自动备份现有记录至 data/backups">
            <div className="flex w-full max-w-xl items-center justify-end gap-2">
              <div
                title={appInfo?.dbPath}
                className="min-w-0 flex-1 truncate rounded-[var(--r-sm)] bg-[var(--surface-subtle)] px-3 py-2 font-mono text-xs text-[var(--text-secondary)]"
              >
                {appInfo?.dbPath ?? '加载中...'}
              </div>
              {appInfo?.userDataPath && (
                <button
                  type="button"
                  onClick={() => void window.api.shell.openPath(appInfo.userDataPath)}
                  className="ui-btn-secondary inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-3.5 text-[length:var(--fs-label)] font-medium"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  打开目录
                </button>
              )}
            </div>
          </SettingsRow>

          <SettingsRow label="数据备份与还原" description="将完整数据库导出为本地快照，或从已有备份恢复">
            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => void handleBackupDb()}
                className="accent-btn inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-4 text-[length:var(--fs-label)]"
              >
                <HardDriveDownload className="h-3.5 w-3.5" />
                一键备份全部数据
              </button>

              <button
                type="button"
                disabled={restoringDb}
                onClick={() => void handleRestoreDb()}
                className="ui-btn-secondary inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-4 text-[length:var(--fs-label)] font-medium disabled:opacity-50"
              >
                {restoringDb ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <HardDriveUpload className="h-3.5 w-3.5" />
                )}
                从备份文件恢复
              </button>
            </div>
          </SettingsRow>
        </div>
      </GlassCard>

      {/* 从其他软件导入记录（WhiteCloud / Playnite / 通用 JSON） */}
      <GlassCard padding="lg">
        <SettingsSectionHeader
          icon={<FileJson className="h-4 w-4" />}
          title="从其他软件导入记录"
          description="支持导入 WhiteCloud、Playnite 或通用 JSON 导出的 Galgame 列表与游玩时长，导入后会自动汇总到首页统计"
        />

        <div className="divide-y divide-[var(--glass-border)]">
          <SettingsRow label="来源格式与文件" description="先预览识别结果，确认无误后再写入本地库">
            <div className="flex w-full max-w-xl flex-wrap items-center justify-end gap-2.5">
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as MigrationFormat)}
                className="ui-input h-9 min-w-[200px] flex-1 px-3 text-[length:var(--fs-label)]"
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
                className="accent-btn inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-4 text-[length:var(--fs-label)]"
              >
                {loadingPreview ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                选择文件并预览
              </button>
            </div>
          </SettingsRow>
        </div>

        {preview && (
          <div className="mt-5 flex flex-col gap-3.5 rounded-[var(--r-md)] bg-[var(--surface-subtle)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-[length:var(--fs-label)]">
                <span className="accent-pill rounded-full px-2.5 py-0.5 text-xs font-medium">
                  识别格式：{preview.detectedFormat}
                </span>
                <span className="text-[var(--text-secondary)]">
                  共读取 <strong>{preview.totalCount}</strong> 部（新增{' '}
                  <strong className="text-[var(--success-text)]">{preview.newCount}</strong>，重复{' '}
                  <strong className="text-[var(--warning-text)]">{preview.duplicateCount}</strong>）
                </span>
              </div>

              <div className="flex items-center gap-2 text-[length:var(--fs-label)]">
                <span className="text-[var(--text-muted)]">遇到重复作品时：</span>
                <select
                  value={duplicateStrategy}
                  onChange={(e) =>
                    setDuplicateStrategy(e.target.value as DuplicateStrategy)
                  }
                  className="ui-input h-8 px-2.5 text-[length:var(--fs-label)]"
                >
                  <option value="merge_playtime">保留较长时长和最近游玩日期</option>
                  <option value="skip">跳过重复记录</option>
                </select>
              </div>
            </div>

            {preview.warnings.length > 0 && (
              <div className="ui-badge-warning rounded-[var(--r-md)] p-3 text-xs">
                <div className="mb-1 flex items-center gap-1.5 font-medium">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  导入提示（显示前 {Math.min(5, preview.warnings.length)} 条）
                </div>
                <ul className="list-disc space-y-0.5 pl-4">
                  {preview.warnings.slice(0, 5).map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="max-h-52 overflow-y-auto rounded-[var(--r-sm)] bg-[var(--surface-base)]/40">
              <table className="w-full text-left text-[length:var(--fs-label)]">
                <thead className="bg-[var(--surface-subtle)] text-xs text-[var(--text-muted)]">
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
                      <td className="px-3 py-2 font-mono text-xs text-[var(--text-secondary)]">
                        {formatHoursShort(c.totalPlaytimeSec)}
                      </td>
                      <td className="px-3 py-2 text-xs text-[var(--text-secondary)]">
                        {c.playStatus}
                      </td>
                      <td className="px-3 py-2 text-xs font-medium">
                        {c.alreadyExists ? (
                          <span className="text-[var(--warning-text)]">
                            {c.matchedGameId ? '库中已存在' : '文件内重复'}
                          </span>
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
                className="ui-btn-secondary h-9 cursor-pointer rounded-[var(--r-sm)] px-3.5 text-[length:var(--fs-label)] font-medium"
              >
                取消
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={() => void handleCommitImport()}
                className="accent-btn inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-4 text-[length:var(--fs-label)]"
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
        <SettingsSectionHeader
          icon={<Info className="h-4 w-4" />}
          title="关于 Kohaku"
          description="专为二次元玩家打造的本地 Galgame 管理与追番弹幕客户端"
          action={
            <span className="accent-pill rounded-full px-2.5 py-0.5 font-mono text-xs font-medium">
              v{appInfo?.version ?? '0.1.0'}
            </span>
          }
          className="mb-0 border-b-0 pb-0"
        />
      </GlassCard>
    </div>
  )
}
