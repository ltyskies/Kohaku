import type { ReactNode } from 'react'
import { cn } from '@renderer/lib/cn'

interface SettingsSectionHeaderProps {
  icon?: ReactNode
  title: string
  description?: string
  action?: ReactNode
  className?: string
}

/** 设置卡片统一头部：图标与标题基线对齐、字号与间距全页一致 */
export function SettingsSectionHeader({
  icon,
  title,
  description,
  action,
  className
}: SettingsSectionHeaderProps) {
  return (
    <div
      className={cn(
        'mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-[var(--glass-border)] pb-4',
        className
      )}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        {icon && (
          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center text-[var(--accent-text)]">
            {icon}
          </span>
        )}
        <div className="min-w-0">
          <h3 className="text-[length:var(--fs-title)] leading-snug font-semibold text-[var(--text-primary)]">
            {title}
          </h3>
          {description && (
            <p className="mt-1 text-[length:var(--fs-label)] leading-relaxed text-[var(--text-muted)]">
              {description}
            </p>
          )}
        </div>
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  )
}

interface SettingsRowProps {
  label: string
  description?: string
  badge?: ReactNode
  children: ReactNode
  /** 多行控件（如文本框、路径+提示）建议设为 start */
  align?: 'center' | 'start'
  /** 双栏窄卡片内使用更紧凑的标签列宽 */
  compact?: boolean
  className?: string
}

/** 统一设置表单行：固定标签列宽、统一最小行高 52px 与对齐方式 */
export function SettingsRow({
  label,
  description,
  badge,
  children,
  align = 'center',
  compact = false,
  className
}: SettingsRowProps) {
  return (
    <div
      className={cn(
        'flex min-h-[52px] flex-col gap-2.5 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:gap-6',
        align === 'center' ? 'sm:items-center' : 'sm:items-start',
        className
      )}
    >
      <div
        className={cn(
          'shrink-0',
          compact ? 'sm:w-36' : 'sm:w-56',
          align === 'start' && 'sm:pt-1.5'
        )}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-[var(--text-primary)]">{label}</span>
          {badge}
        </div>
        {description && (
          <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
            {description}
          </p>
        )}
      </div>

      <div className="flex min-w-0 flex-1 items-center sm:justify-end">
        {children}
      </div>
    </div>
  )
}

interface SettingsSwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
  ariaLabel?: string
  disabled?: boolean
}

/** 统一拨动开关，替代各设置页混用的原生 checkbox */
export function SettingsSwitch({
  checked,
  onChange,
  ariaLabel,
  disabled = false
}: SettingsSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-45',
        checked ? 'bg-[var(--accent-color)]' : 'bg-[var(--glass-border-strong)]'
      )}
    >
      <span
        className={cn(
          'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all',
          checked ? 'left-[22px]' : 'left-0.5'
        )}
      />
    </button>
  )
}

interface SettingsSliderProps {
  valueText: string
  min: number
  max: number
  step: number
  value: number
  onChange: (value: number) => void
  ariaLabel?: string
}

/** 统一滑块控件（等宽数值右对齐，便于多行纵列对齐） */
export function SettingsSlider({
  valueText,
  min,
  max,
  step,
  value,
  onChange,
  ariaLabel
}: SettingsSliderProps) {
  return (
    <div className="flex w-full max-w-md items-center gap-3">
      <input
        type="range"
        aria-label={ariaLabel}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full cursor-pointer accent-[var(--accent-color)]"
      />
      <span className="w-12 shrink-0 text-right font-mono text-xs font-medium text-[var(--text-secondary)]">
        {valueText}
      </span>
    </div>
  )
}
