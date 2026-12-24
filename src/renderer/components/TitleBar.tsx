import { useEffect, useState } from 'react'
import { Eye, EyeOff, Minus, Square, Copy, X } from 'lucide-react'
import { useAppStore, type NavPage } from '@renderer/stores/useAppStore'
import { cn } from '@renderer/lib/cn'

const PAGE_LABELS: Record<NavPage, string> = {
  dashboard: '首页',
  galgame: 'Galgame 库',
  anime: '追番中心',
  settings: '设置'
}

export function TitleBar() {
  const activePage = useAppStore((s) => s.activePage)
  const nsfwSafeMode = useAppStore((s) => s.general.nsfwSafeMode)
  const toggleNsfwSafeMode = useAppStore((s) => s.toggleNsfwSafeMode)
  const [isMaximized, setIsMaximized] = useState(false)

  useEffect(() => {
    void window.api.window.isMaximized().then(setIsMaximized)
    return window.api.window.onMaximizedChange(setIsMaximized)
  }, [])

  return (
    <header className="app-drag relative z-20 flex h-11 shrink-0 items-center justify-between border-b border-[var(--glass-border)] bg-[rgba(var(--glass-surface-rgb),calc(var(--glass-alpha)*0.84))] px-5 backdrop-blur-md">
      <div className="flex items-center gap-2.5 text-sm">
        <span className="font-semibold tracking-wide text-[var(--text-primary)]">
          {PAGE_LABELS[activePage]}
        </span>
      </div>

      <div className="app-no-drag flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => void toggleNsfwSafeMode()}
          title="切换隐私模糊模式 (Ctrl+Shift+H)"
          className={cn(
            'mr-2 flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-all cursor-pointer',
            nsfwSafeMode
              ? 'accent-pill'
              : 'border border-[var(--glass-border)] text-[var(--text-secondary)] hover:border-[var(--glass-border-strong)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
          )}
        >
          {nsfwSafeMode ? (
            <>
              <EyeOff className="h-3.5 w-3.5" />
              <span>隐私模糊</span>
            </>
          ) : (
            <>
              <Eye className="h-3.5 w-3.5" />
              <span>常规显示</span>
            </>
          )}
        </button>

        <button
          type="button"
          aria-label="最小化"
          onClick={() => void window.api.window.minimize()}
          className="flex h-7 w-9 items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          aria-label={isMaximized ? '还原窗口' : '最大化'}
          onClick={() => void window.api.window.toggleMaximize().then(setIsMaximized)}
          className="flex h-7 w-9 items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          {isMaximized ? (
            <Copy className="h-3.5 w-3.5" />
          ) : (
            <Square className="h-3 w-3" />
          )}
        </button>

        <button
          type="button"
          aria-label="关闭窗口"
          onClick={() => void window.api.window.close()}
          className="flex h-7 w-9 items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-red-500/85 hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </header>
  )
}
