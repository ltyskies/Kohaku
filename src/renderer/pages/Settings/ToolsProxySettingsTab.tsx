import { FolderOpen, Globe } from 'lucide-react'
import { GlassCard } from '@renderer/components/GlassCard'
import { useAppStore } from '@renderer/stores/useAppStore'

export function ToolsProxySettingsTab() {
  const tools = useAppStore((s) => s.tools)
  const proxy = useAppStore((s) => s.proxy)
  const updateTools = useAppStore((s) => s.updateTools)
  const updateProxy = useAppStore((s) => s.updateProxy)
  const pushToast = useAppStore((s) => s.pushToast)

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

  const pickBackupDir = async () => {
    const selected = await window.api.dialog.pickDirectory({
      title: '选择 Galgame 存档默认备份目录'
    })
    if (selected) {
      await updateTools({ defaultBackupDir: selected })
      pushToast('默认备份目录已更新', 'success')
    }
  }

  return (
    <div className="flex flex-col gap-5">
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

          <PathPickerRow
            label="Galgame 存档快照默认目录"
            placeholder="留空则默认存入应用 userData/backups 目录"
            value={tools.defaultBackupDir}
            onChange={(v) => void updateTools({ defaultBackupDir: v })}
            onBrowse={() => void pickBackupDir()}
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
