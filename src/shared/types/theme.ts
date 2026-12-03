export type ThemeMode = 'dark' | 'light'
export type LayoutDensity = 'comfortable' | 'compact'
export type CardViewMode = 'poster' | 'grid' | 'list'

export interface ThemeConfig {
  mode: ThemeMode
  accentColor: string
  bgImage: string | null
  bgBlur: number
  bgOverlayAlpha: number
  bgVignette: boolean
  glassBlur: number
  glassAlpha: number
  radiusCard: number
  sidebarCollapsed: boolean
  layoutDensity: LayoutDensity
  cardViewMode: CardViewMode
  reduceMotion: boolean
  fontFamily: string
}

export interface ThemePreset {
  id: string
  name: string
  description?: string
  builtIn?: boolean
  config: ThemeConfig
}

export const DEFAULT_THEME_CONFIG: ThemeConfig = {
  mode: 'dark',
  accentColor: '#f59e0b',
  bgImage: null,
  bgBlur: 2,
  bgOverlayAlpha: 0.36,
  bgVignette: false,
  glassBlur: 16,
  glassAlpha: 0.62,
  radiusCard: 16,
  sidebarCollapsed: false,
  layoutDensity: 'comfortable',
  cardViewMode: 'poster',
  reduceMotion: false,
  fontFamily: 'system'
}

export const BUILTIN_THEME_PRESETS: ThemePreset[] = [
  {
    id: 'kohaku-amber',
    name: '琥珀夜色 (Kohaku)',
    description: '默认深邃暖琥珀毛玻璃主题，适合夜间推 Gal 与追番',
    builtIn: true,
    config: { ...DEFAULT_THEME_CONFIG }
  },
  {
    id: 'sakura-dusk',
    name: '樱落薄暮',
    description: '柔和樱粉强调色与通透毛玻璃层次',
    builtIn: true,
    config: {
      ...DEFAULT_THEME_CONFIG,
      mode: 'dark',
      accentColor: '#f472b6',
      glassBlur: 20,
      glassAlpha: 0.56,
      bgOverlayAlpha: 0.34,
      radiusCard: 18
    }
  },
  {
    id: 'celestial-cyan',
    name: '星海苍蓝',
    description: '清爽二次元赛博冷蓝风格',
    builtIn: true,
    config: {
      ...DEFAULT_THEME_CONFIG,
      mode: 'dark',
      accentColor: '#38bdf8',
      glassBlur: 18,
      glassAlpha: 0.58,
      bgOverlayAlpha: 0.38,
      radiusCard: 14
    }
  },
  {
    id: 'morning-paper',
    name: '晨光和纸',
    description: '高可读性浅色暖白玻璃主题',
    builtIn: true,
    config: {
      ...DEFAULT_THEME_CONFIG,
      mode: 'light',
      accentColor: '#d97706',
      glassBlur: 16,
      glassAlpha: 0.76,
      bgOverlayAlpha: 0.32,
      bgVignette: false,
      radiusCard: 16
    }
  }
]
