import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { FolderOpen, Globe, HardDrive, Loader2, Trash2, Wrench } from 'lucide-react'
import { GlassCard } from '@renderer/components/GlassCard'
import { useAppStore } from '@renderer/stores/useAppStore'
import { formatUserError } from '@shared/utils/error-message'
import type { BtCacheStats } from '@shared/types'
import {
  SettingsRow,
  SettingsSectionHeader,
  SettingsSwitch
} from './SettingsLayout'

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
  const [checkingMpv, setCheckingMpv] = useState(false)

  const handleCheckMpv = async () => {
    const path = tools.mpvPath
    setCheckingMpv(true)
    try {
      const valid = await window.api.player.checkMpv().catch(() => false)
      if (useAppStore.getState().tools.mpvPath !== path) return
      if (valid) pushToast('mpv 可用，遇到不支持的视频格式时将自动切换', 'success')
      else pushToast('无法运行 mpv，请检查所选的 mpv.exe 文件', 'error')
    } finally {
      setCheckingMpv(false)
    }
  }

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
    <div className="flex flex-col gap-[var(--space-block)]">
      {/* 1. 缓存与文件夹 */}
      <GlassCard padding="lg">
        <SettingsSectionHeader
          icon={<HardDrive className="h-4 w-4" />}
          title="缓存与文件夹"
          description="设置在线视频缓存、下载保存以及游戏存档备份的默认文件夹"
        />

        <div className="divide-y divide-[var(--glass-border)]">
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
            label="存档备份默认目录"
            description="Galgame 存档快照默认存放位置"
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

          <SettingsRow
            label="视频缓存自动清理周期"
            description="超过保留天数的流媒体缓存会自动释放"
          >
            <select
              value={tools.btCacheRetentionDays}
              onChange={(e) => {
                void updateTools({
                  btCacheRetentionDays: Number.parseInt(e.target.value, 10)
                })
                pushToast('缓存清理周期已保存', 'success')
              }}
              className="ui-input h-9 w-full max-w-md px-3 text-sm"
            >
              <option value={0}>切集或退出软件时立即清理</option>
              <option value={1}>保留 1 天</option>
              <option value={3}>保留 3 天</option>
              <option value={7}>保留 7 天</option>
              <option value={30}>保留 30 天</option>
              <option value={-1}>永不自动清理</option>
            </select>
          </SettingsRow>

          <SettingsRow
            label="视频缓存空间上限"
            description="超出上限时优先清理最久未访问的缓存"
          >
            <select
              value={tools.btCacheMaxSizeGb}
              onChange={(e) => {
                void updateTools({
                  btCacheMaxSizeGb: Number.parseInt(e.target.value, 10)
                })
                pushToast('缓存空间上限已保存', 'success')
              }}
              className="ui-input h-9 w-full max-w-md px-3 text-sm"
            >
              <option value={2}>2 GB</option>
              <option value={5}>5 GB</option>
              <option value={10}>10 GB</option>
              <option value={20}>20 GB</option>
              <option value={50}>50 GB</option>
              <option value={0}>不限制容量</option>
            </select>
          </SettingsRow>

          <SettingsRow
            align="start"
            label="当前视频缓存占用"
            description={
              cacheStats
                ? `${formatBytes(cacheStats.totalBytes)}（${cacheStats.entryCount} 个缓存项），仅统计带应用标记的缓存`
                : '正在统计缓存占用...'
            }
          >
            <div className="flex w-full max-w-xl flex-wrap items-center justify-between gap-3 sm:justify-end">
              {cacheStats?.cacheRoot && (
                <span
                  title={cacheStats.cacheRoot}
                  className="min-w-0 flex-1 truncate font-mono text-xs text-[var(--text-muted)] sm:text-right"
                >
                  {cacheStats.cacheRoot}
                </span>
              )}
              <div className="flex shrink-0 items-center gap-2">
                {cacheStats?.cacheRoot && (
                  <button
                    type="button"
                    onClick={() => void window.api.shell.openPath(cacheStats.cacheRoot)}
                    className="ui-btn-secondary inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-3 text-[length:var(--fs-label)] font-medium"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    打开目录
                  </button>
                )}
                <button
                  type="button"
                  disabled={clearingCache}
                  onClick={() => void handleClearBtCache()}
                  className="ui-badge-danger inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-3 text-[length:var(--fs-label)] font-medium transition hover:opacity-85 disabled:opacity-50"
                >
                  {clearingCache ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  清空缓存
                </button>
              </div>
            </div>
          </SettingsRow>
        </div>
      </GlassCard>

      {/* 2. 本地辅助工具 */}
      <GlassCard padding="lg">
        <SettingsSectionHeader
          icon={<Wrench className="h-4 w-4" />}
          title="本地辅助工具"
          description="关联电脑上已安装的转区、画面放大或视频播放工具"
        />

        <div className="divide-y divide-[var(--glass-border)]">
          <PathPickerRow
            label="Locale Emulator"
            description="日区转码工具（LEProc.exe）"
            placeholder="例如：C:\Tools\LocaleEmulator\LEProc.exe"
            value={tools.localeEmulatorPath}
            onChange={(v) => void updateTools({ localeEmulatorPath: v })}
            onBrowse={() => void pickExe('localeEmulatorPath', '选择 LEProc.exe')}
          />

          <PathPickerRow
            label="Magpie 缩放工具"
            description="窗口画面放大联动（Magpie.exe）"
            placeholder="例如：C:\Tools\Magpie\Magpie.exe"
            value={tools.magpiePath}
            onChange={(v) => void updateTools({ magpiePath: v })}
            onBrowse={() => void pickExe('magpiePath', '选择 Magpie.exe')}
          />

          <PathPickerRow
            label="外部播放器 mpv（可选）"
            description="内置播放器无法解码时自动切换，清空路径即可关闭"
            placeholder="请选择 mpv.exe"
            value={tools.mpvPath}
            onChange={(v) => void updateTools({ mpvPath: v })}
            onBrowse={() => void pickExe('mpvPath', '选择 mpv.exe')}
            action={
              <button
                type="button"
                disabled={checkingMpv || !tools.mpvPath.trim()}
                onClick={() => void handleCheckMpv()}
                className="ui-btn-secondary inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-3.5 text-[length:var(--fs-label)] font-medium disabled:cursor-not-allowed disabled:opacity-50"
              >
                {checkingMpv && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {checkingMpv ? '检测中' : '检测'}
              </button>
            }
          />
        </div>
      </GlassCard>

      {/* 3. 网络代理 */}
      <GlassCard padding="lg">
        <SettingsSectionHeader
          icon={<Globe className="h-4 w-4" />}
          title="网络代理"
          description="当访问 Bangumi、VNDB、YMGal 或在线番剧较慢时，可开启本地代理加速"
          action={
            <div className="flex items-center gap-2.5">
              <span className="text-[length:var(--fs-label)] font-medium text-[var(--text-secondary)]">
                {proxy.enabled ? '已启用' : '未启用'}
              </span>
              <SettingsSwitch
                ariaLabel="启用网络代理"
                checked={proxy.enabled}
                onChange={(checked) => void updateProxy({ enabled: checked })}
              />
            </div>
          }
        />

        <div className="divide-y divide-[var(--glass-border)]">
          <SettingsRow label="代理协议" description="常用本地代理支持 HTTP 或 SOCKS5">
            <select
              value={proxy.protocol}
              disabled={!proxy.enabled}
              onChange={(e) =>
                void updateProxy({ protocol: e.target.value as 'http' | 'socks5' })
              }
              className="ui-input h-9 w-full max-w-md px-3 text-sm disabled:opacity-45"
            >
              <option value="http">HTTP</option>
              <option value="socks5">SOCKS5</option>
            </select>
          </SettingsRow>

          <SettingsRow label="主机与端口" description="填写本地代理监听地址及端口号">
            <div className="flex w-full max-w-md items-center gap-2.5">
              <input
                type="text"
                aria-label="代理主机地址"
                disabled={!proxy.enabled}
                value={proxy.host}
                onChange={(e) => void updateProxy({ host: e.target.value })}
                placeholder="127.0.0.1"
                className="ui-input h-9 min-w-0 flex-1 px-3 font-mono text-sm disabled:opacity-45"
              />
              <span className="text-[var(--text-muted)]">:</span>
              <input
                type="number"
                aria-label="代理端口"
                disabled={!proxy.enabled}
                value={proxy.port}
                onChange={(e) =>
                  void updateProxy({ port: Number.parseInt(e.target.value, 10) || 7890 })
                }
                placeholder="7890"
                className="ui-input h-9 w-28 px-3 font-mono text-sm disabled:opacity-45"
              />
            </div>
          </SettingsRow>
        </div>
      </GlassCard>
    </div>
  )
}

interface PathPickerRowProps {
  label: string
  description?: string
  action?: ReactNode
  placeholder: string
  value: string
  onChange: (value: string) => void
  onBrowse: () => void
}

function PathPickerRow({
  label,
  description,
  action,
  placeholder,
  value,
  onChange,
  onBrowse
}: PathPickerRowProps) {
  return (
    <SettingsRow label={label} description={description}>
      <div className="flex w-full max-w-xl items-center gap-2">
        <input
          type="text"
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="ui-input h-9 min-w-0 flex-1 px-3 font-mono text-[length:var(--fs-label)]"
        />
        <button
          type="button"
          onClick={onBrowse}
          className="ui-btn-secondary inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-3.5 text-[length:var(--fs-label)] font-medium"
        >
          <FolderOpen className="h-3.5 w-3.5" />
          浏览
        </button>
        {action}
      </div>
    </SettingsRow>
  )
}
