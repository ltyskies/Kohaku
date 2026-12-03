import { BrowserWindow, dialog, ipcMain } from 'electron'
import { importWallpaperFile } from '@main/services/assets'
import { IPC_CHANNELS } from '@shared/ipc-channels'
import type { WallpaperImportResult } from '@shared/types'

export function registerAssetsIpc(getMainWindow: () => BrowserWindow | null): void {
  ipcMain.handle(
    IPC_CHANNELS.ASSET_IMPORT_WALLPAPER,
    async (): Promise<WallpaperImportResult> => {
      const win = getMainWindow()
      const openOptions: Electron.OpenDialogOptions = {
        title: '选择自定义壁纸图片',
        filters: [
          {
            name: '图片文件',
            extensions: ['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif']
          }
        ],
        properties: ['openFile']
      }
      const result = win
        ? await dialog.showOpenDialog(win, openOptions)
        : await dialog.showOpenDialog(openOptions)

      if (result.canceled || !result.filePaths[0]) {
        return { canceled: true }
      }

      const imported = importWallpaperFile(result.filePaths[0])
      return {
        canceled: false,
        assetUrl: imported.assetUrl,
        fileName: imported.fileName
      }
    }
  )
}
