import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react'
import { useAppStore } from '@renderer/stores/useAppStore'
import { usePlayerStore } from '@renderer/stores/usePlayerStore'

export function ToastHost() {
  const toasts = useAppStore((s) => s.toasts)
  const dismissToast = useAppStore((s) => s.dismissToast)
  const isPlayerOpen = usePlayerStore((s) => s.isOpen)

  if (toasts.length === 0) return null

  return (
    <div
      className={`pointer-events-none fixed top-14 right-0 z-[90] flex flex-col items-center gap-2 px-4 transition-[left] duration-200 ${
        isPlayerOpen ? 'left-0' : 'left-[var(--sidebar-width,240px)]'
      }`}
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="kohaku-modal app-no-drag pointer-events-auto flex max-w-md items-center gap-2.5 px-4 py-3 text-sm shadow-xl"
        >
          {toast.tone === 'success' && (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--success-text)]" />
          )}
          {toast.tone === 'error' && (
            <AlertCircle className="h-4 w-4 shrink-0 text-[var(--danger-text)]" />
          )}
          {toast.tone === 'info' && (
            <Info className="h-4 w-4 shrink-0 text-[var(--accent-color)]" />
          )}
          <span className="flex-1 text-[var(--text-primary)]">{toast.message}</span>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  )
}
