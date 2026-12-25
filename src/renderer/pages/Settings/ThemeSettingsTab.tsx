import { useState } from 'react'
import {
  Image as ImageIcon,
  Palette,
  Sliders,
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
import {
  SettingsRow,
  SettingsSectionHeader,
  SettingsSlider,
  SettingsSwitch
} from './SettingsLayout'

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
    <div className="flex flex-col gap-[var(--space-block)]">
      {/* 主题预设区 */}
      <GlassCard padding="lg">
        <SettingsSectionHeader
          icon={<Palette className="h-4 w-4" />}
          title="精选主题"
          description="提供清爽浅色与护眼暗色风格，点击即可切换，也支持导入和分享主题文件"
          action={
            <>
              <button
                type="button"
                onClick={() => void handleImportPreset()}
                className="ui-btn-secondary inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-3 text-[length:var(--fs-label)] font-medium"
              >
                <Upload className="h-3.5 w-3.5" />
                导入主题
              </button>
              <button
                type="button"
                onClick={() => void handleExportCurrent()}
                className="ui-btn-secondary inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-3 text-[length:var(--fs-label)] font-medium"
              >
                <Download className="h-3.5 w-3.5" />
                导出当前主题
              </button>
            </>
          }
        />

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
                  'group flex cursor-pointer flex-col justify-between rounded-[var(--r-md)] p-3.5 text-left transition-all',
                  active
                    ? 'bg-[var(--accent-soft)] ring-2 ring-[var(--accent-color)] shadow-sm'
                    : 'bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)]'
                )}
              >
                {/* 迷你界面缩略图预览 */}
                <div
                  className="relative mb-3 h-20 w-full overflow-hidden rounded-[var(--r-sm)] p-2.5"
                  style={{ backgroundColor: palette.previewBg }}
                >
                  <div className="flex h-full gap-2">
                    <div
                      className="flex w-10 flex-col gap-1.5 rounded-[var(--r-sm)] p-1.5"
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
                        className="flex items-center justify-between rounded-[var(--r-sm)] px-2 py-1.5"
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
                          className="rounded-[var(--r-sm)]"
                          style={{ backgroundColor: palette.previewCard }}
                        />
                        <div
                          className="rounded-[var(--r-sm)]"
                          style={{ backgroundColor: palette.previewCard }}
                        />
                      </div>
                    </div>
                  </div>
                  <span
                    className="absolute top-2 right-2 rounded-full px-2 py-0.5 text-xs font-medium"
                    style={{
                      backgroundColor: isLightPreset
                        ? 'rgba(255, 255, 255, 0.92)'
                        : 'rgba(15, 23, 42, 0.8)',
                      color: isLightPreset ? '#1e293b' : '#f1f5f9'
                    }}
                  >
                    {isLightPreset ? '浅色' : '暗色'}
                  </span>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15"
                        style={{ backgroundColor: preset.config.accentColor }}
                      />
                      <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {preset.name}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {active && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-color)] px-2 py-0.5 text-xs font-semibold text-[var(--accent-fg)]">
                          <Check className="h-3 w-3" />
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
                          className="cursor-pointer rounded-[var(--r-sm)] p-1 text-[var(--text-muted)] opacity-0 transition-opacity group-hover:opacity-100 hover:text-[var(--danger-text)]"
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
            className="ui-input h-9 min-w-[220px] flex-1 px-3 text-sm"
          />
          <button
            type="button"
            onClick={() => void handleSavePreset()}
            className="accent-btn inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-4 text-[length:var(--fs-label)]"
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
            className="ui-btn-secondary inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-3.5 text-[length:var(--fs-label)] font-medium"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            恢复默认
          </button>
        </div>
      </GlassCard>

      {/* 色彩与背景对称双栏（等高） */}
      <div className="grid grid-cols-1 items-stretch gap-[var(--space-block)] lg:grid-cols-2">
        <GlassCard padding="lg" className="flex h-full flex-col">
          <SettingsSectionHeader
            icon={<Sliders className="h-4 w-4" />}
            title="色彩与质感"
            description="调节明暗底色、强调色与卡片磨砂参数"
          />

          <div className="divide-y divide-[var(--glass-border)]">
            <SettingsRow compact label="亮暗模式">
              <div className="flex rounded-[var(--r-sm)] bg-[var(--surface-subtle)] p-1">
                <button
                  type="button"
                  onClick={() => handleSwitchMode('light')}
                  className={cn(
                    'flex h-7 cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-3 text-[length:var(--fs-label)] font-medium transition-colors',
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
                    'flex h-7 cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-3 text-[length:var(--fs-label)] font-medium transition-colors',
                    theme.mode === 'dark'
                      ? 'accent-pill'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  )}
                >
                  <Moon className="h-3.5 w-3.5" />
                  暗色
                </button>
              </div>
            </SettingsRow>

            <SettingsRow compact label="界面底色">
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                {SURFACE_OPTIONS[theme.mode].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => void updateTheme({ surfacePreset: opt.id })}
                    className={cn(
                      'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-2.5 text-[length:var(--fs-label)] font-medium transition-colors',
                      activeSurface === opt.id
                        ? 'accent-pill'
                        : 'bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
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
            </SettingsRow>

            <SettingsRow
              compact
              align="start"
              label="主题强调色"
              description={theme.accentColor}
            >
              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                {ACCENT_SWATCHES.map((hex) => {
                  const selected = theme.accentColor.toLowerCase() === hex.toLowerCase()
                  return (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`选择强调色 ${hex}`}
                      onClick={() => void updateTheme({ accentColor: hex })}
                      className={cn(
                        'flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-transform hover:scale-110',
                        selected &&
                          'ring-2 ring-[var(--text-primary)] ring-offset-2 ring-offset-[var(--surface-base)]'
                      )}
                      style={{ backgroundColor: hex }}
                    >
                      {selected && <Check className="h-3.5 w-3.5 text-white drop-shadow" />}
                    </button>
                  )
                })}
                <label className="ui-btn-secondary inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-2.5 text-[length:var(--fs-label)]">
                  <span>自选</span>
                  <input
                    type="color"
                    value={theme.accentColor}
                    onChange={(e) => void updateTheme({ accentColor: e.target.value })}
                    className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
                  />
                </label>
              </div>
            </SettingsRow>

            <SettingsRow compact label="卡片磨砂模糊">
              <SettingsSlider
                ariaLabel="卡片磨砂模糊"
                valueText={`${theme.glassBlur}px`}
                min={0}
                max={32}
                step={1}
                value={theme.glassBlur}
                onChange={(v) => void updateTheme({ glassBlur: v })}
              />
            </SettingsRow>

            <SettingsRow compact label="卡片不透明度">
              <SettingsSlider
                ariaLabel="卡片不透明度"
                valueText={`${Math.round(theme.glassAlpha * 100)}%`}
                min={30}
                max={98}
                step={1}
                value={Math.round(theme.glassAlpha * 100)}
                onChange={(v) => void updateTheme({ glassAlpha: v / 100 })}
              />
            </SettingsRow>

            <SettingsRow compact label="卡片圆角大小">
              <SettingsSlider
                ariaLabel="卡片圆角大小"
                valueText={`${theme.radiusCard}px`}
                min={6}
                max={26}
                step={1}
                value={theme.radiusCard}
                onChange={(v) => void updateTheme({ radiusCard: v })}
              />
            </SettingsRow>
          </div>
        </GlassCard>

        {/* 背景壁纸与阅读设置 */}
        <GlassCard padding="lg" className="flex h-full flex-col">
          <SettingsSectionHeader
            icon={<ImageIcon className="h-4 w-4" />}
            title="自定义壁纸与字体"
            description="配置全局背景图、氛围特效与界面字体"
            action={
              theme.bgImage ? (
                <button
                  type="button"
                  onClick={() =>
                    void updateTheme({
                      bgBlur: 0,
                      bgOverlayAlpha: 0.24,
                      bgVignette: false,
                      bgAmbient: false
                    })
                  }
                  className="cursor-pointer text-[length:var(--fs-label)] font-medium text-[var(--accent-text)] hover:underline"
                >
                  一键清晰原图
                </button>
              ) : undefined
            }
          />

          <div className="divide-y divide-[var(--glass-border)]">
            <SettingsRow compact align="start" label="背景壁纸">
              <div className="flex w-full flex-wrap items-center justify-end gap-3">
                <div
                  className="flex h-16 w-28 shrink-0 items-center justify-center overflow-hidden rounded-[var(--r-md)] bg-[var(--surface-subtle)] bg-cover bg-center text-xs text-[var(--text-muted)]"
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
                    className="accent-btn inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-3.5 text-[length:var(--fs-label)]"
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    选择本地壁纸
                  </button>
                  {theme.bgImage && (
                    <button
                      type="button"
                      onClick={() => void updateTheme({ bgImage: null })}
                      className="ui-btn-secondary inline-flex h-9 cursor-pointer items-center rounded-[var(--r-sm)] px-3.5 text-[length:var(--fs-label)] hover:text-[var(--danger-text)]"
                    >
                      移除
                    </button>
                  )}
                </div>
              </div>
            </SettingsRow>

            <SettingsRow compact label="壁纸模糊度">
              <SettingsSlider
                ariaLabel="壁纸模糊度"
                valueText={`${theme.bgBlur}px`}
                min={0}
                max={40}
                step={1}
                value={theme.bgBlur}
                onChange={(v) => void updateTheme({ bgBlur: v })}
              />
            </SettingsRow>

            <SettingsRow compact label="壁纸柔化遮罩">
              <SettingsSlider
                ariaLabel="壁纸柔化遮罩"
                valueText={`${Math.round(theme.bgOverlayAlpha * 100)}%`}
                min={0}
                max={95}
                step={1}
                value={Math.round(theme.bgOverlayAlpha * 100)}
                onChange={(v) => void updateTheme({ bgOverlayAlpha: v / 100 })}
              />
            </SettingsRow>

            <SettingsRow compact label="环境光渐变氛围">
              <SettingsSwitch
                ariaLabel="环境光渐变氛围"
                checked={theme.bgAmbient}
                onChange={(checked) => void updateTheme({ bgAmbient: checked })}
              />
            </SettingsRow>

            <SettingsRow compact label="四周暗角氛围">
              <SettingsSwitch
                ariaLabel="四周暗角氛围"
                checked={theme.bgVignette}
                onChange={(checked) => void updateTheme({ bgVignette: checked })}
              />
            </SettingsRow>

            <SettingsRow compact label="减弱动画效果">
              <SettingsSwitch
                ariaLabel="减弱动画效果"
                checked={theme.reduceMotion}
                onChange={(checked) => void updateTheme({ reduceMotion: checked })}
              />
            </SettingsRow>

            <SettingsRow compact label="界面字体">
              <select
                value={theme.fontFamily}
                onChange={(e) => void updateTheme({ fontFamily: e.target.value })}
                className="ui-input h-9 w-full max-w-[220px] px-3 text-[length:var(--fs-label)]"
              >
                <option value="system">系统默认（清晰）</option>
                <option value="rounded">柔和圆体</option>
                <option value="serif">书卷衬线体</option>
                <option value="mono">等宽字体</option>
              </select>
            </SettingsRow>
          </div>
        </GlassCard>
      </div>
    </div>
  )
}
