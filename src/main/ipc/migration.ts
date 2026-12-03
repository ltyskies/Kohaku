import { BrowserWindow, dialog, ipcMain } from 'electron'
import {
  commitMigrationImport,
  previewMigrationFile
} from '@main/services/migration/importer'
import { IPC_CHANNELS } from '@shared/ipc-channels'
import type {
  MigrationFormat,
  MigrationImportInput,
  MigrationImportResult,
  MigrationPreviewResult
} from '@shared/types'

export function registerMigrationIpc(getMainWindow: () => BrowserWindow | null): void {
  ipcMain.handle(
    IPC_CHANNELS.MIGRATION_PICK_AND_PREVIEW,
    async (
      _event,
      format: MigrationFormat = 'auto'
    ): Promise<MigrationPreviewResult> => {
      const win = getMainWindow()
      const options: Electron.OpenDialogOptions = {
        title: '选择 WhiteCloud / Playnite / 通用 JSON 导出文件',
        filters: [{ name: 'JSON 文件', extensions: ['json'] }],
        properties: ['openFile']
      }
      const res = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options)

      if (res.canceled || !res.filePaths[0]) {
        return {
          canceled: true,
          totalCount: 0,
          newCount: 0,
          duplicateCount: 0,
          candidates: [],
          warnings: []
        }
      }

      return previewMigrationFile(res.filePaths[0], format)
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.MIGRATION_COMMIT_IMPORT,
    (_event, input: MigrationImportInput): MigrationImportResult => {
      return commitMigrationImport(input)
    }
  )
}
