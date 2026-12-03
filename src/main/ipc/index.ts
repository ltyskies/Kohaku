import type { BrowserWindow } from 'electron'
import { registerAnimeIpc } from './anime'
import { registerAppIpc } from './app'
import { registerAssetsIpc } from './assets'
import { registerDashboardIpc } from './dashboard'
import { registerGalgameIpc } from './galgame'
import { registerMediaIpc } from './media'
import { registerMigrationIpc } from './migration'
import { registerSettingsIpc } from './settings'

export function registerAllIpc(getMainWindow: () => BrowserWindow | null): void {
  registerAppIpc(getMainWindow)
  registerSettingsIpc(getMainWindow)
  registerAssetsIpc(getMainWindow)
  registerGalgameIpc(getMainWindow)
  registerAnimeIpc(getMainWindow)
  registerDashboardIpc()
  registerMediaIpc()
  registerMigrationIpc(getMainWindow)
}
