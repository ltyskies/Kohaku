import { useEffect, useState } from 'react'
import { Palette, KeyRound, MessageSquare, Wrench, Database } from 'lucide-react'
import { cn } from '@renderer/lib/cn'
import { useAppStore, type SettingsTab } from '@renderer/stores/useAppStore'
import { ThemeSettingsTab } from './ThemeSettingsTab'
import { AccountsSettingsTab } from './AccountsSettingsTab'
import { DanmakuSettingsTab } from './DanmakuSettingsTab'
import { ToolsProxySettingsTab } from './ToolsProxySettingsTab'
import { AboutDataSettingsTab } from './AboutDataSettingsTab'

const TABS: { id: SettingsTab; label: string; icon: typeof Palette }[] = [
  { id: 'theme', label: '外观与主题', icon: Palette },
  { id: 'accounts', label: '账号与同步', icon: KeyRound },
  { id: 'danmaku', label: '弹幕设置', icon: MessageSquare },
  { id: 'tools', label: '工具与网络', icon: Wrench },
  { id: 'data', label: '数据与关于', icon: Database }
]

export function SettingsPage() {
  const pendingSettingsTab = useAppStore((s) => s.pendingSettingsTab)
  const clearPendingSettingsTab = useAppStore((s) => s.clearPendingSettingsTab)
  const [activeTab, setActiveTab] = useState<SettingsTab>(
    () => pendingSettingsTab ?? 'theme'
  )

  useEffect(() => {
    if (pendingSettingsTab) {
      setActiveTab(pendingSettingsTab)
      clearPendingSettingsTab()
    }
  }, [pendingSettingsTab, clearPendingSettingsTab])

  return (
    <div className="flex w-full flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          系统设置
        </h1>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          调整主题外观、账号同步、弹幕偏好、外部工具路径与本地数据备份
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map((tab) => {
          const Icon = tab.icon
          const active = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-medium transition-all cursor-pointer',
                active ? 'accent-pill' : 'ui-btn-secondary'
              )}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          )
        })}
      </div>

      {activeTab === 'theme' && <ThemeSettingsTab />}
      {activeTab === 'accounts' && <AccountsSettingsTab />}
      {activeTab === 'danmaku' && <DanmakuSettingsTab />}
      {activeTab === 'tools' && <ToolsProxySettingsTab />}
      {activeTab === 'data' && <AboutDataSettingsTab />}
    </div>
  )
}
