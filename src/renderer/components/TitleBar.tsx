import { useEffect, useState } from 'react'
import { Eye, EyeOff, Minus, Square, Copy, X } from 'lucide-react'
import { useAppStore } from '@renderer/stores/useAppStore'
import { cn } from '@renderer/lib/cn'

export function TitleBar() {
  const nsfwSafeMode = useAppStore((s) => s.general.nsfwSafeMode)
  const toggleNsfwSafeMode = useAppStore((s) => s.toggleNsfwSafeMode)
  const [isMaximized, setIsMaximized] = useState(false)

  useEffect(() => {
    void window.api.window.isMaximized().then(setIsMaximized)
    return window.api.window.onMaximizedChange(setIsMaximized)
  }, [])

  return (
    <header className="app-drag relative z-20 flex h-11 shrink-0 items-center justify-end border-b border-[var(--glass-border)] bg-[rgba(var(--glass-surface-rgb),calc(var(--glass-alpha)*0.84))] px-4 backdrop-blur-md">
      <div className="app-no-drag flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => void toggleNsfwSafeMode()}
          aria-label={nsfwSafeMode ? '关闭隐私模糊模式' : '开启隐私模糊模式'}
          aria-pressed={nsfwSafeMode}
          title={
            nsfwSafeMode
              ? '隐私模糊已开启，点击切换常规显示 (Ctrl+Shift+H)'
              : '切换隐私模糊模式 (Ctrl+Shift+H)'
          }
          className={cn(
            'flex h-7 w-9 items-center justify-center rounded-[var(--r-sm)] transition-colors cursor-pointer',
            nsfwSafeMode
              ? 'accent-pill'
              : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
          )}
        >
          {nsfwSafeMode ? (
            <EyeOff className="h-3.5 w-3.5" />
          ) : (
            <Eye className="h-3.5 w-3.5" />
          )}
        </button>

        <span className="mx-1 h-3.5 w-px bg-[var(--glass-border)]" />

        <button
          type="button"
          aria-label="最小化"
          onClick={() => void window.api.window.minimize()}
          className="flex h-7 w-9 items-center justify-center rounded-[var(--r-sm)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          aria-label={isMaximized ? '还原窗口' : '最大化'}
          onClick={() => void window.api.window.toggleMaximize().then(setIsMaximized)}
          className="flex h-7 w-9 items-center justify-center rounded-[var(--r-sm)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] cursor-pointer"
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
          className="flex h-7 w-9 items-center justify-center rounded-[var(--r-sm)] text-[var(--text-secondary)] transition-colors hover:bg-red-500/85 hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </header>
  )
}
