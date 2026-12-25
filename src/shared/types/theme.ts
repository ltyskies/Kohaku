export type ThemeMode = 'dark' | 'light'
export type LayoutDensity = 'comfortable' | 'compact'
export type CardViewMode = 'poster' | 'grid' | 'list'

export type ThemeSurfacePreset =
  | 'pure-light'
  | 'sakura-light'
  | 'warm-paper'
  | 'slate-dark'
  | 'amber-night'
  | 'violet-night'

export interface ThemeConfig {
  mode: ThemeMode
  surfacePreset?: ThemeSurfacePreset
  accentColor: string
  bgImage: string | null
  bgBlur: number
  bgOverlayAlpha: number
  bgVignette: boolean
  bgAmbient: boolean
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

export interface SurfacePalette {
  surfaceBase: string
  surfaceOverlayRgb: string
  glassSurfaceRgb: string
  glassElevatedRgb: string
  previewBg: string
  previewCard: string
}

export const SURFACE_PALETTES: Record<ThemeSurfacePreset, SurfacePalette> = {
  'pure-light': {
    surfaceBase: '#f4f6fa',
    surfaceOverlayRgb: '244, 246, 250',
    glassSurfaceRgb: '255, 255, 255',
    glassElevatedRgb: '248, 250, 252',
    previewBg: '#f4f6fa',
    previewCard: '#ffffff'
  },
  'sakura-light': {
    surfaceBase: '#fdf6f9',
    surfaceOverlayRgb: '253, 246, 249',
    glassSurfaceRgb: '255, 255, 255',
    glassElevatedRgb: '254, 242, 248',
    previewBg: '#fdf6f9',
    previewCard: '#ffffff'
  },
  'warm-paper': {
    surfaceBase: '#f7f4ee',
    surfaceOverlayRgb: '247, 244, 238',
    glassSurfaceRgb: '255, 253, 249',
    glassElevatedRgb: '250, 246, 238',
    previewBg: '#f7f4ee',
    previewCard: '#fffdf9'
  },
  'slate-dark': {
    surfaceBase: '#0d1117',
    surfaceOverlayRgb: '13, 17, 23',
    glassSurfaceRgb: '22, 27, 36',
    glassElevatedRgb: '30, 37, 50',
    previewBg: '#0d1117',
    previewCard: '#161b24'
  },
  'amber-night': {
    surfaceBase: '#111015',
    surfaceOverlayRgb: '17, 16, 21',
    glassSurfaceRgb: '26, 24, 32',
    glassElevatedRgb: '36, 33, 44',
    previewBg: '#111015',
    previewCard: '#1a1820'
  },
  'violet-night': {
    surfaceBase: '#0f1020',
    surfaceOverlayRgb: '15, 16, 32',
    glassSurfaceRgb: '24, 25, 46',
    glassElevatedRgb: '34, 36, 64',
    previewBg: '#0f1020',
    previewCard: '#18192e'
  }
}

export const DEFAULT_THEME_CONFIG: ThemeConfig = {
  mode: 'light',
  surfacePreset: 'pure-light',
  accentColor: '#2563eb',
  bgImage: null,
  bgBlur: 2,
  bgOverlayAlpha: 0.34,
  bgVignette: false,
  bgAmbient: false,
  glassBlur: 18,
  glassAlpha: 0.88,
  radiusCard: 16,
  sidebarCollapsed: false,
  layoutDensity: 'comfortable',
  cardViewMode: 'poster',
  reduceMotion: false,
  fontFamily: 'system'
}

export const BUILTIN_THEME_PRESETS: ThemePreset[] = [
  {
    id: 'pure-light',
    name: '晴空浅白',
    description: '基础极简浅色，明亮通透、长时间看番和整理库不累眼',
    builtIn: true,
    config: {
      ...DEFAULT_THEME_CONFIG,
      mode: 'light',
      surfacePreset: 'pure-light',
      accentColor: '#2563eb',
      glassBlur: 18,
      glassAlpha: 0.88,
      bgOverlayAlpha: 0.3,
      bgVignette: false,
      bgAmbient: false,
      radiusCard: 16
    }
  },
  {
    id: 'sakura-snow',
    name: '樱花初雪',
    description: '轻盈柔白搭配淡樱粉点缀，清爽日系二次元浅色风格',
    builtIn: true,
    config: {
      ...DEFAULT_THEME_CONFIG,
      mode: 'light',
      surfacePreset: 'sakura-light',
      accentColor: '#ec4899',
      glassBlur: 20,
      glassAlpha: 0.86,
      bgOverlayAlpha: 0.28,
      bgVignette: false,
      bgAmbient: false,
      radiusCard: 16
    }
  },
  {
    id: 'morning-paper',
    name: '和纸暖茶',
    description: '护眼暖白米纸底色与琥珀金，适合静心阅读作品简介',
    builtIn: true,
    config: {
      ...DEFAULT_THEME_CONFIG,
      mode: 'light',
      surfacePreset: 'warm-paper',
      accentColor: '#d97706',
      glassBlur: 16,
      glassAlpha: 0.88,
      bgOverlayAlpha: 0.3,
      bgVignette: false,
      bgAmbient: false,
      radiusCard: 16
    }
  },
  {
    id: 'celestial-cyan',
    name: '深邃夜空',
    description: '纯净深蓝灰暗色主题，清爽克制，夜间追番观感极佳',
    builtIn: true,
    config: {
      ...DEFAULT_THEME_CONFIG,
      mode: 'dark',
      surfacePreset: 'slate-dark',
      accentColor: '#38bdf8',
      glassBlur: 18,
      glassAlpha: 0.78,
      bgOverlayAlpha: 0.42,
      bgVignette: false,
      bgAmbient: false,
      radiusCard: 16
    }
  },
  {
    id: 'kohaku-amber',
    name: '琥珀夜幕',
    description: '经典暖炭暗色与琥珀金，温和不刺眼的夜间推 Gal 氛围',
    builtIn: true,
    config: {
      ...DEFAULT_THEME_CONFIG,
      mode: 'dark',
      surfacePreset: 'amber-night',
      accentColor: '#f59e0b',
      glassBlur: 18,
      glassAlpha: 0.78,
      bgOverlayAlpha: 0.42,
      bgVignette: false,
      bgAmbient: false,
      radiusCard: 16
    }
  },
  {
    id: 'sakura-dusk',
    name: '紫藤星夜',
    description: '深靛夜色配柔和紫罗兰强调色，静谧梦幻的暗色体验',
    builtIn: true,
    config: {
      ...DEFAULT_THEME_CONFIG,
      mode: 'dark',
      surfacePreset: 'violet-night',
      accentColor: '#a78bfa',
      glassBlur: 20,
      glassAlpha: 0.76,
      bgOverlayAlpha: 0.4,
      bgVignette: false,
      bgAmbient: false,
      radiusCard: 16
    }
  }
]
