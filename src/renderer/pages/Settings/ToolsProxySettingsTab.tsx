import { useCallback, useEffect, useState } from 'react'
import { FolderOpen, Globe, HardDrive, Loader2, Trash2 } from 'lucide-react'
import { GlassCard } from '@renderer/components/GlassCard'
import { useAppStore } from '@renderer/stores/useAppStore'
import type { BtCacheStats } from '@shared/types'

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

export function ToolsProxySettingsTab() {
  const tools = useAppStore((s) => s.tools)
  const proxy = useAppStore((s) => s.proxy)
  const updateTools = useAppStore((s) => s.updateTools)
  const updateProxy = useAppStore((s) => s.updateProxy)
  const pushToast = useAppStore((s) => s.pushToast)

  const [cacheStats, setCacheStats] = useState<BtCacheStats | null>(null)
  const [clearingCache, setClearingCache] = useState(false)

  const refreshCacheStats = useCallback(async () => {
    try {
      const stats = await window.api.anime.getBtCacheStats()
      setCacheStats(stats)
    } catch {
      // ignore
    }
  }, [])

  useEffect(() => {
    void refreshCacheStats()
  }, [refreshCacheStats, tools.btCacheDir])

  const pickExe = async (
    field: 'localeEmulatorPath' | 'magpiePath' | 'mpvPath',
    title: string
  ) => {
    const selected = await window.api.dialog.pickFile({
      title,
      filters: [{ name: '可执行文件', extensions: ['exe'] }]
    })
    if (selected) {
      await updateTools({ [field]: selected })
      pushToast('工具路径已更新', 'success')
    }
  }

  const pickDirectory = async (
    field: 'defaultBackupDir' | 'btCacheDir' | 'downloadDir',
    title: string,
    toastLabel: string
  ) => {
    const selected = await window.api.dialog.pickDirectory({ title })
    if (selected) {
      await updateTools({ [field]: selected })
      pushToast(`${toastLabel}已更新`, 'success')
      if (field === 'btCacheDir') {
        void refreshCacheStats()
      }
    }
  }

  const handleClearBtCache = async () => {
    setClearingCache(true)
    try {
      const res = await window.api.anime.clearBtCache()
      await refreshCacheStats()
      pushToast(
        res.freedBytes > 0
          ? `已清空 BT 缓存，释放 ${formatBytes(res.freedBytes)}`
          : 'BT 缓存目录已是空的',
        'success'
      )
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '清理 BT 缓存失败', 'error')
    } finally {
      setClearingCache(false)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <GlassCard>
        <div className="mb-4 flex items-center gap-2">
          <HardDrive className="h-4 w-4 text-[var(--accent-color)]" />
          <div>
            <h3 className="text-base font-semibold">缓存与下载目录</h3>
            <p className="text-xs text-[var(--text-muted)]">
              视频缓存位置、默认下载/导出位置与自动过期清理策略
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <PathPickerRow
            label="视频缓存目录"
            placeholder="默认存入安装目录下的 bt-cache 文件夹"
            value={tools.btCacheDir}
            onChange={(v) => void updateTools({ btCacheDir: v })}
            onBrowse={() =>
              void pickDirectory('btCacheDir', '选择 BT 缓存目录', 'BT 缓存目录')
            }
          />

          <PathPickerRow
            label="默认下载与导出目录"
            placeholder="默认存入安装目录下的 downloads 文件夹"
            value={tools.downloadDir}
            onChange={(v) => void updateTools({ downloadDir: v })}
            onBrowse={() =>
              void pickDirectory('downloadDir', '选择默认下载目录', '默认下载目录')
            }
          />

          <PathPickerRow
            label="Galgame 存档快照默认目录"
            placeholder="默认存入安装目录下的 backups\galgame 文件夹"
            value={tools.defaultBackupDir}
            onChange={(v) => void updateTools({ defaultBackupDir: v })}
            onBrowse={() =>
              void pickDirectory(
                'defaultBackupDir',
                '选择 Galgame 存档默认备份目录',
                '默认备份目录'
              )
            }
          />

          <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs text-[var(--text-secondary)]">
                BT 缓存自动过期时间
              </label>
              <select
                value={tools.btCacheRetentionDays}
                onChange={(e) => {
                  void updateTools({
                    btCacheRetentionDays: Number.parseInt(e.target.value, 10)
                  })
                  pushToast('缓存过期策略已保存', 'success')
                }}
                className="w-full rounded-lg border border-[var(--glass-border)] bg-[var(--surface-base)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-border)]"
              >
                <option value={0}>切集 / 退出应用时立即清理</option>
                <option value={1}>保留 1 天</option>
                <option value={3}>保留 3 天</option>
                <option value={7}>保留 7 天</option>
                <option value={30}>保留 30 天</option>
                <option value={-1}>永不按时间自动清理</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs text-[var(--text-secondary)]">
                BT 缓存容量上限
              </label>
              <select
                value={tools.btCacheMaxSizeGb}
                onChange={(e) => {
                  void updateTools({
                    btCacheMaxSizeGb: Number.parseInt(e.target.value, 10)
                  })
                  pushToast('缓存容量上限已保存', 'success')
                }}
                className="w-full rounded-lg border border-[var(--glass-border)] bg-[var(--surface-base)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-border)]"
              >
                <option value={2}>2 GB</option>
                <option value={5}>5 GB</option>
                <option value={10}>10 GB</option>
                <option value={20}>20 GB</option>
                <option value={50}>50 GB</option>
                <option value={0}>不限制容量</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--glass-border)] bg-black/15 px-3.5 py-2.5 text-xs">
            <div className="min-w-0 text-[var(--text-secondary)]">
              <span>
                当前 BT 缓存占用：
                <strong className="ml-1 text-[var(--text-primary)]">
                  {cacheStats ? formatBytes(cacheStats.totalBytes) : '统计中...'}
                </strong>
                {cacheStats && (
                  <span className="ml-1.5 text-[var(--text-muted)]">
                    （{cacheStats.entryCount} 个缓存项）
                  </span>
                )}
              </span>
              {cacheStats?.cacheRoot && (
                <div className="mt-0.5 truncate font-mono text-[11px] text-[var(--text-muted)]">
                  {cacheStats.cacheRoot}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              {cacheStats?.cacheRoot && (
                <button
                  type="button"
                  onClick={() => void window.api.shell.openPath(cacheStats.cacheRoot)}
                  className="flex items-center gap-1.5 rounded-lg border border-[var(--glass-border)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:border-[var(--glass-border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  打开目录
                </button>
              )}
              <button
                type="button"
                disabled={clearingCache}
                onClick={() => void handleClearBtCache()}
                className="flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-xs text-rose-200 hover:bg-rose-500/25 disabled:opacity-50 cursor-pointer"
              >
                {clearingCache ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                一键清空缓存
              </button>
            </div>
          </div>
        </div>
      </GlassCard>

      <GlassCard>
        <h3 className="mb-1 text-base font-semibold">Windows 外部工具联动</h3>
        <p className="mb-4 text-xs text-[var(--text-muted)]">
          配置本地辅助工具路径，供 Galgame 启动器与外部 MPV 播放调用
        </p>

        <div className="space-y-4">
          <PathPickerRow
            label="Locale Emulator (LEProc.exe)"
            placeholder="例如：C:\Tools\LocaleEmulator\LEProc.exe"
            value={tools.localeEmulatorPath}
            onChange={(v) => void updateTools({ localeEmulatorPath: v })}
            onBrowse={() => void pickExe('localeEmulatorPath', '选择 LEProc.exe')}
          />

          <PathPickerRow
            label="Magpie 超分缩放 (Magpie.exe)"
            placeholder="例如：C:\Tools\Magpie\Magpie.exe"
            value={tools.magpiePath}
            onChange={(v) => void updateTools({ magpiePath: v })}
            onBrowse={() => void pickExe('magpiePath', '选择 Magpie.exe')}
          />

          <PathPickerRow
            label="外部播放器 (mpv.exe)"
            placeholder="例如：C:\Tools\mpv\mpv.exe"
            value={tools.mpvPath}
            onChange={(v) => void updateTools({ mpvPath: v })}
            onBrowse={() => void pickExe('mpvPath', '选择 mpv.exe')}
          />
        </div>
      </GlassCard>

      <GlassCard>
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-[var(--accent-color)]" />
            <div>
              <h3 className="text-base font-semibold">主进程网络代理</h3>
              <p className="text-xs text-[var(--text-muted)]">
                用于主进程代理请求 Bangumi / VNDB / YMGal 及外部追番规则源
              </p>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
            <span>启用代理</span>
            <input
              type="checkbox"
              checked={proxy.enabled}
              onChange={(e) => void updateProxy({ enabled: e.target.checked })}
              className="h-4 w-4 accent-[var(--accent-color)]"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs text-[var(--text-secondary)]">协议</label>
            <select
              value={proxy.protocol}
              disabled={!proxy.enabled}
              onChange={(e) =>
                void updateProxy({ protocol: e.target.value as 'http' | 'socks5' })
              }
              className="w-full rounded-lg border border-[var(--glass-border)] bg-[var(--surface-base)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none disabled:opacity-45"
            >
              <option value="http">HTTP</option>
              <option value="socks5">SOCKS5</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs text-[var(--text-secondary)]">主机</label>
            <input
              type="text"
              disabled={!proxy.enabled}
              value={proxy.host}
              onChange={(e) => void updateProxy({ host: e.target.value })}
              placeholder="127.0.0.1"
              className="w-full rounded-lg border border-[var(--glass-border)] bg-black/15 px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-border)] disabled:opacity-45"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-[var(--text-secondary)]">端口</label>
            <input
              type="number"
              disabled={!proxy.enabled}
              value={proxy.port}
              onChange={(e) =>
                void updateProxy({ port: Number.parseInt(e.target.value, 10) || 7890 })
              }
              placeholder="7890"
              className="w-full rounded-lg border border-[var(--glass-border)] bg-black/15 px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-border)] disabled:opacity-45"
            />
          </div>
        </div>
      </GlassCard>
    </div>
  )
}

interface PathPickerRowProps {
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
  onBrowse: () => void
}

function PathPickerRow({
  label,
  placeholder,
  value,
  onChange,
  onBrowse
}: PathPickerRowProps) {
  return (
    <div>
      <label className="mb-1.5 block text-xs text-[var(--text-secondary)]">{label}</label>
      <div className="flex gap-2">
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 rounded-lg border border-[var(--glass-border)] bg-black/15 px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-border)]"
        />
        <button
          type="button"
          onClick={onBrowse}
          className="flex items-center gap-1.5 rounded-lg border border-[var(--glass-border)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--glass-border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <FolderOpen className="h-3.5 w-3.5" />
          浏览
        </button>
      </div>
    </div>
  )
}
