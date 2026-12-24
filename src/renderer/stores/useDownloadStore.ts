import { create } from 'zustand'
import type { BtDownloadTask } from '@shared/types'

interface DownloadStoreState {
  tasks: BtDownloadTask[]
  managerOpen: boolean
  initialized: boolean
  init: () => () => void
  setTasks: (tasks: BtDownloadTask[]) => void
  openManager: () => void
  closeManager: () => void
  toggleManager: () => void
}

export const useDownloadStore = create<DownloadStoreState>((set, get) => ({
  tasks: [],
  managerOpen: false,
  initialized: false,

  init: () => {
    if (typeof window.api?.anime?.listBtDownloads !== 'function') {
      return () => {}
    }
    if (!get().initialized) {
      set({ initialized: true })
    }
    void window.api.anime
      .listBtDownloads()
      .then((list) => set({ tasks: list }))
      .catch(() => {})

    const unsubscribe = window.api.anime.onBtDownloadsChanged((list) => {
      set({ tasks: list })
    })
    return unsubscribe
  },

  setTasks: (tasks) => set({ tasks }),
  openManager: () => set({ managerOpen: true }),
  closeManager: () => set({ managerOpen: false }),
  toggleManager: () => set((s) => ({ managerOpen: !s.managerOpen }))
}))
