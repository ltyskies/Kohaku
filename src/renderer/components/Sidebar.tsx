import {
  Download,
  Home,
  Gamepad2,
  Tv,
  Play,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
  X
} from 'lucide-react'
import { useAppStore, type NavPage } from '@renderer/stores/useAppStore'
import { useDownloadStore } from '@renderer/stores/useDownloadStore'
import { usePlayerStore } from '@renderer/stores/usePlayerStore'
import { cn } from '@renderer/lib/cn'
import appIcon from '@renderer/assets/app-icon.png'

interface NavItem {
  id: NavPage
  label: string
  icon: typeof Home
}

const PRIMARY_NAV: NavItem[] = [
  { id: 'dashboard', label: '首页', icon: Home },
  { id: 'galgame', label: 'Galgame 库', icon: Gamepad2 },
  { id: 'anime', label: '追番中心', icon: Tv }
]

export function Sidebar() {
  const activePage = useAppStore((s) => s.activePage)
  const setActivePage = useAppStore((s) => s.setActivePage)
  const theme = useAppStore((s) => s.theme)
  const updateTheme = useAppStore((s) => s.updateTheme)

  const mediaTarget = usePlayerStore((s) => s.mediaTarget)
  const isPlayerOpen = usePlayerStore((s) => s.isOpen)
  const isPlayerMinimized = usePlayerStore((s) => s.isMinimized)
  const restorePlayer = usePlayerStore((s) => s.restorePlayer)
  const closePlayer = usePlayerStore((s) => s.closePlayer)

  const downloadTasks = useDownloadStore((s) => s.tasks)
  const openDownloadManager = useDownloadStore((s) => s.openManager)

  const collapsed = theme.sidebarCollapsed
  const showMiniPlayer = Boolean(mediaTarget && !isPlayerOpen && isPlayerMinimized)
  const activeDownloadCount = downloadTasks.filter(
    (t) =>
      t.state === 'queued' ||
      t.state === 'fetching_metadata' ||
      t.state === 'downloading'
  ).length
  const totalDownloadSpeed = downloadTasks.reduce(
    (sum, t) => sum + (t.state === 'downloading' ? t.downloadSpeedBytesPerSec : 0),
    0
  )
  const speedText =
    totalDownloadSpeed >= 1024 * 1024
      ? `${(totalDownloadSpeed / (1024 * 1024)).toFixed(1)} MB/s`
      : totalDownloadSpeed > 0
        ? `${Math.max(1, Math.round(totalDownloadSpeed / 1024))} KB/s`
        : ''

  const handleStopMiniPlayer = (e: React.MouseEvent) => {
    e.stopPropagation()
    closePlayer()
    void window.api.player.clearStreamHeaders()
    // 换源请求可能还在等待种子，尚未拿到会话 ID。
    void window.api.anime.stopBtStream(false).catch(() => {})
  }

  return (
    <aside
      className={cn(
        'relative z-10 flex h-full shrink-0 flex-col border-r border-[var(--glass-border)] bg-[rgba(var(--glass-surface-rgb),calc(var(--glass-alpha)*0.9))] backdrop-blur-xl transition-[width] duration-200',
        collapsed ? 'w-[72px]' : 'w-[240px]'
      )}
    >
      {/* 品牌头部（可拖拽） */}
      <div className="app-drag flex h-11 items-center justify-between border-b border-[var(--glass-border)] px-3.5">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <img
            src={appIcon}
            alt="Kohaku"
            draggable={false}
            className="h-7 w-7 shrink-0 rounded-[var(--r-sm)] object-cover shadow-sm ring-1 ring-[var(--glass-border)]"
          />
          {!collapsed && (
            <div className="flex flex-col leading-tight">
              <span className="text-sm font-bold tracking-wider text-[var(--text-primary)]">
                KOHAKU
              </span>
              <span className="text-xs text-[var(--text-muted)]">
                琥珀 · 二次元桌面
              </span>
            </div>
          )}
        </div>
      </div>

      {/* 主导航 */}
      <nav className="flex flex-1 flex-col gap-1.5 p-2.5">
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
                'group relative flex h-10 items-center gap-3 rounded-[var(--r-sm)] px-3 text-sm font-medium transition-colors cursor-pointer',
                collapsed && 'justify-center px-0',
                active
                  ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent-text)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
              )}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full bg-[var(--accent-color)]"
                />
              )}
              <Icon className="h-[18px] w-[18px] shrink-0" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </button>
          )
        })}
      </nav>

      {/* 批量下载任务指示条（有任务时显示，无边框纯底色） */}
      {downloadTasks.length > 0 && (
        <div className="px-2.5 pb-2">
          {collapsed ? (
            <button
              type="button"
              onClick={openDownloadManager}
              title={
                activeDownloadCount > 0
                  ? `下载中 (${activeDownloadCount}) · 点击查看`
                  : `下载任务 (${downloadTasks.length}) · 点击查看`
              }
              className="relative mx-auto flex h-10 w-10 cursor-pointer items-center justify-center rounded-[var(--r-sm)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              <Download
                className={cn(
                  'h-4 w-4',
                  activeDownloadCount > 0 && 'text-[var(--accent-color)]'
                )}
              />
              {activeDownloadCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--accent-color)] px-1 text-xs font-bold text-[var(--accent-fg)]">
                  {activeDownloadCount}
                </span>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={openDownloadManager}
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-[var(--r-md)] bg-[var(--surface-subtle)] p-2.5 text-left transition-colors hover:bg-[var(--surface-hover)]"
            >
              <div
                className={cn(
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--r-sm)]',
                  activeDownloadCount > 0
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-color)]'
                    : 'bg-[var(--success-bg)] text-[var(--success-text)]'
                )}
              >
                <Download className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[length:var(--fs-label)] font-medium text-[var(--text-primary)]">
                  {activeDownloadCount > 0
                    ? `正在下载 ${activeDownloadCount} 项`
                    : `下载完成 (${downloadTasks.length})`}
                </div>
                <div className="truncate text-xs text-[var(--text-muted)]">
                  {activeDownloadCount > 0
                    ? speedText || '准备下载中 · 点击查看'
                    : '点击查看或打开目录'}
                </div>
              </div>
            </button>
          )}
        </div>
      )}

      {/* 最小化播放恢复条（仅在收起播放窗口时显示，无边框纯底色） */}
      {showMiniPlayer && mediaTarget && (
        <div className="px-2.5 pb-2">
          {collapsed ? (
            <div className="flex flex-col items-center gap-1">
              <button
                type="button"
                onClick={restorePlayer}
                title={`恢复播放：${mediaTarget.title}${mediaTarget.episodeTitle ? ` · ${mediaTarget.episodeTitle}` : ''}`}
                className="accent-btn flex h-10 w-10 items-center justify-center rounded-[var(--r-sm)] shadow-sm cursor-pointer"
              >
                <Play className="h-4 w-4 fill-current" />
              </button>
              <button
                type="button"
                onClick={handleStopMiniPlayer}
                title="停止播放"
                className="flex h-6 w-6 items-center justify-center rounded-[var(--r-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div
              role="button"
              tabIndex={0}
              onClick={restorePlayer}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  restorePlayer()
                }
              }}
              className="group flex items-center gap-2.5 rounded-[var(--r-md)] bg-[var(--surface-subtle)] p-2.5 transition-colors hover:bg-[var(--surface-hover)] cursor-pointer"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--r-sm)] bg-[var(--accent-color)] text-[var(--accent-fg)] shadow-sm">
                <Play className="h-3.5 w-3.5 fill-current" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-[var(--accent-text)]">
                  正在播放 · 点击返回
                </div>
                <div className="truncate text-[length:var(--fs-label)] font-medium text-[var(--text-primary)]">
                  {mediaTarget.title}
                </div>
                {mediaTarget.episodeTitle && (
                  <div className="truncate text-xs text-[var(--text-muted)]">
                    {mediaTarget.episodeTitle}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={handleStopMiniPlayer}
                title="停止并关闭播放"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--r-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* 底部操作区 */}
      <div className="flex flex-col gap-1 border-t border-[var(--glass-border)] p-2.5">
        <button
          type="button"
          title={collapsed ? '设置' : undefined}
          onClick={() => setActivePage('settings')}
          className={cn(
            'relative flex h-10 items-center gap-3 rounded-[var(--r-sm)] px-3 text-sm font-medium transition-colors cursor-pointer',
            collapsed && 'justify-center px-0',
            activePage === 'settings'
              ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent-text)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
          )}
        >
          {activePage === 'settings' && (
            <span
              aria-hidden="true"
              className="absolute top-2 bottom-2 left-0 w-[3px] rounded-r-full bg-[var(--accent-color)]"
            />
          )}
          <Settings className="h-[18px] w-[18px] shrink-0" />
          {!collapsed && <span>设置</span>}
        </button>

        <div
          className={cn(
            'mt-1 flex items-center gap-1',
            collapsed ? 'flex-col' : 'justify-between px-1'
          )}
        >
          <button
            type="button"
            title={theme.mode === 'dark' ? '切换浅色模式' : '切换深色模式'}
            onClick={() => {
              const nextMode = theme.mode === 'dark' ? 'light' : 'dark'
              void updateTheme({
                mode: nextMode,
                surfacePreset: nextMode === 'light' ? 'pure-light' : 'slate-dark'
              })
            }}
            className="flex h-8 w-8 items-center justify-center rounded-[var(--r-sm)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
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
            className="flex h-8 w-8 items-center justify-center rounded-[var(--r-sm)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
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
