import { app, BrowserWindow, nativeImage, protocol, shell } from 'electron'
import { is } from '@electron-toolkit/utils'
import { join } from 'path'
import appIconPath from '../../build/icon.ico?asset'
import { closeDatabase, initDatabase } from '@main/db/client'
import { registerAllIpc } from '@main/ipc'
import { LOCAL_ASSET_SCHEME, registerLocalAssetProtocol } from '@main/services/assets'
import {
  LOCAL_MEDIA_SCHEME,
  registerLocalMediaProtocol
} from '@main/services/anime/media-sources'
import { initStreamHeaderProxy } from '@main/services/anime/header-proxy'
import { shutdownBtDownloader } from '@main/services/anime/bt-downloader'
import { pruneBtCache, shutdownBtStreamer } from '@main/services/anime/bt-streamer'
import { cancelActiveSniff } from '@main/services/anime/sniffer'
import { closeBangumiAuthWindow } from '@main/services/api/bangumi-auth'
import { stopAllTrackers } from '@main/services/galgame/process-tracker'
import { stopMpv } from '@main/services/player/mpv-bridge'
import { IPC_CHANNELS } from '@shared/ipc-channels'

// 必须在 app ready 前注册自定义特权协议
protocol.registerSchemesAsPrivileged([
  {
    scheme: LOCAL_ASSET_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true
    }
  },
  {
    scheme: LOCAL_MEDIA_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      corsEnabled: true,
      supportFetchAPI: true,
      stream: true
    }
  }
])

let mainWindow: BrowserWindow | null = null

function createMainWindow(): BrowserWindow {
  const appIcon = nativeImage.createFromPath(appIconPath)

  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    frame: false,
    icon: appIcon.isEmpty() ? appIconPath : appIcon,
    backgroundColor: '#0c0d12',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  })

  win.on('ready-to-show', () => {
    win.show()
  })

  win.on('maximize', () => {
    win.webContents.send(IPC_CHANNELS.WINDOW_MAXIMIZED_CHANGED, true)
  })

  win.on('unmaximize', () => {
    win.webContents.send(IPC_CHANNELS.WINDOW_MAXIMIZED_CHANGED, false)
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null
    }
  })

  return win
}

const gotSingleInstanceLock = app.requestSingleInstanceLock()

if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(() => {
    app.setAppUserModelId('com.kohaku.desktop')

    initDatabase()
    pruneBtCache()
    registerLocalAssetProtocol()
    registerLocalMediaProtocol()
    initStreamHeaderProxy()
    registerAllIpc(() => mainWindow)

    mainWindow = createMainWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createMainWindow()
      }
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })

  app.on('before-quit', () => {
    closeBangumiAuthWindow()
    cancelActiveSniff()
    shutdownBtStreamer()
    shutdownBtDownloader()
    stopMpv()
    stopAllTrackers()
    closeDatabase()
  })
}
