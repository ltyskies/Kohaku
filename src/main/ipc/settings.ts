import { BrowserWindow, dialog, ipcMain } from 'electron'
import { randomUUID } from 'crypto'
import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { resolveInstallSubdir } from '@main/services/paths'
import {
  deleteSecret,
  getSecretStatus,
  getSettingsBundle,
  setSecret,
  updateSettingsSection
} from '@main/services/settings'
import { IPC_CHANNELS } from '@shared/ipc-channels'
import {
  DEFAULT_THEME_CONFIG,
  type AppSettingsBundle,
  type SecretKey,
  type SettingsSectionKey,
  type ThemeExportResult,
  type ThemeImportResult,
  type ThemePreset
} from '@shared/types'

const VALID_SECTIONS = new Set<SettingsSectionKey>([
  'theme',
  'themePresets',
  'tools',
  'proxy',
  'general'
])

const VALID_SECRETS = new Set<SecretKey>([
  'bangumi_token',
  'dandanplay_secret',
  'ymgal_secret'
])

export function registerSettingsIpc(getMainWindow: () => BrowserWindow | null): void {
  ipcMain.handle(IPC_CHANNELS.SETTINGS_GET_BUNDLE, () => {
    return getSettingsBundle()
  })

  ipcMain.handle(
    IPC_CHANNELS.SETTINGS_UPDATE_SECTION,
    <K extends SettingsSectionKey>(
      _event: Electron.IpcMainInvokeEvent,
      section: K,
      value: AppSettingsBundle[K]
    ) => {
      if (!VALID_SECTIONS.has(section)) {
        throw new Error(`未知的配置分区: ${String(section)}`)
      }
      return updateSettingsSection(section, value)
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.SETTINGS_EXPORT_THEME,
    async (_event, preset: ThemePreset): Promise<ThemeExportResult> => {
      const win = getMainWindow()
      const safeName = (preset.name || 'kohaku-theme').replace(/[\\/:*?"<>|]/g, '_')
      const baseDir =
        getSettingsBundle().tools.downloadDir.trim() || resolveInstallSubdir('downloads')
      const saveOptions: Electron.SaveDialogOptions = {
        title: '导出主题预设',
        defaultPath: join(baseDir, `${safeName}.kohaku-theme.json`),
        filters: [{ name: 'Kohaku Theme JSON', extensions: ['json'] }]
      }
      const result = win
        ? await dialog.showSaveDialog(win, saveOptions)
        : await dialog.showSaveDialog(saveOptions)

      if (result.canceled || !result.filePath) {
        return { canceled: true }
      }

      const payload = {
        format: 'kohaku-theme-v1',
        exportedAt: new Date().toISOString(),
        preset: {
          name: preset.name,
          description: preset.description ?? '',
          config: preset.config
        }
      }
      writeFileSync(result.filePath, JSON.stringify(payload, null, 2), 'utf-8')
      return { canceled: false, filePath: result.filePath }
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.SETTINGS_IMPORT_THEME,
    async (): Promise<ThemeImportResult> => {
      const win = getMainWindow()
      const openOptions: Electron.OpenDialogOptions = {
        title: '导入主题预设',
        filters: [{ name: 'Kohaku Theme JSON', extensions: ['json'] }],
        properties: ['openFile']
      }
      const result = win
        ? await dialog.showOpenDialog(win, openOptions)
        : await dialog.showOpenDialog(openOptions)

      if (result.canceled || !result.filePaths[0]) {
        return { canceled: true }
      }

      try {
        const raw = readFileSync(result.filePaths[0], 'utf-8')
        const parsed = JSON.parse(raw) as {
          preset?: Partial<ThemePreset>
          name?: string
          description?: string
          config?: Partial<ThemePreset['config']>
        }
        const source = parsed.preset ?? parsed
        if (!source.config || typeof source.config !== 'object') {
          return { canceled: false, error: '无效的主题 JSON：缺少 config 字段' }
        }

        const preset: ThemePreset = {
          id: `custom-${randomUUID().slice(0, 8)}`,
          name: typeof source.name === 'string' && source.name.trim()
            ? source.name.trim()
            : '导入的主题预设',
          description: typeof source.description === 'string' ? source.description : '',
          builtIn: false,
          config: {
            ...DEFAULT_THEME_CONFIG,
            ...source.config
          }
        }
        return { canceled: false, preset }
      } catch (err) {
        return {
          canceled: false,
          error: err instanceof Error ? err.message : '主题文件解析失败'
        }
      }
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.SECRET_SET,
    (_event, key: SecretKey, plainValue: string) => {
      if (!VALID_SECRETS.has(key)) {
        throw new Error(`未知的凭证键: ${String(key)}`)
      }
      return setSecret(key, plainValue)
    }
  )

  ipcMain.handle(IPC_CHANNELS.SECRET_DELETE, (_event, key: SecretKey) => {
    if (!VALID_SECRETS.has(key)) {
      throw new Error(`未知的凭证键: ${String(key)}`)
    }
    return deleteSecret(key)
  })

  ipcMain.handle(IPC_CHANNELS.SECRET_GET_STATUS, () => {
    return getSecretStatus()
  })
}
