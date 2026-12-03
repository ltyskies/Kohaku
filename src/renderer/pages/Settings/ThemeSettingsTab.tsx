import { useState } from 'react'
import {
  Image as ImageIcon,
  Trash2,
  Download,
  Upload,
  Plus,
  RotateCcw,
  Sun,
  Moon
} from 'lucide-react'
import {
  BUILTIN_THEME_PRESETS,
  DEFAULT_THEME_CONFIG,
  type ThemePreset
} from '@shared/types'
import { GlassCard } from '@renderer/components/GlassCard'
import { useAppStore } from '@renderer/stores/useAppStore'
import { cn } from '@renderer/lib/cn'

const ACCENT_SWATCHES = [
  '#f59e0b',
  '#f472b6',
  '#38bdf8',
  '#a78bfa',
  '#34d399',
  '#fb7185',
  '#f97316',
  '#60a5fa'
]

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
      pushToast('主题预设已导出为 JSON 文件', 'success')
    }
  }

  const handleImportPreset = async () => {
    const res = await window.api.settings.importTheme()
    if (res.canceled) return
    if (res.error || !res.preset) {
      pushToast(res.error ?? '主题导入失败', 'error')
      return
    }
    await addImportedPreset(res.preset)
  }

  const handleSavePreset = async () => {
    if (!newPresetName.trim()) {
      pushToast('请先输入主题预设名称', 'error')
      return
    }
    await saveCustomPreset(newPresetName)
    setNewPresetName('')
  }

  const allPresets = [...BUILTIN_THEME_PRESETS, ...themePresets]

  return (
    <div className="flex flex-col gap-5">
      {/* 主题预设区 */}
      <GlassCard>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold">主题预设</h3>
            <p className="text-xs text-[var(--text-muted)]">
              实时切换内置或自定义预设，支持导出与导入 JSON 分享
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleImportPreset()}
              className="flex items-center gap-1.5 rounded-lg border border-[var(--glass-border)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--glass-border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              导入 JSON
            </button>
            <button
              type="button"
              onClick={() => void handleExportCurrent()}
              className="flex items-center gap-1.5 rounded-lg border border-[var(--glass-border)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--glass-border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              导出当前主题
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {allPresets.map((preset) => (
            <div
              key={preset.id}
              className="glass-subtle group flex flex-col justify-between p-3.5 transition-all hover:border-[var(--accent-border)]"
            >
              <div className="mb-3 flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="h-4 w-4 shrink-0 rounded-full ring-2 ring-white/20"
                    style={{ backgroundColor: preset.config.accentColor }}
                  />
                  <span className="text-sm font-medium text-[var(--text-primary)]">
                    {preset.name}
                  </span>
                </div>
                {!preset.builtIn && (
                  <button
                    type="button"
                    title="删除预设"
                    onClick={() => void deleteCustomPreset(preset.id)}
                    className="text-[var(--text-muted)] opacity-0 transition-opacity group-hover:opacity-100 hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <p className="mb-3 line-clamp-2 text-xs text-[var(--text-muted)]">
                {preset.description || (preset.config.mode === 'dark' ? '暗色主题' : '浅色主题')}
              </p>
              <button
                type="button"
                onClick={() => void applyPreset(preset)}
                className="w-full rounded-lg border border-[var(--glass-border)] py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-color)] cursor-pointer"
              >
                应用预设
              </button>
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--glass-border)] pt-4">
          <input
            type="text"
            value={newPresetName}
            onChange={(e) => setNewPresetName(e.target.value)}
            placeholder="输入名称，将当前外观保存为自定义预设..."
            className="flex-1 min-w-[220px] rounded-lg border border-[var(--glass-border)] bg-black/15 px-3 py-1.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-border)]"
          />
          <button
            type="button"
            onClick={() => void handleSavePreset()}
            className="accent-btn flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            保存当前预设
          </button>
          <button
            type="button"
            onClick={() => {
              void updateTheme({ ...DEFAULT_THEME_CONFIG })
              pushToast('已重置为默认琥珀主题', 'info')
            }}
            className="flex items-center gap-1.5 rounded-lg border border-[var(--glass-border)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            恢复默认
          </button>
        </div>
      </GlassCard>

      {/* 色彩与模式 */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <GlassCard>
          <h3 className="mb-4 text-base font-semibold">色彩与模式</h3>

          <div className="mb-4 flex items-center justify-between">
            <span className="text-sm text-[var(--text-secondary)]">外观模式</span>
            <div className="flex rounded-lg border border-[var(--glass-border)] p-0.5">
              <button
                type="button"
                onClick={() => void updateTheme({ mode: 'dark' })}
                className={cn(
                  'flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors cursor-pointer',
                  theme.mode === 'dark'
                    ? 'accent-pill'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                )}
              >
                <Moon className="h-3.5 w-3.5" />
                暗色
              </button>
              <button
                type="button"
                onClick={() => void updateTheme({ mode: 'light' })}
                className={cn(
                  'flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors cursor-pointer',
                  theme.mode === 'light'
                    ? 'accent-pill'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                )}
              >
                <Sun className="h-3.5 w-3.5" />
                浅色
              </button>
            </div>
          </div>

          <div className="mb-4">
            <div className="mb-2 flex items-center justify-between text-sm">
              <span className="text-[var(--text-secondary)]">强调色</span>
              <span className="font-mono text-xs text-[var(--text-muted)]">
                {theme.accentColor}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {ACCENT_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`选择强调色 ${hex}`}
                  onClick={() => void updateTheme({ accentColor: hex })}
                  className={cn(
                    'h-7 w-7 rounded-full transition-transform hover:scale-110 cursor-pointer',
                    theme.accentColor.toLowerCase() === hex.toLowerCase() &&
                      'ring-2 ring-white ring-offset-2 ring-offset-transparent'
                  )}
                  style={{ backgroundColor: hex }}
                />
              ))}
              <label className="ml-1 flex items-center gap-1.5 rounded-lg border border-[var(--glass-border)] px-2.5 py-1 text-xs text-[var(--text-secondary)] cursor-pointer hover:border-[var(--glass-border-strong)]">
                <span>自定义</span>
                <input
                  type="color"
                  value={theme.accentColor}
                  onChange={(e) => void updateTheme({ accentColor: e.target.value })}
                  className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
                />
              </label>
            </div>
          </div>

          <div className="space-y-3 border-t border-[var(--glass-border)] pt-4">
            <SliderRow
              label="毛玻璃模糊度"
              valueText={`${theme.glassBlur}px`}
              min={0}
              max={32}
              step={1}
              value={theme.glassBlur}
              onChange={(v) => void updateTheme({ glassBlur: v })}
            />
            <SliderRow
              label="毛玻璃不透明度"
              valueText={`${Math.round(theme.glassAlpha * 100)}%`}
              min={25}
              max={95}
              step={1}
              value={Math.round(theme.glassAlpha * 100)}
              onChange={(v) => void updateTheme({ glassAlpha: v / 100 })}
            />
            <SliderRow
              label="卡片圆角半径"
              valueText={`${theme.radiusCard}px`}
              min={4}
              max={28}
              step={1}
              value={theme.radiusCard}
              onChange={(v) => void updateTheme({ radiusCard: v })}
            />
          </div>
        </GlassCard>

        {/* 背景壁纸与布局 */}
        <GlassCard>
          <h3 className="mb-4 text-base font-semibold">自定义壁纸与布局</h3>

          <div className="mb-4 flex items-center gap-3">
            <div
              className="flex h-16 w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[var(--glass-border)] bg-black/25 bg-cover bg-center text-xs text-[var(--text-muted)]"
              style={
                theme.bgImage
                  ? { backgroundImage: `url("${theme.bgImage}")` }
                  : undefined
              }
            >
              {!theme.bgImage && '无壁纸'}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleImportWallpaper()}
                className="accent-btn flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs cursor-pointer"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                选择本地壁纸
              </button>
              {theme.bgImage && (
                <button
                  type="button"
                  onClick={() => void updateTheme({ bgImage: null })}
                  className="rounded-lg border border-[var(--glass-border)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-rose-400 cursor-pointer"
                >
                  清除壁纸
                </button>
              )}
            </div>
          </div>

          <div className="space-y-3">
            <SliderRow
              label="壁纸高斯模糊"
              valueText={`${theme.bgBlur}px`}
              min={0}
              max={40}
              step={1}
              value={theme.bgBlur}
              onChange={(v) => void updateTheme({ bgBlur: v })}
            />
            <SliderRow
              label="背景遮罩浓度"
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
                  className="text-[11px] text-[var(--accent-color)] hover:underline cursor-pointer"
                >
                  一键清晰原图（0 模糊 / 24% 遮罩）
                </button>
              </div>
            )}
          </div>

          <div className="mt-4 space-y-3 border-t border-[var(--glass-border)] pt-4 text-sm">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-[var(--text-secondary)]">背景暗角氛围</span>
              <input
                type="checkbox"
                checked={theme.bgVignette}
                onChange={(e) => void updateTheme({ bgVignette: e.target.checked })}
                className="h-4 w-4 accent-[var(--accent-color)]"
              />
            </label>

            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-[var(--text-secondary)]">减少界面动效</span>
              <input
                type="checkbox"
                checked={theme.reduceMotion}
                onChange={(e) => void updateTheme({ reduceMotion: e.target.checked })}
                className="h-4 w-4 accent-[var(--accent-color)]"
              />
            </label>

            <div className="flex items-center justify-between">
              <span className="text-[var(--text-secondary)]">默认字体风格</span>
              <select
                value={theme.fontFamily}
                onChange={(e) => void updateTheme({ fontFamily: e.target.value })}
                className="rounded-lg border border-[var(--glass-border)] bg-[var(--surface-base)] px-2.5 py-1 text-xs text-[var(--text-primary)] outline-none"
              >
                <option value="system">系统默认无衬线</option>
                <option value="rounded">二次元圆润风格</option>
                <option value="serif">文艺衬线体</option>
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
      <div className="mb-1 flex items-center justify-between text-xs">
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
