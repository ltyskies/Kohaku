import { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } from 'electron'
import { statSync } from 'fs'
import { join } from 'path'
import { backupDatabase, getDbPath, restoreDatabase } from '@main/db/client'
import { resolveInstallSubdir } from '@main/services/paths'
import { getSettingsBundle } from '@main/services/settings'
import { IPC_CHANNELS } from '@shared/ipc-channels'
import type {
  AppInfo,
  BackupResult,
  DbRestoreResult,
  PickDirectoryOptions,
  PickFileOptions
} from '@shared/types'

export function registerAppIpc(getMainWindow: () => BrowserWindow | null): void {
  ipcMain.handle(IPC_CHANNELS.APP_GET_INFO, (): AppInfo => {
    return {
      name: app.getName(),
      version: app.getVersion(),
      electronVersion: process.versions.electron,
      chromeVersion: process.versions.chrome,
      nodeVersion: process.versions.node,
      platform: process.platform,
      userDataPath: app.getPath('userData'),
      dbPath: getDbPath(),
      safeStorageAvailable: safeStorage.isEncryptionAvailable()
    }
  })

  ipcMain.handle(IPC_CHANNELS.WINDOW_MINIMIZE, () => {
    getMainWindow()?.minimize()
  })

  ipcMain.handle(IPC_CHANNELS.WINDOW_MAXIMIZE_TOGGLE, (): boolean => {
    const win = getMainWindow()
    if (!win) return false
    if (win.isMaximized()) {
      win.unmaximize()
      return false
    }
    win.maximize()
    return true
  })

  ipcMain.handle(IPC_CHANNELS.WINDOW_CLOSE, () => {
    getMainWindow()?.close()
  })

  ipcMain.handle(IPC_CHANNELS.WINDOW_IS_MAXIMIZED, (): boolean => {
    return getMainWindow()?.isMaximized() ?? false
  })

  ipcMain.handle(
    IPC_CHANNELS.DIALOG_PICK_FILE,
    async (_event, options?: PickFileOptions): Promise<string | null> => {
      const win = getMainWindow()
      const dialogOptions: Electron.OpenDialogOptions = {
        title: options?.title ?? '选择文件',
        defaultPath: options?.defaultPath,
        filters: options?.filters,
        properties: ['openFile']
      }
      const result = win
        ? await dialog.showOpenDialog(win, dialogOptions)
        : await dialog.showOpenDialog(dialogOptions)
      return result.canceled ? null : (result.filePaths[0] ?? null)
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.DIALOG_PICK_DIRECTORY,
    async (_event, options?: PickDirectoryOptions): Promise<string | null> => {
      const win = getMainWindow()
      const dialogOptions: Electron.OpenDialogOptions = {
        title: options?.title ?? '选择文件夹',
        defaultPath: options?.defaultPath,
        properties: ['openDirectory', 'createDirectory']
      }
      const result = win
        ? await dialog.showOpenDialog(win, dialogOptions)
        : await dialog.showOpenDialog(dialogOptions)
      return result.canceled ? null : (result.filePaths[0] ?? null)
    }
  )

  ipcMain.handle(IPC_CHANNELS.SHELL_OPEN_EXTERNAL, async (_event, url: string) => {
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) {
      throw new Error('仅允许打开 http/https 外部链接')
    }
    await shell.openExternal(url)
  })

  ipcMain.handle(IPC_CHANNELS.SHELL_OPEN_PATH, async (_event, targetPath: string) => {
    if (typeof targetPath !== 'string' || !targetPath.trim()) {
      return '无效路径'
    }
    return shell.openPath(targetPath)
  })

  ipcMain.handle(IPC_CHANNELS.DB_BACKUP, async (): Promise<BackupResult> => {
    const win = getMainWindow()
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
    const baseDir =
      getSettingsBundle().tools.downloadDir.trim() || resolveInstallSubdir('downloads')
    const saveOptions: Electron.SaveDialogOptions = {
      title: '备份 Kohaku 数据库',
      defaultPath: join(baseDir, `kohaku-backup-${stamp}.db`),
      filters: [{ name: 'SQLite Database', extensions: ['db'] }]
    }
    const result = win
      ? await dialog.showSaveDialog(win, saveOptions)
      : await dialog.showSaveDialog(saveOptions)

    if (result.canceled || !result.filePath) {
      return { canceled: true }
    }

    await backupDatabase(result.filePath)
    const stat = statSync(result.filePath)
    return {
      canceled: false,
      filePath: result.filePath,
      sizeBytes: stat.size
    }
  })

  ipcMain.handle(IPC_CHANNELS.DB_RESTORE, async (): Promise<DbRestoreResult> => {
    const win = getMainWindow()
    const openOptions: Electron.OpenDialogOptions = {
      title: '选择要恢复的 Kohaku 数据库备份 (.db)',
      filters: [{ name: 'SQLite Database', extensions: ['db', 'sqlite', 'sqlite3'] }],
      properties: ['openFile']
    }
    const result = win
      ? await dialog.showOpenDialog(win, openOptions)
      : await dialog.showOpenDialog(openOptions)

    if (result.canceled || !result.filePaths[0]) {
      return { canceled: true }
    }

    const sourcePath = result.filePaths[0]
    const { autoBackupPath } = await restoreDatabase(sourcePath)
    return {
      canceled: false,
      restoredFrom: sourcePath,
      autoBackupPath
    }
  })
}
