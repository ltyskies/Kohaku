import { useState } from 'react'
import { Palette, KeyRound, Wrench, Database } from 'lucide-react'
import { cn } from '@renderer/lib/cn'
import { ThemeSettingsTab } from './ThemeSettingsTab'
import { AccountsSettingsTab } from './AccountsSettingsTab'
import { ToolsProxySettingsTab } from './ToolsProxySettingsTab'
import { AboutDataSettingsTab } from './AboutDataSettingsTab'

type SettingsTab = 'theme' | 'accounts' | 'tools' | 'data'

const TABS: { id: SettingsTab; label: string; icon: typeof Palette }[] = [
  { id: 'theme', label: '外观与主题', icon: Palette },
  { id: 'accounts', label: '账号与凭证', icon: KeyRound },
  { id: 'tools', label: '路径、工具与代理', icon: Wrench },
  { id: 'data', label: '数据库与关于', icon: Database }
]

export function SettingsPage() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('theme')

  return (
    <div className="flex w-full flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">系统设置</h1>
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
                'flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-all cursor-pointer',
                active
                  ? 'accent-pill'
                  : 'glass-subtle text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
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
      {activeTab === 'tools' && <ToolsProxySettingsTab />}
      {activeTab === 'data' && <AboutDataSettingsTab />}
    </div>
  )
}
