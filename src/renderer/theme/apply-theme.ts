import type { ThemeConfig } from '@shared/types'

const FONT_STACKS: Record<string, string> = {
  system:
    '"Segoe UI Variable Text", "Microsoft YaHei UI", "PingFang SC", system-ui, -apple-system, sans-serif',
  rounded:
    '"HarmonyOS Sans SC", "MiSans", "Yu Gothic UI", "Microsoft YaHei UI", sans-serif',
  serif: '"Source Han Serif SC", "Noto Serif SC", "Songti SC", Georgia, serif',
  mono: '"JetBrains Mono", "Cascadia Code", Consolas, monospace'
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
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
    return { r: 245, g: 158, b: 11 }
  }
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255
  }
}

export function applyThemeToDocument(theme: ThemeConfig): void {
  const root = document.documentElement
  const { r, g, b } = hexToRgb(theme.accentColor)
  const isDark = theme.mode === 'dark'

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
  root.style.setProperty('--radius-card', `${theme.radiusCard}px`)
  root.style.setProperty('--accent-color', theme.accentColor)
  root.style.setProperty('--accent-rgb', `${r}, ${g}, ${b}`)
  root.style.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, ${isDark ? 0.18 : 0.14})`)
  root.style.setProperty('--accent-border', `rgba(${r}, ${g}, ${b}, ${isDark ? 0.42 : 0.36})`)
  root.style.setProperty(
    '--font-sans',
    FONT_STACKS[theme.fontFamily] ?? FONT_STACKS.system
  )
}
