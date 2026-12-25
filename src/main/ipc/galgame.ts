import { dialog, ipcMain, type BrowserWindow } from 'electron'
import { scrapeMetadataMultiSource } from '@main/services/api/scraper'
import { launchGame } from '@main/services/galgame/launcher'
import {
  applyGameMetadata,
  createGame,
  createGroup,
  deleteGame,
  deleteGroup,
  inspectImportPath,
  listGames,
  listGroups,
  setGameGroups,
  setGameLocalImage,
  updateGame
} from '@main/services/galgame/library'
import {
  getRunningGames,
  listGameSessions,
  onGameSessionRecorded,
  onRunningGamesChanged
} from '@main/services/galgame/process-tracker'
import {
  createGameBackup,
  deleteGameBackup,
  listGameBackups,
  previewGameRestore,
  resolveSaveDir,
  restoreGameBackup
} from '@main/services/galgame/save-backup'
import { IPC_CHANNELS } from '@shared/ipc-channels'
import type {
  ApplyMetadataInput,
  GameCreateInput,
  GameUpdateInput,
  MetadataSource,
  RestoreBackupPlan
} from '@shared/types'

export function registerGalgameIpc(getMainWindow: () => BrowserWindow | null): void {
  // 推送运行中游戏状态与游玩结算事件
  onRunningGamesChanged((running) => {
    const win = getMainWindow()
    if (win && !win.isDestroyed()) {
      win.webContents.send(IPC_CHANNELS.GAL_RUNNING_CHANGED, running)
    }
  })

  onGameSessionRecorded((session) => {
    const win = getMainWindow()
    if (win && !win.isDestroyed()) {
      win.webContents.send(IPC_CHANNELS.GAL_SESSION_RECORDED, session)
    }
  })

  // Galgame 库 CRUD
  ipcMain.handle(IPC_CHANNELS.GAL_LIST_GAMES, () => listGames())

  ipcMain.handle(IPC_CHANNELS.GAL_INSPECT_IMPORT, (_event, targetPath: string) => {
    if (typeof targetPath !== 'string' || !targetPath.trim()) {
      throw new Error('无效的导入路径')
    }
    return inspectImportPath(targetPath)
  })

  ipcMain.handle(IPC_CHANNELS.GAL_CREATE_GAME, (_event, input: GameCreateInput) => {
    return createGame(input)
  })

  ipcMain.handle(
    IPC_CHANNELS.GAL_UPDATE_GAME,
    (_event, gameId: string, patch: GameUpdateInput) => {
      return updateGame(gameId, patch)
    }
  )

  ipcMain.handle(IPC_CHANNELS.GAL_DELETE_GAME, (_event, gameId: string) => {
    deleteGame(gameId)
  })

  ipcMain.handle(
    IPC_CHANNELS.GAL_PICK_IMAGE,
    async (_event, gameId: string, kind: 'cover' | 'bg') => {
      const win = getMainWindow()
      const dialogOpts: Electron.OpenDialogOptions = {
        title: kind === 'cover' ? '选择游戏封面图' : '选择游戏背景图',
        properties: ['openFile'],
        filters: [
          { name: '图片文件', extensions: ['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif'] }
        ]
      }
      const res = win
        ? await dialog.showOpenDialog(win, dialogOpts)
        : await dialog.showOpenDialog(dialogOpts)

      if (res.canceled || res.filePaths.length === 0) {
        return null
      }
      return setGameLocalImage(gameId, res.filePaths[0], kind)
    }
  )

  // 分组管理
  ipcMain.handle(IPC_CHANNELS.GAL_LIST_GROUPS, () => listGroups())

  ipcMain.handle(IPC_CHANNELS.GAL_CREATE_GROUP, (_event, name: string) => {
    return createGroup(name)
  })

  ipcMain.handle(IPC_CHANNELS.GAL_DELETE_GROUP, (_event, groupId: string) => {
    deleteGroup(groupId)
  })

  ipcMain.handle(
    IPC_CHANNELS.GAL_SET_GAME_GROUPS,
    (_event, gameId: string, groupIds: string[]) => {
      return setGameGroups(gameId, groupIds)
    }
  )

  // 多源元数据搜索
  ipcMain.handle(
    IPC_CHANNELS.GAL_SCRAPE_SEARCH,
    (_event, keyword: string, sources?: MetadataSource[]) => {
      return scrapeMetadataMultiSource(keyword, sources)
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.GAL_APPLY_METADATA,
    (_event, input: ApplyMetadataInput) => {
      return applyGameMetadata(input)
    }
  )

  // 启动与时长监控
  ipcMain.handle(IPC_CHANNELS.GAL_LAUNCH_GAME, ({ sender }, gameId: string) => {
    return launchGame(gameId, (title) => {
      if (!sender.isDestroyed()) sender.send(IPC_CHANNELS.GAL_EARLY_EXIT, title)
    })
  })

  ipcMain.handle(IPC_CHANNELS.GAL_GET_RUNNING, () => getRunningGames())

  ipcMain.handle(IPC_CHANNELS.GAL_LIST_SESSIONS, (_event, gameId: string) => {
    return listGameSessions(gameId)
  })

  // 存档快照备份与恢复
  ipcMain.handle(IPC_CHANNELS.GAL_RESOLVE_SAVE_DIR, (_event, rawPath: string) => {
    return resolveSaveDir(rawPath)
  })

  ipcMain.handle(IPC_CHANNELS.GAL_LIST_BACKUPS, (_event, gameId: string) => {
    return listGameBackups(gameId)
  })

  ipcMain.handle(
    IPC_CHANNELS.GAL_CREATE_BACKUP,
    (_event, gameId: string, note?: string) => {
      return createGameBackup(gameId, { note, isAuto: false })
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.GAL_PREVIEW_RESTORE,
    (_event, gameId: string, backupId: string) => {
      return previewGameRestore(gameId, backupId)
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.GAL_RESTORE_BACKUP,
    (_event, gameId: string, plan: RestoreBackupPlan) => {
      return restoreGameBackup(gameId, plan)
    }
  )

  ipcMain.handle(IPC_CHANNELS.GAL_DELETE_BACKUP, (_event, backupId: string) => {
    deleteGameBackup(backupId)
  })
}
