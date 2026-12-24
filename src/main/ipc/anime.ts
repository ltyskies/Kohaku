import { dialog, ipcMain, type BrowserWindow } from 'electron'
import { basename } from 'path'
import {
  cancelBtDownload,
  clearFinishedBtDownloads,
  enqueueBtDownloads,
  getDefaultDownloadDir,
  listBtDownloads,
  removeBtDownload,
  retryBtDownload,
  setBtDownloadWindowGetter
} from '@main/services/anime/bt-downloader'
import { searchBtResources } from '@main/services/anime/bt-sources'
import {
  clearBtCache,
  getBtCacheStats,
  getBtStreamStatus,
  selectBtStreamFile,
  setBtStatusWindowGetter,
  startBtStream,
  stopBtStream
} from '@main/services/anime/bt-streamer'
import {
  clearActiveStreamHeaders,
  setActiveStreamHeaders
} from '@main/services/anime/header-proxy'
import {
  listWatchHistory,
  listWatchSummaries,
  saveWatchProgress
} from '@main/services/anime/history'
import { authorizePickedLocalMedia } from '@main/services/anime/media-sources'
import {
  fetchSourceDetail,
  searchAnimeAcrossSources,
  tryExtractStaticStream
} from '@main/services/anime/selector-engine'
import { cancelActiveSniff, sniffVideoStream } from '@main/services/anime/sniffer'
import {
  addSubscription,
  deleteSubscription,
  findSourceById,
  listSubscriptions,
  refreshSubscription,
  toggleSubscription,
  updateSourcePref
} from '@main/services/anime/subscription'
import {
  fetchBangumiMe,
  getBangumiAnimeCollections,
  getBangumiSubjectDetail,
  logoutBangumi,
  searchBangumiAnime,
  updateBangumiCollectionType,
  updateBangumiEpisodeStatus
} from '@main/services/api/bangumi'
import { loginBangumiWithWindow } from '@main/services/api/bangumi-auth'
import {
  clearDanmakuCache,
  getDanmakuCacheStats,
  getDandanplayComments,
  searchDandanplayEpisodes
} from '@main/services/api/dandanplay'
import {
  bindMpvWindowGetter,
  getMpvStatus,
  launchMpv,
  stopMpv
} from '@main/services/player/mpv-bridge'
import { IPC_CHANNELS } from '@shared/ipc-channels'
import type {
  AddSubscriptionInput,
  AnimeSourcePref,
  BgmCollectionType,
  BgmEpisodeStatus,
  BtDownloadEnqueueItem,
  BtSearchInput,
  BtStreamStartInput,
  MpvLaunchInput,
  SaveWatchProgressInput,
  StreamHeaders
} from '@shared/types'

export function registerAnimeIpc(getMainWindow: () => BrowserWindow | null): void {
  bindMpvWindowGetter(getMainWindow)
  setBtStatusWindowGetter(getMainWindow)
  setBtDownloadWindowGetter(getMainWindow)

  // Bangumi 账号登录与追番
  ipcMain.handle(IPC_CHANNELS.ANIME_BGM_LOGIN_WINDOW, () =>
    loginBangumiWithWindow(getMainWindow)
  )

  ipcMain.handle(IPC_CHANNELS.ANIME_BGM_GET_ME, async () => {
    try {
      return await fetchBangumiMe()
    } catch {
      return null
    }
  })

  ipcMain.handle(IPC_CHANNELS.ANIME_BGM_LOGOUT, () => {
    logoutBangumi()
  })

  ipcMain.handle(
    IPC_CHANNELS.ANIME_BGM_COLLECTIONS,
    (_event, type?: BgmCollectionType) => getBangumiAnimeCollections(type)
  )

  ipcMain.handle(
    IPC_CHANNELS.ANIME_BGM_SEARCH,
    (_event, keyword: string, limit?: number) => searchBangumiAnime(keyword, limit)
  )

  ipcMain.handle(
    IPC_CHANNELS.ANIME_BGM_SUBJECT_DETAIL,
    (_event, subjectId: number) => getBangumiSubjectDetail(subjectId)
  )

  ipcMain.handle(
    IPC_CHANNELS.ANIME_BGM_UPDATE_EPISODE,
    (_event, episodeId: number, status: BgmEpisodeStatus) =>
      updateBangumiEpisodeStatus(episodeId, status)
  )

  ipcMain.handle(
    IPC_CHANNELS.ANIME_BGM_UPDATE_COLLECTION,
    (_event, subjectId: number, type: BgmCollectionType) =>
      updateBangumiCollectionType(subjectId, type)
  )

  // 规则订阅与本地偏好
  ipcMain.handle(IPC_CHANNELS.ANIME_SUB_LIST, () => listSubscriptions())

  ipcMain.handle(
    IPC_CHANNELS.ANIME_SUB_ADD,
    (_event, input: AddSubscriptionInput) => addSubscription(input)
  )

  ipcMain.handle(IPC_CHANNELS.ANIME_SUB_REFRESH, (_event, subId: string) =>
    refreshSubscription(subId)
  )

  ipcMain.handle(
    IPC_CHANNELS.ANIME_SUB_TOGGLE,
    (_event, subId: string, enabled: boolean) => toggleSubscription(subId, enabled)
  )

  ipcMain.handle(IPC_CHANNELS.ANIME_SUB_DELETE, (_event, subId: string) =>
    deleteSubscription(subId)
  )

  ipcMain.handle(
    IPC_CHANNELS.ANIME_SOURCE_UPDATE_PREF,
    (_event, pref: AnimeSourcePref) => updateSourcePref(pref)
  )

  // 多源检索、详情解析与视频流嗅探
  ipcMain.handle(IPC_CHANNELS.ANIME_SEARCH_SOURCES, (_event, keyword: string) =>
    searchAnimeAcrossSources(keyword)
  )

  // 内置公开字幕组 BT/RSS 源与内置 BT 边下边播
  ipcMain.handle(IPC_CHANNELS.ANIME_BT_SEARCH, (_event, input: BtSearchInput) =>
    searchBtResources(input)
  )

  ipcMain.handle(
    IPC_CHANNELS.ANIME_BT_START_STREAM,
    (_event, input: BtStreamStartInput) => startBtStream(input)
  )

  ipcMain.handle(IPC_CHANNELS.ANIME_BT_SELECT_FILE, (_event, fileIndex: number) =>
    selectBtStreamFile(fileIndex)
  )

  ipcMain.handle(IPC_CHANNELS.ANIME_BT_STOP_STREAM, (_event, removeCache?: boolean) =>
    stopBtStream(Boolean(removeCache))
  )

  ipcMain.handle(IPC_CHANNELS.ANIME_BT_GET_STATUS, () => getBtStreamStatus())

  ipcMain.handle(IPC_CHANNELS.ANIME_BT_CACHE_STATS, () => getBtCacheStats())

  ipcMain.handle(IPC_CHANNELS.ANIME_BT_CLEAR_CACHE, () => clearBtCache())

  // 内置 BT 批量下载任务管理
  ipcMain.handle(
    IPC_CHANNELS.ANIME_BT_DOWNLOAD_ENQUEUE,
    (_event, items: BtDownloadEnqueueItem[]) => enqueueBtDownloads(items)
  )

  ipcMain.handle(IPC_CHANNELS.ANIME_BT_DOWNLOAD_LIST, () => listBtDownloads())

  ipcMain.handle(
    IPC_CHANNELS.ANIME_BT_DOWNLOAD_CANCEL,
    (_event, taskId: string) => cancelBtDownload(taskId)
  )

  ipcMain.handle(
    IPC_CHANNELS.ANIME_BT_DOWNLOAD_RETRY,
    (_event, taskId: string) => {
      retryBtDownload(taskId)
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.ANIME_BT_DOWNLOAD_REMOVE,
    (_event, taskId: string) => removeBtDownload(taskId)
  )

  ipcMain.handle(IPC_CHANNELS.ANIME_BT_DOWNLOAD_CLEAR_FINISHED, () => {
    clearFinishedBtDownloads()
  })

  ipcMain.handle(
    IPC_CHANNELS.ANIME_BT_DOWNLOAD_DEFAULT_DIR,
    (_event, subjectTitle?: string) => getDefaultDownloadDir(subjectTitle)
  )

  ipcMain.handle(
    IPC_CHANNELS.ANIME_FETCH_SOURCE_DETAIL,
    (_event, sourceId: string, pageUrl: string) =>
      fetchSourceDetail(sourceId, pageUrl)
  )

  ipcMain.handle(
    IPC_CHANNELS.ANIME_RESOLVE_STREAM,
    async (_event, sourceId: string, episodeUrl: string) => {
      const source = findSourceById(sourceId)
      if (source) {
        const staticStream = await tryExtractStaticStream(source.rule, episodeUrl)
        if (staticStream) {
          return staticStream
        }
        return sniffVideoStream(episodeUrl, {
          referer: source.rule.play?.referer || source.rule.baseUrl,
          userAgent: source.rule.play?.userAgent
        })
      }
      return sniffVideoStream(episodeUrl)
    }
  )

  ipcMain.handle(IPC_CHANNELS.ANIME_CANCEL_SNIFF, () => {
    cancelActiveSniff()
  })

  // 播放器 Header 代理、弹幕、进度与 MPV
  ipcMain.handle(
    IPC_CHANNELS.PLAYER_SET_STREAM_HEADERS,
    (_event, streamUrl: string, headers: StreamHeaders) => {
      setActiveStreamHeaders(streamUrl, headers)
    }
  )

  ipcMain.handle(IPC_CHANNELS.PLAYER_CLEAR_STREAM_HEADERS, () => {
    clearActiveStreamHeaders()
  })

  ipcMain.handle(
    IPC_CHANNELS.PLAYER_SEARCH_DANMAKU,
    (_event, animeName: string, episodeName?: string) =>
      searchDandanplayEpisodes(animeName, episodeName)
  )

  ipcMain.handle(
    IPC_CHANNELS.PLAYER_GET_DANMAKU,
    (_event, episodeId: number, forceRefresh?: boolean) =>
      getDandanplayComments(episodeId, forceRefresh)
  )

  ipcMain.handle(IPC_CHANNELS.PLAYER_DANMAKU_CACHE_STATS, () =>
    getDanmakuCacheStats()
  )

  ipcMain.handle(IPC_CHANNELS.PLAYER_DANMAKU_CLEAR_CACHE, () =>
    clearDanmakuCache()
  )

  ipcMain.handle(
    IPC_CHANNELS.PLAYER_LIST_HISTORY,
    (_event, bangumiSubjectId?: number) => listWatchHistory(bangumiSubjectId)
  )

  ipcMain.handle(IPC_CHANNELS.PLAYER_LIST_WATCH_SUMMARIES, () => listWatchSummaries())

  ipcMain.handle(
    IPC_CHANNELS.PLAYER_SAVE_PROGRESS,
    (_event, input: SaveWatchProgressInput) => saveWatchProgress(input)
  )

  ipcMain.handle(IPC_CHANNELS.PLAYER_LAUNCH_MPV, (_event, input: MpvLaunchInput) =>
    launchMpv(input)
  )

  ipcMain.handle(IPC_CHANNELS.PLAYER_STOP_MPV, () => {
    stopMpv()
  })

  ipcMain.handle(IPC_CHANNELS.PLAYER_GET_MPV_STATUS, () => getMpvStatus())

  ipcMain.handle(IPC_CHANNELS.PLAYER_PICK_LOCAL_VIDEO, async () => {
    const win = getMainWindow()
    const options: Electron.OpenDialogOptions = {
      title: '选择本地视频文件',
      properties: ['openFile'],
      filters: [
        {
          name: '视频文件',
          extensions: ['mp4', 'mkv', 'webm', 'mov', 'avi', 'flv', 'ts', 'm4v']
        }
      ]
    }
    const res = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options)
    if (res.canceled || res.filePaths.length === 0) return null
    const filePath = res.filePaths[0]
    const playUrl = authorizePickedLocalMedia(filePath)
    return {
      filePath,
      fileName: basename(filePath),
      playUrl
    }
  })
}
