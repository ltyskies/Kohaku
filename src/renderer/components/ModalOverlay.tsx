import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@renderer/lib/cn'

interface ModalOverlayProps {
  children: ReactNode
  onClose?: () => void
  /** 提交或处理中时禁止通过点击遮罩 / ESC 关闭 */
  closeDisabled?: boolean
  /** 是否允许按 ESC 关闭（默认 true，需提供 onClose） */
  closeOnEscape?: boolean
  /** 是否允许点击空白遮罩关闭（默认 true，需提供 onClose） */
  closeOnBackdrop?: boolean
  /** 非交互提示型浮层（例如拖拽导入遮罩） */
  pointerEventsNone?: boolean
  className?: string
}

/**
 * 全局顶层弹窗/遮罩容器：
 * 通过 React Portal 挂载到 document.body，避免被侧边栏、标题栏或页面切换动画容器（transform / z-index）遮挡或裁剪。
 */
export function ModalOverlay({
  children,
  onClose,
  closeDisabled = false,
  closeOnEscape = true,
  closeOnBackdrop = true,
  pointerEventsNone = false,
  className
}: ModalOverlayProps) {
  const backdropPressedRef = useRef(false)

  useEffect(() => {
    if (!onClose || !closeOnEscape || closeDisabled) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose, closeOnEscape, closeDisabled])

  const content = (
    <div
      className={cn(
        'app-no-drag fixed inset-0 z-[60] flex items-center justify-center bg-[var(--surface-backdrop)] p-6 backdrop-blur-sm',
        pointerEventsNone && 'pointer-events-none z-[55]',
        className
      )}
      onMouseDown={(e) => {
        backdropPressedRef.current = e.target === e.currentTarget
      }}
      onClick={(e) => {
        if (
          !pointerEventsNone &&
          closeOnBackdrop &&
          !closeDisabled &&
          onClose &&
          backdropPressedRef.current &&
          e.target === e.currentTarget
        ) {
          onClose()
        }
        backdropPressedRef.current = false
      }}
    >
      {children}
    </div>
  )

  return createPortal(content, document.body)
}
