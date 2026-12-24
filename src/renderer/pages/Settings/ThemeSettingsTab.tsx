import { useState } from 'react'
import {
  Image as ImageIcon,
  Trash2,
  Download,
  Upload,
  Plus,
  RotateCcw,
  Sun,
  Moon,
  Check
} from 'lucide-react'
import {
  BUILTIN_THEME_PRESETS,
  DEFAULT_THEME_CONFIG,
  SURFACE_PALETTES,
  type ThemePreset,
  type ThemeSurfacePreset
} from '@shared/types'
import { GlassCard } from '@renderer/components/GlassCard'
import { useAppStore } from '@renderer/stores/useAppStore'
import { formatUserError } from '@shared/utils/error-message'
import { cn } from '@renderer/lib/cn'

const ACCENT_SWATCHES = [
  '#2563eb',
  '#38bdf8',
  '#ec4899',
  '#f59e0b',
  '#a78bfa',
  '#10b981',
  '#f97316',
  '#f43f5e'
]

const SURFACE_OPTIONS: Record<
  'light' | 'dark',
  Array<{ id: ThemeSurfacePreset; label: string }>
> = {
  light: [
    { id: 'pure-light', label: '晴空纯白' },
    { id: 'sakura-light', label: '淡樱柔白' },
    { id: 'warm-paper', label: '暖茶米纸' }
  ],
  dark: [
    { id: 'slate-dark', label: '石墨深蓝' },
    { id: 'amber-night', label: '暖炭夜幕' },
    { id: 'violet-night', label: '深靛星夜' }
  ]
}

function getPreviewPalette(preset: ThemePreset) {
  const fallbackKey: ThemeSurfacePreset =
    preset.config.mode === 'light' ? 'pure-light' : 'slate-dark'
  const key =
    preset.config.surfacePreset && SURFACE_PALETTES[preset.config.surfacePreset]
      ? preset.config.surfacePreset
      : fallbackKey
  return SURFACE_PALETTES[key]
}

export function ThemeSettingsTab() {
  const theme = useAppStore((s) => s.theme)
  const themePresets = useAppStore((s) => s.themePresets)
  const updateTheme = useAppStore((s) => s.updateTheme)
  const applyPreset = useAppStore((s) => s.applyPreset)
  const saveCustomPreset = useAppStore((s) => s.saveCustomPreset)
  const deleteCustomPreset = useAppStore((s) => s.deleteCustomPreset)
  const addImportedPreset = useAppStore((s) => s.addImportedPreset)
  const pushToast = useAppStore((s) => s.pushToast)

  const [newPresetName, setNewPresetName] = useState('')

  const activeSurface: ThemeSurfacePreset =
    theme.surfacePreset && SURFACE_PALETTES[theme.surfacePreset]
      ? theme.surfacePreset
      : theme.mode === 'light'
        ? 'pure-light'
        : 'slate-dark'

  const handleSwitchMode = (mode: 'light' | 'dark') => {
    if (theme.mode === mode) return
    void updateTheme({
      mode,
      surfacePreset: mode === 'light' ? 'pure-light' : 'slate-dark',
      glassAlpha: mode === 'light' ? 0.88 : 0.78,
      bgOverlayAlpha: mode === 'light' ? 0.3 : 0.42
    })
  }

  const handleImportWallpaper = async () => {
    const res = await window.api.assets.importWallpaper()
    if (res.canceled || !res.assetUrl) return
    await updateTheme({
      bgImage: res.assetUrl,
      ...(theme.bgBlur > 4 ? { bgBlur: 0 } : {}),
      ...(theme.bgOverlayAlpha > 0.5 ? { bgOverlayAlpha: 0.3 } : {})
    })
    pushToast('壁纸已导入并应用', 'success')
  }

  const handleExportCurrent = async () => {
    const preset: ThemePreset = {
      id: 'current-export',
      name: newPresetName.trim() || 'Kohaku 自定义主题',
      description: '从 Kohaku 导出的主题配置',
      config: theme
    }
    const res = await window.api.settings.exportTheme(preset)
    if (!res.canceled && res.filePath) {
      pushToast('当前主题已导出', 'success')
    }
  }

  const handleImportPreset = async () => {
    const res = await window.api.settings.importTheme()
    if (res.canceled) return
    if (res.error || !res.preset) {
      pushToast(formatUserError(res.error, '主题导入失败，请确认文件格式正确'), 'error')
      return
    }
    await addImportedPreset(res.preset)
  }

  const handleSavePreset = async () => {
    if (!newPresetName.trim()) {
      pushToast('请先输入主题名称', 'error')
      return
    }
    await saveCustomPreset(newPresetName)
    setNewPresetName('')
  }

  const allPresets = [...BUILTIN_THEME_PRESETS, ...themePresets]

  const isPresetActive = (preset: ThemePreset) => {
    const presetSurface =
      preset.config.surfacePreset ??
      (preset.config.mode === 'light' ? 'pure-light' : 'slate-dark')
    return (
      theme.mode === preset.config.mode &&
      activeSurface === presetSurface &&
      theme.accentColor.toLowerCase() === preset.config.accentColor.toLowerCase()
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {/* 主题预设区 */}
      <GlassCard padding="lg">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[var(--text-primary)]">精选主题</h3>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              提供清爽浅色与护眼暗色风格，点击即可切换，也支持导入和分享主题文件
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleImportPreset()}
              className="ui-btn-secondary flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              导入主题
            </button>
            <button
              type="button"
              onClick={() => void handleExportCurrent()}
              className="ui-btn-secondary flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              导出当前主题
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {allPresets.map((preset) => {
            const palette = getPreviewPalette(preset)
            const active = isPresetActive(preset)
            const isLightPreset = preset.config.mode === 'light'
            return (
              <div
                key={preset.id}
                onClick={() => void applyPreset(preset)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    void applyPreset(preset)
                  }
                }}
                className={cn(
                  'group flex flex-col justify-between rounded-2xl border p-3.5 text-left transition-all cursor-pointer',
                  active
                    ? 'border-[var(--accent-color)] bg-[var(--accent-soft)] shadow-sm'
                    : 'border-[var(--glass-border)] bg-[var(--surface-subtle)] hover:border-[var(--accent-border)] hover:bg-[var(--surface-hover)]'
                )}
              >
                {/* 迷你界面缩略图预览 */}
                <div
                  className="relative mb-3 h-20 w-full overflow-hidden rounded-xl border p-2.5"
                  style={{
                    backgroundColor: palette.previewBg,
                    borderColor: isLightPreset
                      ? 'rgba(15, 23, 42, 0.08)'
                      : 'rgba(255, 255, 255, 0.1)'
                  }}
                >
                  <div className="flex h-full gap-2">
                    <div
                      className="flex w-10 flex-col gap-1.5 rounded-lg p-1.5"
                      style={{ backgroundColor: palette.previewCard }}
                    >
                      <div
                        className="h-2 w-full rounded-full"
                        style={{ backgroundColor: preset.config.accentColor }}
                      />
                      <div
                        className="h-1.5 w-3/4 rounded-full opacity-30"
                        style={{ backgroundColor: isLightPreset ? '#334155' : '#cbd5e1' }}
                      />
                      <div
                        className="h-1.5 w-2/3 rounded-full opacity-20"
                        style={{ backgroundColor: isLightPreset ? '#334155' : '#cbd5e1' }}
                      />
                    </div>
                    <div className="flex flex-1 flex-col gap-1.5">
                      <div
                        className="flex items-center justify-between rounded-lg px-2 py-1.5"
                        style={{ backgroundColor: palette.previewCard }}
                      >
                        <div
                          className="h-1.5 w-14 rounded-full opacity-45"
                          style={{ backgroundColor: isLightPreset ? '#0f172a' : '#f1f5f9' }}
                        />
                        <div
                          className="h-2.5 w-8 rounded-full"
                          style={{ backgroundColor: preset.config.accentColor }}
                        />
                      </div>
                      <div className="grid flex-1 grid-cols-2 gap-1.5">
                        <div
                          className="rounded-lg"
                          style={{ backgroundColor: palette.previewCard }}
                        />
                        <div
                          className="rounded-lg"
                          style={{ backgroundColor: palette.previewCard }}
                        />
                      </div>
                    </div>
                  </div>
                  <span
                    className="absolute top-2 right-2 rounded-full px-2 py-0.5 text-[10px] font-medium"
                    style={{
                      backgroundColor: isLightPreset
                        ? 'rgba(255, 255, 255, 0.88)'
                        : 'rgba(15, 23, 42, 0.72)',
                      color: isLightPreset ? '#334155' : '#e2e8f0'
                    }}
                  >
                    {isLightPreset ? '浅色' : '暗色'}
                  </span>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/10"
                        style={{ backgroundColor: preset.config.accentColor }}
                      />
                      <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {preset.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {active && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-color)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-fg)]">
                          <Check className="h-2.5 w-2.5" />
                          使用中
                        </span>
                      )}
                      {!preset.builtIn && (
                        <button
                          type="button"
                          title="删除预设"
                          onClick={(e) => {
                            e.stopPropagation()
                            void deleteCustomPreset(preset.id)
                          }}
                          className="rounded p-1 text-[var(--text-muted)] opacity-0 transition-opacity group-hover:opacity-100 hover:text-[var(--danger-text)] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="line-clamp-2 text-xs leading-relaxed text-[var(--text-muted)]">
                    {preset.description || (isLightPreset ? '清爽浅色主题' : '沉静暗色主题')}
                  </p>
                </div>
              </div>
            )
          })}
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-[var(--glass-border)] pt-4">
          <input
            type="text"
            value={newPresetName}
            onChange={(e) => setNewPresetName(e.target.value)}
            placeholder="给当前搭配起个名字，保存为自定义主题..."
            className="ui-input flex-1 min-w-[220px] px-3 py-2 text-sm"
          />
          <button
            type="button"
            onClick={() => void handleSavePreset()}
            className="accent-btn flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            保存为我的主题
          </button>
          <button
            type="button"
            onClick={() => {
              void updateTheme({ ...DEFAULT_THEME_CONFIG })
              pushToast('已恢复默认「晴空浅白」主题', 'info')
            }}
            className="ui-btn-secondary flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            恢复默认
          </button>
        </div>
      </GlassCard>

      {/* 色彩与背景对称双栏 */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <GlassCard padding="lg">
          <h3 className="mb-5 text-base font-semibold text-[var(--text-primary)]">色彩与质感</h3>

          <div className="mb-5 flex items-center justify-between gap-3">
            <span className="text-sm text-[var(--text-secondary)]">亮暗模式</span>
            <div className="flex rounded-xl border border-[var(--glass-border)] bg-[var(--surface-subtle)] p-1">
              <button
                type="button"
                onClick={() => handleSwitchMode('light')}
                className={cn(
                  'flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                  theme.mode === 'light'
                    ? 'accent-pill'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                )}
              >
                <Sun className="h-3.5 w-3.5" />
                浅色
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode('dark')}
                className={cn(
                  'flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                  theme.mode === 'dark'
                    ? 'accent-pill'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                )}
              >
                <Moon className="h-3.5 w-3.5" />
                暗色
              </button>
            </div>
          </div>

          <div className="mb-5 flex items-center justify-between gap-3">
            <span className="text-sm text-[var(--text-secondary)]">界面底色</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {SURFACE_OPTIONS[theme.mode].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => void updateTheme({ surfacePreset: opt.id })}
                  className={cn(
                    'flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                    activeSurface === opt.id
                      ? 'accent-pill'
                      : 'border-[var(--glass-border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  )}
                >
                  <span
                    className="h-3 w-3 rounded-full border border-black/15"
                    style={{ backgroundColor: SURFACE_PALETTES[opt.id].previewBg }}
                  />
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mb-5">
            <div className="mb-2.5 flex items-center justify-between text-sm">
              <span className="text-[var(--text-secondary)]">主题强调色</span>
              <span className="font-mono text-xs text-[var(--text-muted)]">
                {theme.accentColor}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {ACCENT_SWATCHES.map((hex) => {
                const selected = theme.accentColor.toLowerCase() === hex.toLowerCase()
                return (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`选择强调色 ${hex}`}
                    onClick={() => void updateTheme({ accentColor: hex })}
                    className={cn(
                      'flex h-7 w-7 items-center justify-center rounded-full transition-transform hover:scale-110 cursor-pointer',
                      selected && 'ring-2 ring-[var(--text-primary)] ring-offset-2 ring-offset-[var(--surface-base)]'
                    )}
                    style={{ backgroundColor: hex }}
                  >
                    {selected && <Check className="h-3.5 w-3.5 text-white drop-shadow" />}
                  </button>
                )
              })}
              <label className="ui-btn-secondary ml-1 flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs cursor-pointer">
                <span>自选</span>
                <input
                  type="color"
                  value={theme.accentColor}
                  onChange={(e) => void updateTheme({ accentColor: e.target.value })}
                  className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
                />
              </label>
            </div>
          </div>

          <div className="space-y-4 border-t border-[var(--glass-border)] pt-5">
            <SliderRow
              label="卡片磨砂模糊"
              valueText={`${theme.glassBlur}px`}
              min={0}
              max={32}
              step={1}
              value={theme.glassBlur}
              onChange={(v) => void updateTheme({ glassBlur: v })}
            />
            <SliderRow
              label="卡片不透明度"
              valueText={`${Math.round(theme.glassAlpha * 100)}%`}
              min={30}
              max={98}
              step={1}
              value={Math.round(theme.glassAlpha * 100)}
              onChange={(v) => void updateTheme({ glassAlpha: v / 100 })}
            />
            <SliderRow
              label="卡片圆角大小"
              valueText={`${theme.radiusCard}px`}
              min={6}
              max={26}
              step={1}
              value={theme.radiusCard}
              onChange={(v) => void updateTheme({ radiusCard: v })}
            />
          </div>
        </GlassCard>

        {/* 背景壁纸与阅读设置 */}
        <GlassCard padding="lg">
          <h3 className="mb-5 text-base font-semibold text-[var(--text-primary)]">自定义壁纸与字体</h3>

          <div className="mb-5 flex items-center gap-4">
            <div
              className="flex h-18 w-32 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[var(--glass-border)] bg-[var(--surface-subtle)] bg-cover bg-center text-xs text-[var(--text-muted)]"
              style={
                theme.bgImage
                  ? { backgroundImage: `url("${theme.bgImage}")` }
                  : undefined
              }
            >
              {!theme.bgImage && '暂无壁纸'}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleImportWallpaper()}
                className="accent-btn flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs cursor-pointer"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                选择本地壁纸
              </button>
              {theme.bgImage && (
                <button
                  type="button"
                  onClick={() => void updateTheme({ bgImage: null })}
                  className="ui-btn-secondary rounded-xl px-3.5 py-2 text-xs hover:text-[var(--danger-text)] cursor-pointer"
                >
                  移除壁纸
                </button>
              )}
            </div>
          </div>

          <div className="space-y-4">
            <SliderRow
              label="壁纸模糊度"
              valueText={`${theme.bgBlur}px`}
              min={0}
              max={40}
              step={1}
              value={theme.bgBlur}
              onChange={(v) => void updateTheme({ bgBlur: v })}
            />
            <SliderRow
              label="壁纸柔化遮罩"
              valueText={`${Math.round(theme.bgOverlayAlpha * 100)}%`}
              min={0}
              max={95}
              step={1}
              value={Math.round(theme.bgOverlayAlpha * 100)}
              onChange={(v) => void updateTheme({ bgOverlayAlpha: v / 100 })}
            />
            {theme.bgImage && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() =>
                    void updateTheme({ bgBlur: 0, bgOverlayAlpha: 0.24, bgVignette: false })
                  }
                  className="text-xs text-[var(--accent-color)] hover:underline cursor-pointer"
                >
                  一键清晰原图
                </button>
              </div>
            )}
          </div>

          <div className="mt-5 space-y-3.5 border-t border-[var(--glass-border)] pt-5 text-sm">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-[var(--text-secondary)]">四周暗角氛围</span>
              <input
                type="checkbox"
                checked={theme.bgVignette}
                onChange={(e) => void updateTheme({ bgVignette: e.target.checked })}
                className="h-4 w-4 accent-[var(--accent-color)]"
              />
            </label>

            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-[var(--text-secondary)]">减弱动画效果</span>
              <input
                type="checkbox"
                checked={theme.reduceMotion}
                onChange={(e) => void updateTheme({ reduceMotion: e.target.checked })}
                className="h-4 w-4 accent-[var(--accent-color)]"
              />
            </label>

            <div className="flex items-center justify-between gap-3">
              <span className="text-[var(--text-secondary)]">界面字体</span>
              <select
                value={theme.fontFamily}
                onChange={(e) => void updateTheme({ fontFamily: e.target.value })}
                className="ui-input px-3 py-1.5 text-xs"
              >
                <option value="system">系统默认（清晰）</option>
                <option value="rounded">柔和圆体</option>
                <option value="serif">书卷衬线体</option>
                <option value="mono">等宽字体</option>
              </select>
            </div>
          </div>
        </GlassCard>
      </div>
    </div>
  )
}

interface SliderRowProps {
  label: string
  valueText: string
  min: number
  max: number
  step: number
  value: number
  onChange: (value: number) => void
}

function SliderRow({
  label,
  valueText,
  min,
  max,
  step,
  value,
  onChange
}: SliderRowProps) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-xs">
        <span className="text-[var(--text-secondary)]">{label}</span>
        <span className="font-mono text-[var(--text-muted)]">{valueText}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[var(--accent-color)] cursor-pointer"
      />
    </div>
  )
}
