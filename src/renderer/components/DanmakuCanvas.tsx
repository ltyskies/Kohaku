import { useEffect, useMemo, useRef } from 'react'
import type { DanmakuItem } from '@shared/types'
import type { DanmakuSettings } from '@renderer/stores/usePlayerStore'

export interface LiveDanmakuEvent {
  id: number
  item: DanmakuItem
}

interface DanmakuCanvasProps {
  videoRef: React.RefObject<HTMLVideoElement | null>
  items: DanmakuItem[]
  settings: DanmakuSettings
  liveDanmaku?: LiveDanmakuEvent | null
}

interface ActiveDanmaku {
  item: DanmakuItem
  lane: number
  x: number
  y: number
  width: number
  speedPxPerSec: number
  spawnVideoTime: number
  durationSec: number
  isSelf?: boolean
}

interface CompiledFilter {
  keywords: string[]
  regexes: RegExp[]
}

function compileBlockRules(raw: string): CompiledFilter {
  const keywords: string[] = []
  const regexes: RegExp[] = []
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  for (const line of lines) {
    if (line.length > 2 && line.startsWith('/') && line.endsWith('/')) {
      try {
        regexes.push(new RegExp(line.slice(1, -1), 'i'))
        continue
      } catch {
        // 无效正则降级为关键词
      }
    }
    keywords.push(line.toLowerCase())
  }

  return { keywords, regexes }
}

function isBlocked(text: string, filter: CompiledFilter): boolean {
  if (filter.keywords.length === 0 && filter.regexes.length === 0) return false
  const lower = text.toLowerCase()
  for (const kw of filter.keywords) {
    if (lower.includes(kw)) return true
  }
  for (const re of filter.regexes) {
    if (re.test(text)) return true
  }
  return false
}

export function DanmakuCanvas({
  videoRef,
  items,
  settings,
  liveDanmaku
}: DanmakuCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const settingsRef = useRef(settings)
  settingsRef.current = settings

  // 持有可即时触发的 spawn 函数，供用户发送本地弹幕时立即上屏
  const spawnLiveRef = useRef<((item: DanmakuItem) => void) | null>(null)

  const filter = useMemo(
    () => compileBlockRules(settings.blockRulesText),
    [settings.blockRulesText]
  )

  const filteredItems = useMemo(() => {
    if (items.length === 0) return []
    const allowed = items.filter((item) => {
      if (item.mode === 'scroll' && !settings.showScroll) return false
      if (item.mode === 'top' && !settings.showTop) return false
      if (item.mode === 'bottom' && !settings.showBottom) return false
      return !isBlocked(item.text, filter)
    })
    // 确保按时间升序排列，保证二分查找准确
    return allowed.sort((a, b) => a.time - b.time)
  }, [items, filter, settings.showScroll, settings.showTop, settings.showBottom])

  useEffect(() => {
    if (!liveDanmaku) return
    spawnLiveRef.current?.(liveDanmaku.item)
  }, [liveDanmaku])

  useEffect(() => {
    const canvas = canvasRef.current
    const video = videoRef.current
    if (!canvas || !video) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let width = 0
    let height = 0
    let rafId = 0
    let nextIndex = 0
    let lastVideoTime = video.currentTime || 0
    let lastOffsetSec = settingsRef.current.timeOffsetSec || 0
    const active: ActiveDanmaku[] = []

    const findStartIndex = (danmakuTime: number): number => {
      let lo = 0
      let hi = filteredItems.length
      while (lo < hi) {
        const mid = (lo + hi) >> 1
        if (filteredItems[mid].time < danmakuTime) {
          lo = mid + 1
        } else {
          hi = mid
        }
      }
      return lo
    }

    const resetAtCurrentTime = () => {
      active.length = 0
      lastVideoTime = video.currentTime || 0
      const offset = settingsRef.current.timeOffsetSec || 0
      lastOffsetSec = offset
      const effectiveDanmakuTime = lastVideoTime - offset
      nextIndex = findStartIndex(Math.max(0, effectiveDanmakuTime - 0.1))
    }

    const resize = () => {
      const prevWidth = width
      const rect = canvas.getBoundingClientRect()
      if (rect.width <= 1 || rect.height <= 1) {
        width = 0
        height = 0
        return
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = Math.max(1, Math.floor(rect.width))
      height = Math.max(1, Math.floor(rect.height))
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      if (prevWidth <= 1 && width > 1) {
        resetAtCurrentTime()
      }
    }

    resize()
    const resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(canvas)

    resetAtCurrentTime()

    const onSeeked = () => resetAtCurrentTime()
    video.addEventListener('seeked', onSeeked)

    const spawnDanmaku = (item: DanmakuItem, currentTime: number, isSelf = false) => {
      if (width <= 1 || height <= 1) return
      const cfg = settingsRef.current
      const lineHeight = Math.round(cfg.fontSize * 1.38)
      const usableHeight = Math.max(lineHeight, Math.floor(height * cfg.areaRatio))
      const maxLanes = Math.max(1, Math.floor(usableHeight / lineHeight))

      ctx.font = `600 ${cfg.fontSize}px "Segoe UI", "Microsoft YaHei", sans-serif`
      const textWidth = ctx.measureText(item.text).width

      if (item.mode === 'scroll') {
        const baseDuration = 7.5 / Math.max(0.5, cfg.speed)
        const speedPxPerSec = (width + textWidth) / baseDuration

        let chosenLane = -1
        for (let lane = 0; lane < maxLanes; lane++) {
          let laneClear = true
          for (const entry of active) {
            if (entry.item.mode !== 'scroll' || entry.lane !== lane) continue
            const entryRight = entry.x + entry.width
            if (entryRight > width - 28) {
              laneClear = false
              break
            }
            const remainingDist = entry.x + entry.width
            const entryTimeLeft = remainingDist / Math.max(1, entry.speedPxPerSec)
            const newReachLeftTime = width / Math.max(1, speedPxPerSec)
            if (newReachLeftTime < entryTimeLeft) {
              laneClear = false
              break
            }
          }
          if (laneClear) {
            chosenLane = lane
            break
          }
        }

        // 自己发送的弹幕即使轨道满也保证在第 0 轨道上屏
        if (chosenLane === -1) {
          if (isSelf) {
            chosenLane = 0
          } else {
            return
          }
        }

        active.push({
          item,
          lane: chosenLane,
          x: width,
          y: chosenLane * lineHeight + cfg.fontSize + 10,
          width: textWidth,
          speedPxPerSec,
          spawnVideoTime: currentTime,
          durationSec: baseDuration,
          isSelf
        })
      } else {
        const durationSec = 4.0
        let chosenLane = -1
        for (let lane = 0; lane < maxLanes; lane++) {
          const occupied = active.some(
            (entry) => entry.item.mode === item.mode && entry.lane === lane
          )
          if (!occupied) {
            chosenLane = lane
            break
          }
        }
        if (chosenLane === -1) {
          if (isSelf) {
            chosenLane = 0
          } else {
            return
          }
        }

        const y =
          item.mode === 'top'
            ? chosenLane * lineHeight + cfg.fontSize + 10
            : height - 20 - chosenLane * lineHeight

        active.push({
          item,
          lane: chosenLane,
          x: Math.max(12, (width - textWidth) / 2),
          y,
          width: textWidth,
          speedPxPerSec: 0,
          spawnVideoTime: currentTime,
          durationSec,
          isSelf
        })
      }
    }

    spawnLiveRef.current = (item: DanmakuItem) => {
      if (!settingsRef.current.enabled) return
      const currentTime = video.currentTime || 0
      spawnDanmaku(item, currentTime, true)
    }

    const renderFrame = () => {
      rafId = requestAnimationFrame(renderFrame)
      if (width <= 1 || height <= 1) return
      ctx.clearRect(0, 0, width, height)

      const cfg = settingsRef.current
      if (!cfg.enabled) return

      const currentTime = video.currentTime || 0
      const offset = cfg.timeOffsetSec || 0

      // 检测到大幅时间跳跃或时间轴偏移改变，自动重置游标
      if (Math.abs(currentTime - lastVideoTime) > 2.0 || offset !== lastOffsetSec) {
        resetAtCurrentTime()
      }
      lastVideoTime = currentTime

      const effectiveDanmakuTime = currentTime - offset

      if (!video.paused && !video.ended) {
        while (
          nextIndex < filteredItems.length &&
          filteredItems[nextIndex].time <= effectiveDanmakuTime
        ) {
          const item = filteredItems[nextIndex]
          nextIndex++
          if (effectiveDanmakuTime - item.time <= 1.2) {
            spawnDanmaku(item, currentTime)
          }
        }
      }

      ctx.save()
      ctx.globalAlpha = cfg.opacity
      ctx.font = `600 ${cfg.fontSize}px "Segoe UI", "Microsoft YaHei", sans-serif`
      ctx.lineWidth = Math.max(2, Math.round(cfg.fontSize / 9))
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.78)'
      ctx.lineJoin = 'round'

      for (let i = active.length - 1; i >= 0; i--) {
        const entry = active[i]
        const elapsed = currentTime - entry.spawnVideoTime

        if (elapsed < 0 || elapsed > entry.durationSec + 0.5) {
          active.splice(i, 1)
          continue
        }

        if (entry.item.mode === 'scroll') {
          entry.x = width - elapsed * entry.speedPxPerSec
          if (entry.x + entry.width < -20) {
            active.splice(i, 1)
            continue
          }
        } else if (elapsed > entry.durationSec) {
          active.splice(i, 1)
          continue
        }

        if (entry.isSelf) {
          ctx.save()
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'
          ctx.lineWidth = 1.5
          const padX = 6
          const padY = 4
          ctx.strokeRect(
            entry.x - padX,
            entry.y - cfg.fontSize - padY + 4,
            entry.width + padX * 2,
            cfg.fontSize + padY * 2
          )
          ctx.restore()
        }

        ctx.fillStyle = entry.item.color || '#ffffff'
        ctx.strokeText(entry.item.text, entry.x, entry.y)
        ctx.fillText(entry.item.text, entry.x, entry.y)
      }

      ctx.restore()
    }

    rafId = requestAnimationFrame(renderFrame)

    return () => {
      cancelAnimationFrame(rafId)
      spawnLiveRef.current = null
      resizeObserver.disconnect()
      video.removeEventListener('seeked', onSeeked)
    }
  }, [videoRef, filteredItems])

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  )
}
