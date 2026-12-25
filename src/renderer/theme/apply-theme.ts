import {
  SURFACE_PALETTES,
  type ThemeConfig,
  type ThemeSurfacePreset
} from '@shared/types'

const FONT_STACKS: Record<string, string> = {
  system:
    '"Segoe UI Variable Text", "Microsoft YaHei UI", "PingFang SC", system-ui, -apple-system, sans-serif',
  rounded:
    '"HarmonyOS Sans SC", "MiSans", "Yu Gothic UI", "Microsoft YaHei UI", sans-serif',
  serif: '"Source Han Serif SC", "Noto Serif SC", "Songti SC", Georgia, serif',
  mono: '"JetBrains Mono", "Cascadia Code", Consolas, monospace'
}

interface Rgb {
  r: number
  g: number
  b: number
}

function hexToRgb(hex: string): Rgb {
  const cleaned = hex.replace('#', '').trim()
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned
  const num = Number.parseInt(full, 16)
  if (Number.isNaN(num)) {
    return { r: 37, g: 99, b: 235 }
  }
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255
  }
}

function parseRgbTriplet(triplet: string): Rgb {
  const parts = triplet.split(',').map((s) => Number.parseInt(s.trim(), 10))
  return {
    r: Number.isFinite(parts[0]) ? parts[0] : 22,
    g: Number.isFinite(parts[1]) ? parts[1] : 27,
    b: Number.isFinite(parts[2]) ? parts[2] : 36
  }
}

function srgbChannelToLinear(channel: number): number {
  const c = channel / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

/** WCAG 2.1 相对亮度 (0 ~ 1) */
function relativeLuminance({ r, g, b }: Rgb): number {
  return (
    0.2126 * srgbChannelToLinear(r) +
    0.7152 * srgbChannelToLinear(g) +
    0.0722 * srgbChannelToLinear(b)
  )
}

/** WCAG 2.1 对比度比值 (1 ~ 21) */
function contrastRatio(lumA: number, lumB: number): number {
  const lighter = Math.max(lumA, lumB)
  const darker = Math.min(lumA, lumB)
  return (lighter + 0.05) / (darker + 0.05)
}

function rgbToHex({ r, g, b }: Rgb): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)))
  return `#${[clamp(r), clamp(g), clamp(b)]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`
}

function mixRgb(base: Rgb, target: Rgb, ratio: number): Rgb {
  return {
    r: base.r + (target.r - base.r) * ratio,
    g: base.g + (target.g - base.g) * ratio,
    b: base.b + (target.b - base.b) * ratio
  }
}

/** 基于 WCAG 2.1 自动为强调色按钮选择对比度更高的前景色 */
function getAccentForeground(accent: Rgb): string {
  const accentLum = relativeLuminance(accent)
  const whiteLum = 1
  const darkLum = relativeLuminance({ r: 15, g: 23, b: 42 }) // #0f172a
  return contrastRatio(accentLum, darkLum) >= contrastRatio(accentLum, whiteLum)
    ? '#0f172a'
    : '#ffffff'
}

/**
 * 为文字 / 图标 / 胶囊态生成满足 WCAG AA (>= 4.6:1) 的可读强调色：
 * 浅色模式下若强调色偏亮（如 #38bdf8 / #f59e0b），自动加深；
 * 暗色模式下若强调色偏暗（如 #2563eb），自动提亮。
 */
function getAccessibleAccentText(accent: Rgb, surface: Rgb, isDark: boolean): string {
  const surfaceLum = relativeLuminance(surface)
  const targetRatio = 4.6
  if (contrastRatio(relativeLuminance(accent), surfaceLum) >= targetRatio) {
    return rgbToHex(accent)
  }

  const anchor: Rgb = isDark ? { r: 248, g: 250, b: 252 } : { r: 15, g: 23, b: 42 }
  let low = 0
  let high = 1
  let best = anchor

  for (let i = 0; i < 12; i++) {
    const mid = (low + high) / 2
    const candidate = mixRgb(accent, anchor, mid)
    if (contrastRatio(relativeLuminance(candidate), surfaceLum) >= targetRatio) {
      best = candidate
      high = mid
    } else {
      low = mid
    }
  }
  return rgbToHex(best)
}

function resolveSurfacePreset(theme: ThemeConfig): ThemeSurfacePreset {
  if (theme.surfacePreset && SURFACE_PALETTES[theme.surfacePreset]) {
    const isPresetLight =
      theme.surfacePreset === 'pure-light' ||
      theme.surfacePreset === 'sakura-light' ||
      theme.surfacePreset === 'warm-paper'
    if ((theme.mode === 'light') === isPresetLight) {
      return theme.surfacePreset
    }
  }
  return theme.mode === 'light' ? 'pure-light' : 'slate-dark'
}

export function applyThemeToDocument(theme: ThemeConfig): void {
  const root = document.documentElement
  const accentRgb = hexToRgb(theme.accentColor)
  const { r, g, b } = accentRgb
  const isDark = theme.mode === 'dark'
  const surfacePreset = resolveSurfacePreset(theme)
  const palette = SURFACE_PALETTES[surfacePreset]
  const surfaceRgb = parseRgbTriplet(palette.glassSurfaceRgb)
  const accentText = getAccessibleAccentText(accentRgb, surfaceRgb, isDark)

  root.dataset.theme = theme.mode
  root.dataset.density = theme.layoutDensity
  root.dataset.reduceMotion = String(theme.reduceMotion)

  root.style.setProperty(
    '--bg-image',
    theme.bgImage ? `url("${theme.bgImage}")` : 'none'
  )
  root.style.setProperty('--bg-blur', `${theme.bgBlur}px`)
  root.style.setProperty('--bg-overlay-alpha', String(theme.bgOverlayAlpha))
  root.style.setProperty('--glass-blur', `${theme.glassBlur}px`)
  root.style.setProperty('--glass-alpha', String(theme.glassAlpha))
  root.style.setProperty('--r-lg', `${theme.radiusCard}px`)
  root.style.setProperty('--radius-card', 'var(--r-lg)')

  root.style.setProperty('--surface-base', palette.surfaceBase)
  root.style.setProperty('--surface-overlay-rgb', palette.surfaceOverlayRgb)
  root.style.setProperty('--glass-surface-rgb', palette.glassSurfaceRgb)
  root.style.setProperty('--glass-elevated-rgb', palette.glassElevatedRgb)

  root.style.setProperty('--accent-color', theme.accentColor)
  root.style.setProperty('--accent-rgb', `${r}, ${g}, ${b}`)
  root.style.setProperty('--accent-fg', getAccentForeground(accentRgb))
  root.style.setProperty('--accent-text', accentText)
  root.style.setProperty(
    '--accent-soft',
    `rgba(${r}, ${g}, ${b}, ${isDark ? 0.16 : 0.11})`
  )
  root.style.setProperty(
    '--accent-border',
    `rgba(${r}, ${g}, ${b}, ${isDark ? 0.38 : 0.32})`
  )
  root.style.setProperty(
    '--font-sans',
    FONT_STACKS[theme.fontFamily] ?? FONT_STACKS.system
  )
}
