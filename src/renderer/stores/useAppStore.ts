import { create } from 'zustand'
import {
  DEFAULT_DANMAKU_CONFIG,
  DEFAULT_GENERAL_CONFIG,
  DEFAULT_PROXY_CONFIG,
  DEFAULT_THEME_CONFIG,
  DEFAULT_TOOLS_CONFIG,
  type AppInfo,
  type AppSettingsBundle,
  type BgmUserProfile,
  type DanmakuConfig,
  type GeneralConfig,
  type ProxyConfig,
  type SecretKey,
  type SecretStatusMap,
  type ThemeConfig,
  type ThemePreset,
  type AppToolsConfig
} from '@shared/types'
import { applyThemeToDocument } from '@renderer/theme/apply-theme'
import { formatUserError } from '@shared/utils/error-message'

export type NavPage = 'dashboard' | 'galgame' | 'anime' | 'settings'
export type SettingsTab = 'theme' | 'accounts' | 'danmaku' | 'tools' | 'data'

export interface ToastItem {
  id: string
  message: string
  tone: 'info' | 'success' | 'error'
}

interface AppState {
  hydrated: boolean
  activePage: NavPage
  appInfo: AppInfo | null
  theme: ThemeConfig
  themePresets: ThemePreset[]
  tools: AppToolsConfig
  proxy: ProxyConfig
  general: GeneralConfig
  danmaku: DanmakuConfig
  secrets: SecretStatusMap
  bgmProfile: BgmUserProfile | null
  bgmLoggingIn: boolean
  toasts: ToastItem[]
  pendingGalgameId: string | null
  pendingGalgameImport: boolean
  pendingAnimeSubjectId: number | null
  pendingSettingsTab: SettingsTab | null

  hydrate: () => Promise<void>
  setActivePage: (page: NavPage) => void
  openGalgameDetail: (gameId: string) => void
  clearPendingGalgameDetail: () => void
  openGalgameImport: () => void
  clearPendingGalgameImport: () => void
  openAnimeSubject: (subjectId: number) => void
  clearPendingAnimeSubject: () => void
  openSettingsTab: (tab: SettingsTab) => void
  clearPendingSettingsTab: () => void

  updateTheme: (patch: Partial<ThemeConfig>, persist?: boolean) => Promise<void>
  applyPreset: (preset: ThemePreset) => Promise<void>
  saveCustomPreset: (name: string, description?: string) => Promise<void>
  deleteCustomPreset: (presetId: string) => Promise<void>
  addImportedPreset: (preset: ThemePreset) => Promise<void>

  updateTools: (patch: Partial<AppToolsConfig>) => Promise<void>
  updateProxy: (patch: Partial<ProxyConfig>) => Promise<void>
  updateGeneral: (patch: Partial<GeneralConfig>) => Promise<void>
  updateDanmaku: (patch: Partial<DanmakuConfig>, immediate?: boolean) => Promise<void>
  toggleNsfwSafeMode: () => Promise<void>

  saveSecret: (key: SecretKey, value: string) => Promise<void>
  removeSecret: (key: SecretKey) => Promise<void>
  refreshBgmProfile: () => Promise<void>
  loginBangumi: () => Promise<boolean>
  logoutBangumi: () => Promise<void>

  pushToast: (message: string, tone?: ToastItem['tone']) => void
  dismissToast: (id: string) => void
}

const EMPTY_SECRETS: SecretStatusMap = {
  bangumi_token: { configured: false },
  dandanplay_secret: { configured: false },
  ymgal_secret: { configured: false }
}

let themePersistTimer: ReturnType<typeof setTimeout> | null = null
let danmakuPersistTimer: ReturnType<typeof setTimeout> | null = null

export const useAppStore = create<AppState>((set, get) => ({
  hydrated: false,
  activePage: 'dashboard',
  appInfo: null,
  theme: DEFAULT_THEME_CONFIG,
  themePresets: [],
  tools: DEFAULT_TOOLS_CONFIG,
  proxy: DEFAULT_PROXY_CONFIG,
  general: DEFAULT_GENERAL_CONFIG,
  danmaku: DEFAULT_DANMAKU_CONFIG,
  secrets: EMPTY_SECRETS,
  bgmProfile: null,
  bgmLoggingIn: false,
  toasts: [],
  pendingGalgameId: null,
  pendingGalgameImport: false,
  pendingAnimeSubjectId: null,
  pendingSettingsTab: null,

  hydrate: async () => {
    try {
      const [bundle, info, secrets]: [AppSettingsBundle, AppInfo, SecretStatusMap] =
        await Promise.all([
          window.api.settings.getBundle(),
          window.api.app.getInfo(),
          window.api.secrets.getStatus()
        ])
      applyThemeToDocument(bundle.theme)
      set({
        hydrated: true,
        appInfo: info,
        theme: bundle.theme,
        themePresets: bundle.themePresets,
        tools: bundle.tools,
        proxy: bundle.proxy,
        general: bundle.general,
        danmaku: bundle.danmaku ?? DEFAULT_DANMAKU_CONFIG,
        secrets
      })
      if (secrets.bangumi_token.configured) {
        void get().refreshBgmProfile()
      }
    } catch (err) {
      applyThemeToDocument(DEFAULT_THEME_CONFIG)
      set({ hydrated: true })
      get().pushToast(
        formatUserError(err, '加载设置失败，已使用默认配置', '初始化设置失败'),
        'error'
      )
    }
  },

  setActivePage: (page) => set({ activePage: page }),

  openGalgameDetail: (gameId) =>
    set({ activePage: 'galgame', pendingGalgameId: gameId, pendingGalgameImport: false }),

  clearPendingGalgameDetail: () => set({ pendingGalgameId: null }),

  openGalgameImport: () =>
    set({ activePage: 'galgame', pendingGalgameId: null, pendingGalgameImport: true }),

  clearPendingGalgameImport: () => set({ pendingGalgameImport: false }),

  openAnimeSubject: (subjectId) =>
    set({ activePage: 'anime', pendingAnimeSubjectId: subjectId }),

  clearPendingAnimeSubject: () => set({ pendingAnimeSubjectId: null }),

  openSettingsTab: (tab) =>
    set({ activePage: 'settings', pendingSettingsTab: tab }),

  clearPendingSettingsTab: () => set({ pendingSettingsTab: null }),

  updateTheme: async (patch, persist = true) => {
    const nextTheme: ThemeConfig = { ...get().theme, ...patch }
    applyThemeToDocument(nextTheme)
    set({ theme: nextTheme })

    if (!persist) return

    if (themePersistTimer) {
      clearTimeout(themePersistTimer)
    }
    themePersistTimer = setTimeout(() => {
      void window.api.settings.updateSection('theme', get().theme)
    }, 180)
  },

  applyPreset: async (preset) => {
    const nextTheme: ThemeConfig = {
      ...preset.config,
      sidebarCollapsed: get().theme.sidebarCollapsed
    }
    applyThemeToDocument(nextTheme)
    set({ theme: nextTheme })
    await window.api.settings.updateSection('theme', nextTheme)
    get().pushToast(`已应用主题预设「${preset.name}」`, 'success')
  },

  saveCustomPreset: async (name, description) => {
    const trimmed = name.trim()
    if (!trimmed) return
    const preset: ThemePreset = {
      id: `custom-${Date.now().toString(36)}`,
      name: trimmed,
      description: description?.trim() || '自定义主题预设',
      builtIn: false,
      config: { ...get().theme }
    }
    const nextPresets = [preset, ...get().themePresets]
    set({ themePresets: nextPresets })
    await window.api.settings.updateSection('themePresets', nextPresets)
    get().pushToast(`已保存预设「${trimmed}」`, 'success')
  },

  deleteCustomPreset: async (presetId) => {
    const nextPresets = get().themePresets.filter((p) => p.id !== presetId)
    set({ themePresets: nextPresets })
    await window.api.settings.updateSection('themePresets', nextPresets)
    get().pushToast('已删除自定义主题预设', 'info')
  },

  addImportedPreset: async (preset) => {
    const nextPresets = [preset, ...get().themePresets]
    set({ themePresets: nextPresets })
    await window.api.settings.updateSection('themePresets', nextPresets)
    await get().applyPreset(preset)
  },

  updateTools: async (patch) => {
    const nextTools = { ...get().tools, ...patch }
    set({ tools: nextTools })
    await window.api.settings.updateSection('tools', nextTools)
  },

  updateProxy: async (patch) => {
    const nextProxy = { ...get().proxy, ...patch }
    set({ proxy: nextProxy })
    await window.api.settings.updateSection('proxy', nextProxy)
  },

  updateGeneral: async (patch) => {
    const nextGeneral = { ...get().general, ...patch }
    set({ general: nextGeneral })
    await window.api.settings.updateSection('general', nextGeneral)
  },

  updateDanmaku: async (patch, immediate = false) => {
    const nextDanmaku: DanmakuConfig = { ...get().danmaku, ...patch }
    set({ danmaku: nextDanmaku })

    if (danmakuPersistTimer) {
      clearTimeout(danmakuPersistTimer)
      danmakuPersistTimer = null
    }

    if (immediate) {
      await window.api.settings.updateSection('danmaku', nextDanmaku)
      return
    }

    danmakuPersistTimer = setTimeout(() => {
      danmakuPersistTimer = null
      void window.api.settings.updateSection('danmaku', get().danmaku)
    }, 220)
  },

  toggleNsfwSafeMode: async () => {
    const nextValue = !get().general.nsfwSafeMode
    await get().updateGeneral({ nsfwSafeMode: nextValue })
    get().pushToast(
      nextValue ? '已开启隐私模糊（敏感封面已隐藏）' : '已关闭隐私模糊',
      'info'
    )
  },

  saveSecret: async (key, value) => {
    try {
      const secrets = await window.api.secrets.set(key, value)
      set({ secrets })
      if (key === 'bangumi_token') {
        void get().refreshBgmProfile()
      }
      get().pushToast('授权信息已安全保存', 'success')
    } catch (err) {
      get().pushToast(
        formatUserError(err, '授权信息保存失败，请稍后重试'),
        'error'
      )
    }
  },

  removeSecret: async (key) => {
    const secrets = await window.api.secrets.delete(key)
    set({
      secrets,
      ...(key === 'bangumi_token' ? { bgmProfile: null } : {})
    })
    get().pushToast('已清除保存的授权信息', 'info')
  },

  refreshBgmProfile: async () => {
    if (typeof window.api?.anime?.getBgmMe !== 'function') {
      set({ bgmProfile: null })
      return
    }
    try {
      const profile = await window.api.anime.getBgmMe()
      set({ bgmProfile: profile })
    } catch {
      set({ bgmProfile: null })
    }
  },

  loginBangumi: async () => {
    if (get().bgmLoggingIn) return false
    if (typeof window.api?.anime?.loginBgmWithWindow !== 'function') {
      get().pushToast('应用状态尚未就绪，请重启应用后重试', 'error')
      return false
    }
    set({ bgmLoggingIn: true })
    try {
      const result = await window.api.anime.loginBgmWithWindow()
      if (result.success && result.profile) {
        const [bundle, secrets] = await Promise.all([
          window.api.settings.getBundle(),
          window.api.secrets.getStatus()
        ])
        set({
          general: bundle.general,
          secrets,
          bgmProfile: result.profile
        })
        get().pushToast(`已登录 Bangumi：${result.profile.nickname}`, 'success')
        return true
      }
      if (!result.cancelled && result.message) {
        get().pushToast(formatUserError(result.message, 'Bangumi 登录失败，请重试'), 'error')
      }
      return false
    } catch (err) {
      get().pushToast(
        formatUserError(err, 'Bangumi 登录失败，请检查网络连接', 'Bangumi 登录失败'),
        'error'
      )
      return false
    } finally {
      set({ bgmLoggingIn: false })
    }
  },

  logoutBangumi: async () => {
    if (typeof window.api?.anime?.logoutBgm !== 'function') {
      get().pushToast('应用状态尚未就绪，请重启应用后重试', 'error')
      return
    }
    await window.api.anime.logoutBgm()
    const secrets = await window.api.secrets.getStatus()
    set({ secrets, bgmProfile: null })
    get().pushToast('已退出 Bangumi 登录', 'info')
  },

  pushToast: (message, tone = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    set((state) => ({ toasts: [...state.toasts.slice(-3), { id, message, tone }] }))
    setTimeout(() => {
      get().dismissToast(id)
    }, 3200)
  },

  dismissToast: (id) => {
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }))
  }
}))
