import {
  LayoutDashboard,
  Gamepad2,
  Tv,
  PlayCircle,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon
} from 'lucide-react'
import { useAppStore, type NavPage } from '@renderer/stores/useAppStore'
import { cn } from '@renderer/lib/cn'
import appIcon from '@renderer/assets/app-icon.png'

interface NavItem {
  id: NavPage
  label: string
  badge?: string
  icon: typeof LayoutDashboard
}

const PRIMARY_NAV: NavItem[] = [
  { id: 'dashboard', label: '仪表盘', icon: LayoutDashboard },
  { id: 'galgame', label: 'Galgame 库', icon: Gamepad2 },
  { id: 'anime', label: '追番中心', icon: Tv },
  { id: 'player', label: '播放器', icon: PlayCircle }
]

export function Sidebar() {
  const activePage = useAppStore((s) => s.activePage)
  const setActivePage = useAppStore((s) => s.setActivePage)
  const theme = useAppStore((s) => s.theme)
  const updateTheme = useAppStore((s) => s.updateTheme)

  const collapsed = theme.sidebarCollapsed

  return (
    <aside
      className={cn(
        'relative z-20 flex h-full shrink-0 flex-col border-r border-[var(--glass-border)] bg-[rgba(var(--glass-surface-rgb),calc(var(--glass-alpha)*0.88))] backdrop-blur-xl transition-[width] duration-200',
        collapsed ? 'w-[72px]' : 'w-[228px]'
      )}
    >
      {/* 品牌头部（可拖拽） */}
      <div className="app-drag flex h-11 items-center justify-between border-b border-[var(--glass-border)] px-3.5">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <img
            src={appIcon}
            alt="Kohaku"
            draggable={false}
            className="h-7 w-7 shrink-0 rounded-lg object-cover shadow-sm ring-1 ring-white/15"
          />
          {!collapsed && (
            <div className="flex flex-col leading-tight">
              <span className="text-sm font-bold tracking-wider text-[var(--text-primary)]">
                KOHAKU
              </span>
              <span className="text-[10px] text-[var(--text-muted)]">
                琥珀 · 二次元桌面
              </span>
            </div>
          )}
        </div>
      </div>

      {/* 主导航 */}
      <nav className="flex flex-1 flex-col gap-1 p-2.5">
        {PRIMARY_NAV.map((item) => {
          const Icon = item.icon
          const active = activePage === item.id
          return (
            <button
              key={item.id}
              type="button"
              title={collapsed ? item.label : undefined}
              onClick={() => setActivePage(item.id)}
              className={cn(
                'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all cursor-pointer',
                collapsed && 'justify-center px-0',
                active
                  ? 'accent-pill shadow-sm'
                  : 'text-[var(--text-secondary)] hover:bg-white/8 hover:text-[var(--text-primary)]'
              )}
            >
              <Icon className="h-[18px] w-[18px] shrink-0" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </button>
          )
        })}
      </nav>

      {/* 底部操作区 */}
      <div className="flex flex-col gap-1 border-t border-[var(--glass-border)] p-2.5">
        <button
          type="button"
          title={collapsed ? '系统设置' : undefined}
          onClick={() => setActivePage('settings')}
          className={cn(
            'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all cursor-pointer',
            collapsed && 'justify-center px-0',
            activePage === 'settings'
              ? 'accent-pill shadow-sm'
              : 'text-[var(--text-secondary)] hover:bg-white/8 hover:text-[var(--text-primary)]'
          )}
        >
          <Settings className="h-[18px] w-[18px] shrink-0" />
          {!collapsed && <span>系统设置</span>}
        </button>

        <div
          className={cn(
            'mt-1 flex items-center gap-1',
            collapsed ? 'flex-col' : 'justify-between px-1'
          )}
        >
          <button
            type="button"
            title={theme.mode === 'dark' ? '切换浅色模式' : '切换暗色模式'}
            onClick={() =>
              void updateTheme({ mode: theme.mode === 'dark' ? 'light' : 'dark' })
            }
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-white/10 hover:text-[var(--text-primary)] cursor-pointer"
          >
            {theme.mode === 'dark' ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            title={collapsed ? '展开侧边栏' : '收起侧边栏'}
            onClick={() => void updateTheme({ sidebarCollapsed: !collapsed })}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-white/10 hover:text-[var(--text-primary)] cursor-pointer"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>
    </aside>
  )
}
