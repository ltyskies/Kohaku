import { create } from 'zustand'
import type { PlayerMediaTarget } from '@shared/types'

export interface DanmakuSettings {
  enabled: boolean
  opacity: number // 0.2 ~ 1
  fontSize: number // 16 ~ 36
  speed: number // 0.6 ~ 2.0
  areaRatio: number // 0.25 ~ 1.0
  timeOffsetSec: number // -30 ~ +30（仅作用于当前剧集）
  showScroll: boolean
  showTop: boolean
  showBottom: boolean
  blockRulesText: string // 每行一个屏蔽词
}

interface PlayerStoreState {
  mediaTarget: PlayerMediaTarget | null
  playKey: number
  isOpen: boolean
  isMinimized: boolean
  danmakuTimeOffsetSec: number
  openInPlayer: (target: PlayerMediaTarget) => void
  updateMediaTarget: (patch: Partial<PlayerMediaTarget>) => void
  minimizePlayer: () => void
  restorePlayer: () => void
  closePlayer: () => void
  clearMediaTarget: () => void
  setDanmakuTimeOffsetSec: (offsetSec: number) => void
}

export const usePlayerStore = create<PlayerStoreState>((set) => ({
  mediaTarget: null,
  playKey: 0,
  isOpen: false,
  isMinimized: false,
  danmakuTimeOffsetSec: 0,

  openInPlayer: (target) => {
    set((state) => ({
      mediaTarget: target,
      playKey: state.playKey + 1,
      isOpen: true,
      isMinimized: false,
      danmakuTimeOffsetSec: 0
    }))
  },

  updateMediaTarget: (patch) => {
    set((state) => ({
      mediaTarget: state.mediaTarget ? { ...state.mediaTarget, ...patch } : null
    }))
  },

  minimizePlayer: () => {
    set((state) =>
      state.mediaTarget
        ? { isOpen: false, isMinimized: true }
        : { isOpen: false, isMinimized: false }
    )
  },

  restorePlayer: () => {
    set((state) =>
      state.mediaTarget
        ? { isOpen: true, isMinimized: false }
        : { isOpen: false, isMinimized: false }
    )
  },

  closePlayer: () =>
    set((state) => ({
      playKey: state.playKey + 1,
      mediaTarget: null,
      isOpen: false,
      isMinimized: false,
      danmakuTimeOffsetSec: 0
    })),

  clearMediaTarget: () =>
    set((state) => ({
      playKey: state.playKey + 1,
      mediaTarget: null,
      isOpen: false,
      isMinimized: false,
      danmakuTimeOffsetSec: 0
    })),

  setDanmakuTimeOffsetSec: (offsetSec) =>
    set({
      danmakuTimeOffsetSec: Math.max(-30, Math.min(30, offsetSec))
    })
}))
