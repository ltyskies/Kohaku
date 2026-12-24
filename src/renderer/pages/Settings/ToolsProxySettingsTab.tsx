import { useCallback, useEffect, useState } from 'react'
import { FolderOpen, Globe, HardDrive, Loader2, Trash2, Wrench } from 'lucide-react'
import { GlassCard } from '@renderer/components/GlassCard'
import { useAppStore } from '@renderer/stores/useAppStore'
import { formatUserError } from '@shared/utils/error-message'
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
      filters: [{ name: '应用程序', extensions: ['exe'] }]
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
      if (!res.cleared) {
        pushToast('部分视频缓存无法清理，请检查目录权限或文件占用', 'error')
        return
      }
      pushToast(
        res.freedBytes > 0
          ? `已清空视频缓存，释放 ${formatBytes(res.freedBytes)}`
          : '没有可清理的视频缓存',
        'success'
      )
    } catch (err) {
      pushToast(formatUserError(err, '清理视频缓存失败，请稍后重试'), 'error')
    } finally {
      setClearingCache(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <GlassCard padding="lg">
        <div className="mb-5 flex items-center gap-2.5">
          <HardDrive className="h-4 w-4 text-[var(--accent-color)]" />
          <div>
            <h3 className="text-base font-semibold text-[var(--text-primary)]">缓存与文件夹</h3>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              设置在线视频缓存、下载保存以及游戏存档备份的默认文件夹
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <PathPickerRow
            label="在线视频缓存目录"
            placeholder="默认保存在安装目录下的 bt-cache 文件夹"
            value={tools.btCacheDir}
            onChange={(v) => void updateTools({ btCacheDir: v })}
            onBrowse={() =>
              void pickDirectory('btCacheDir', '选择视频缓存目录', '视频缓存目录')
            }
          />

          <PathPickerRow
            label="默认下载与导出目录"
            placeholder="默认保存在安装目录下的 downloads 文件夹"
            value={tools.downloadDir}
            onChange={(v) => void updateTools({ downloadDir: v })}
            onBrowse={() =>
              void pickDirectory('downloadDir', '选择默认下载目录', '默认下载目录')
            }
          />

          <PathPickerRow
            label="Galgame 存档备份默认目录"
            placeholder="默认保存在安装目录下的 backups\galgame 文件夹"
            value={tools.defaultBackupDir}
            onChange={(v) => void updateTools({ defaultBackupDir: v })}
            onBrowse={() =>
              void pickDirectory(
                'defaultBackupDir',
                '选择 Galgame 存档默认备份目录',
                '存档备份目录'
              )
            }
          />

          <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                视频缓存自动清理周期
              </label>
              <select
                value={tools.btCacheRetentionDays}
                onChange={(e) => {
                  void updateTools({
                    btCacheRetentionDays: Number.parseInt(e.target.value, 10)
                  })
                  pushToast('缓存清理周期已保存', 'success')
                }}
                className="ui-input w-full px-3 py-2 text-sm"
              >
                <option value={0}>切集或退出软件时立即清理</option>
                <option value={1}>保留 1 天</option>
                <option value={3}>保留 3 天</option>
                <option value={7}>保留 7 天</option>
                <option value={30}>保留 30 天</option>
                <option value={-1}>永不自动清理</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                视频缓存空间上限
              </label>
              <select
                value={tools.btCacheMaxSizeGb}
                onChange={(e) => {
                  void updateTools({
                    btCacheMaxSizeGb: Number.parseInt(e.target.value, 10)
                  })
                  pushToast('缓存空间上限已保存', 'success')
                }}
                className="ui-input w-full px-3 py-2 text-sm"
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

          <div className="glass-subtle flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
            <div className="min-w-0 text-[var(--text-secondary)]">
              <span>
                当前视频缓存占用：
                <strong className="ml-1 text-[var(--text-primary)]">
                  {cacheStats ? formatBytes(cacheStats.totalBytes) : '统计中...'}
                </strong>
                {cacheStats && (
                  <span className="ml-1.5 text-[var(--text-muted)]">
                    （{cacheStats.entryCount} 个缓存项）
                  </span>
                )}
              </span>
              <div className="mt-1 text-[var(--text-muted)]">
                仅统计和清理 kohaku-streams 下带有应用标记的缓存，旧版缓存会保留。
              </div>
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
                  className="ui-btn-secondary flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium cursor-pointer"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  打开目录
                </button>
              )}
              <button
                type="button"
                disabled={clearingCache}
                onClick={() => void handleClearBtCache()}
                className="ui-badge-danger flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition hover:opacity-85 disabled:opacity-50 cursor-pointer"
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

      <GlassCard padding="lg">
        <div className="mb-5 flex items-center gap-2.5">
          <Wrench className="h-4 w-4 text-[var(--accent-color)]" />
          <div>
            <h3 className="text-base font-semibold text-[var(--text-primary)]">本地辅助工具</h3>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              关联电脑上已安装的转区、画面放大或外部播放器程序，方便一键调用
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <PathPickerRow
            label="Locale Emulator 转区工具 (LEProc.exe)"
            placeholder="例如：C:\Tools\LocaleEmulator\LEProc.exe"
            value={tools.localeEmulatorPath}
            onChange={(v) => void updateTools({ localeEmulatorPath: v })}
            onBrowse={() => void pickExe('localeEmulatorPath', '选择 LEProc.exe')}
          />

          <PathPickerRow
            label="Magpie 画面放大工具 (Magpie.exe)"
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

      <GlassCard padding="lg">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Globe className="h-4 w-4 text-[var(--accent-color)]" />
            <div>
              <h3 className="text-base font-semibold text-[var(--text-primary)]">网络代理</h3>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                当访问 Bangumi、VNDB、YMGal 或在线番剧较慢时，可开启本地代理加速
              </p>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)] cursor-pointer">
            <span>启用代理</span>
            <input
              type="checkbox"
              checked={proxy.enabled}
              onChange={(e) => void updateProxy({ enabled: e.target.checked })}
              className="h-4 w-4 accent-[var(--accent-color)]"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
              协议
            </label>
            <select
              value={proxy.protocol}
              disabled={!proxy.enabled}
              onChange={(e) =>
                void updateProxy({ protocol: e.target.value as 'http' | 'socks5' })
              }
              className="ui-input w-full px-3 py-2 text-sm disabled:opacity-45"
            >
              <option value="http">HTTP</option>
              <option value="socks5">SOCKS5</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
              主机地址
            </label>
            <input
              type="text"
              disabled={!proxy.enabled}
              value={proxy.host}
              onChange={(e) => void updateProxy({ host: e.target.value })}
              placeholder="127.0.0.1"
              className="ui-input w-full px-3 py-2 text-sm disabled:opacity-45"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
              端口
            </label>
            <input
              type="number"
              disabled={!proxy.enabled}
              value={proxy.port}
              onChange={(e) =>
                void updateProxy({ port: Number.parseInt(e.target.value, 10) || 7890 })
              }
              placeholder="7890"
              className="ui-input w-full px-3 py-2 text-sm disabled:opacity-45"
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
      <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
        {label}
      </label>
      <div className="flex gap-2">
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="ui-input flex-1 px-3 py-2 text-sm"
        />
        <button
          type="button"
          onClick={onBrowse}
          className="ui-btn-secondary flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium cursor-pointer"
        >
          <FolderOpen className="h-3.5 w-3.5" />
          浏览
        </button>
      </div>
    </div>
  )
}
