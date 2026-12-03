import { create } from 'zustand'
import type { PlayerMediaTarget } from '@shared/types'
import { useAppStore } from './useAppStore'

export interface DanmakuSettings {
  enabled: boolean
  opacity: number // 0.2 ~ 1
  fontSize: number // 16 ~ 36
  speed: number // 0.6 ~ 2.0
  areaRatio: number // 0.25 ~ 1.0
  blockRulesText: string // 每行一个关键词或 /regex/
}

interface PlayerStoreState {
  mediaTarget: PlayerMediaTarget | null
  playKey: number
  danmakuSettings: DanmakuSettings
  openInPlayer: (target: PlayerMediaTarget) => void
  clearMediaTarget: () => void
  updateDanmakuSettings: (patch: Partial<DanmakuSettings>) => void
}

const DEFAULT_DANMAKU_SETTINGS: DanmakuSettings = {
  enabled: true,
  opacity: 0.88,
  fontSize: 22,
  speed: 1.0,
  areaRatio: 0.75,
  blockRulesText: ''
}

export const usePlayerStore = create<PlayerStoreState>((set) => ({
  mediaTarget: null,
  playKey: 0,
  danmakuSettings: DEFAULT_DANMAKU_SETTINGS,

  openInPlayer: (target) => {
    set((state) => ({ mediaTarget: target, playKey: state.playKey + 1 }))
    useAppStore.getState().setActivePage('player')
  },

  clearMediaTarget: () => set({ mediaTarget: null }),

  updateDanmakuSettings: (patch) =>
    set((state) => ({
      danmakuSettings: { ...state.danmakuSettings, ...patch }
    }))
}))
