import { ipcMain } from 'electron'
import { getDashboardSummary } from '@main/services/dashboard/stats'
import { IPC_CHANNELS } from '@shared/ipc-channels'

export function registerDashboardIpc(): void {
  ipcMain.handle(IPC_CHANNELS.DASHBOARD_GET_SUMMARY, () => {
    return getDashboardSummary()
  })
}
