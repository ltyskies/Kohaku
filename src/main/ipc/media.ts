import { ipcMain } from 'electron'
import {
  addMediaSource,
  browseMediaSource,
  deleteMediaSource,
  listMediaSources
} from '@main/services/anime/media-sources'
import { IPC_CHANNELS } from '@shared/ipc-channels'
import type { AddMediaSourceInput } from '@shared/types'

export function registerMediaIpc(): void {
  ipcMain.handle(IPC_CHANNELS.MEDIA_LIST_SOURCES, () => {
    return listMediaSources()
  })

  ipcMain.handle(
    IPC_CHANNELS.MEDIA_ADD_SOURCE,
    (_event, input: AddMediaSourceInput) => {
      return addMediaSource(input)
    }
  )

  ipcMain.handle(IPC_CHANNELS.MEDIA_DELETE_SOURCE, (_event, sourceId: string) => {
    deleteMediaSource(sourceId)
  })

  ipcMain.handle(
    IPC_CHANNELS.MEDIA_BROWSE_SOURCE,
    async (_event, sourceId: string, pathOrId?: string) => {
      return browseMediaSource(sourceId, pathOrId)
    }
  )
}
