import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertCircle,
  Check,
  ChevronDown,
  Copy,
  Download,
  FolderOpen,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  X
} from 'lucide-react'
import { ModalOverlay } from '@renderer/components/ModalOverlay'
import { useAppStore } from '@renderer/stores/useAppStore'
import { useDownloadStore } from '@renderer/stores/useDownloadStore'
import {
  doesBtItemMatchEpisode,
  mergeBtResourceItems,
  pickBestBtResourceForEpisode
} from '@shared/utils/bt-episode-matcher'
import { formatUserError } from '@shared/utils/error-message'
import type {
  BgmAnimeSubject,
  BgmEpisode,
  BtDownloadEnqueueItem,
  BtResourceItem,
  BtSourceId
} from '@shared/types'

interface BatchDownloadModalProps {
  subject: BgmAnimeSubject
  selectedEpisodes: BgmEpisode[]
  initialBtItems: BtResourceItem[]
  onMergeBtItems?: (items: BtResourceItem[]) => void
  onClose: () => void
  onStarted: (startedCount: number, saveDir: string) => void
}

const ALL_BT_SOURCES: Array<{ id: BtSourceId; label: string }> = [
  { id: 'mikan', label: '蜜柑计划' },
  { id: 'dmhy', label: '动漫花园' },
  { id: 'acgrip', label: 'ACG.RIP' },
  { id: 'nyaa', label: 'Nyaa' }
]

const SKIP_VALUE = '__SKIP__'

function formatEpisodeCompactSummary(episodes: BgmEpisode[]): string {
  const sorts = episodes.map((e) => (e.type === 0 ? `第 ${e.sort} 集` : `SP ${e.sort}`))
  if (sorts.length <= 5) return sorts.join('、')
  return `${sorts.slice(0, 4).join('、')} 等共 ${sorts.length} 集`
}

function formatCandidateTags(cand: BtResourceItem): string {
  return [
    cand.subgroup,
    cand.resolution,
    cand.subtitleLang,
    cand.isCollection ? '合集' : null,
    cand.sizeText
  ]
    .filter(Boolean)
    .join(' · ')
}

interface EpisodeSourceSelectProps {
  value: string
  candidates: BtResourceItem[]
  onChange: (value: string) => void
}

function EpisodeSourceSelect({ value, candidates, onChange }: EpisodeSourceSelectProps) {
  const [open, setOpen] = useState(false)
  const [menuStyle, setMenuStyle] = useState<CSSProperties | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)

  const selectedItem = useMemo(
    () => (value === SKIP_VALUE ? null : candidates.find((c) => c.id === value) ?? null),
    [candidates, value]
  )
  const limitedCandidates = useMemo(() => {
    const top = candidates.slice(0, 40)
    if (selectedItem && !top.some((c) => c.id === selectedItem.id)) {
      return [selectedItem, ...top]
    }
    return top
  }, [candidates, selectedItem])

  const updateMenuPosition = useCallback(() => {
    const trigger = triggerRef.current
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    const viewportW = window.innerWidth
    const viewportH = window.innerHeight
    const margin = 16
    const gap = 6

    const clampedWidth = Math.max(220, Math.min(rect.width, viewportW - margin * 2))
    const clampedLeft = Math.max(
      margin,
      Math.min(rect.left, viewportW - margin - clampedWidth)
    )

    const spaceBelow = viewportH - rect.bottom - margin - gap
    const spaceAbove = rect.top - margin - gap
    const openUpward = spaceBelow < 220 && spaceAbove > spaceBelow
    const availableHeight = Math.max(
      140,
      Math.min(380, openUpward ? spaceAbove : spaceBelow)
    )

    if (openUpward) {
      setMenuStyle({
        position: 'fixed',
        left: clampedLeft,
        width: clampedWidth,
        maxWidth: clampedWidth,
        bottom: viewportH - rect.top + gap,
        maxHeight: availableHeight
      })
    } else {
      setMenuStyle({
        position: 'fixed',
        left: clampedLeft,
        width: clampedWidth,
        maxWidth: clampedWidth,
        top: rect.bottom + gap,
        maxHeight: availableHeight
      })
    }
  }, [])

  useEffect(() => {
    if (!open) return
    updateMenuPosition()

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node | null
      if (
        target &&
        (triggerRef.current?.contains(target) || menuRef.current?.contains(target))
      ) {
        return
      }
      setOpen(false)
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        event.stopImmediatePropagation()
        setOpen(false)
      }
    }

    const handleScroll = (event: Event) => {
      const target = event.target as Node | null
      if (target && menuRef.current?.contains(target)) return
      setOpen(false)
    }

    window.addEventListener('mousedown', handleMouseDown, true)
    window.addEventListener('keydown', handleKeyDown, true)
    window.addEventListener('resize', updateMenuPosition)
    window.addEventListener('scroll', handleScroll, true)

    return () => {
      window.removeEventListener('mousedown', handleMouseDown, true)
      window.removeEventListener('keydown', handleKeyDown, true)
      window.removeEventListener('resize', updateMenuPosition)
      window.removeEventListener('scroll', handleScroll, true)
    }
  }, [open, updateMenuPosition])

  const selectedTags = selectedItem ? formatCandidateTags(selectedItem) : ''
  const triggerTooltip = selectedItem
    ? selectedTags
      ? `[${selectedTags}] ${selectedItem.title}`
      : selectedItem.title
    : '跳过本集（不下载）'

  return (
    <div className="min-w-0 flex-1">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        title={triggerTooltip}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="ui-input flex w-full min-w-0 cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-[length:var(--fs-label)]"
      >
        <div className="min-w-0 flex-1 overflow-hidden">
          {selectedItem ? (
            <div className="min-w-0">
              {selectedTags && (
                <div className="truncate text-xs text-[var(--accent-text)]">
                  {selectedTags}
                </div>
              )}
              <div className="truncate text-[length:var(--fs-label)] font-medium text-[var(--text-primary)]">
                {selectedItem.title}
              </div>
            </div>
          ) : (
            <span className="block truncate text-[var(--text-muted)]">
              跳过本集（不下载）
            </span>
          )}
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open &&
        menuStyle &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            style={menuStyle}
            className="app-no-drag z-[70] flex flex-col overflow-x-hidden overflow-y-auto rounded-[var(--r-md)] border border-[var(--glass-border-strong)] bg-[var(--surface-modal)] p-1.5 shadow-2xl backdrop-blur-xl"
          >
            <button
              type="button"
              role="option"
              aria-selected={value === SKIP_VALUE}
              onClick={() => {
                onChange(SKIP_VALUE)
                setOpen(false)
              }}
              className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-[var(--r-sm)] px-3 py-2.5 text-left text-[length:var(--fs-label)] transition ${
                value === SKIP_VALUE
                  ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent-text)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span>跳过本集（不下载）</span>
              {value === SKIP_VALUE && <Check className="h-3.5 w-3.5 shrink-0" />}
            </button>

            <div className="my-1 border-t border-[var(--glass-border)]" />

            {limitedCandidates.map((cand) => {
              const isSelected = value === cand.id
              const tags = formatCandidateTags(cand)
              return (
                <button
                  key={cand.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onChange(cand.id)
                    setOpen(false)
                  }}
                  className={`flex w-full min-w-0 cursor-pointer items-start justify-between gap-2.5 rounded-[var(--r-sm)] px-3 py-2.5 text-left transition ${
                    isSelected
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    {tags && (
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        {cand.subgroup && (
                          <span className="accent-pill rounded-[var(--r-sm)] px-1.5 py-0.5 font-medium">
                            {cand.subgroup}
                          </span>
                        )}
                        {cand.resolution && (
                          <span className="rounded-[var(--r-sm)] bg-[var(--surface-chip)] px-1.5 py-0.5 text-[var(--text-secondary)]">
                            {cand.resolution}
                          </span>
                        )}
                        {cand.subtitleLang && (
                          <span className="rounded-[var(--r-sm)] bg-[var(--surface-chip)] px-1.5 py-0.5 text-[var(--text-secondary)]">
                            {cand.subtitleLang}
                          </span>
                        )}
                        {cand.isCollection && (
                          <span className="accent-pill rounded-[var(--r-sm)] px-1.5 py-0.5 font-medium">
                            合集
                          </span>
                        )}
                        {cand.sizeText && (
                          <span className="text-[var(--text-muted)]">{cand.sizeText}</span>
                        )}
                      </div>
                    )}
                    <div className="whitespace-normal break-words [overflow-wrap:anywhere] text-xs leading-relaxed text-[var(--text-primary)]">
                      {cand.title}
                    </div>
                  </div>
                  {isSelected && (
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-color)]" />
                  )}
                </button>
              )
            })}
          </div>,
          document.body
        )}
    </div>
  )
}

export function BatchDownloadModal({
  subject,
  selectedEpisodes,
  initialBtItems,
  onMergeBtItems,
  onClose,
  onStarted
}: BatchDownloadModalProps) {
  const pushToast = useAppStore((s) => s.pushToast)
  const setDownloadTasks = useDownloadStore((s) => s.setTasks)

  const primaryTitle = subject.nameCn || subject.name
  const sortedEpisodes = useMemo(
    () => [...selectedEpisodes].sort((a, b) => a.type - b.type || a.sort - b.sort),
    [selectedEpisodes]
  )

  const [pool, setPool] = useState<BtResourceItem[]>(initialBtItems)
  const [queryText, setQueryText] = useState(primaryTitle)
  const [enabledSources, setEnabledSources] = useState<BtSourceId[]>([
    'mikan',
    'dmhy',
    'acgrip',
    'nyaa'
  ])
  const [searching, setSearching] = useState(false)
  const [supplementing, setSupplementing] = useState(false)
  const [supplementingEpId, setSupplementingEpId] = useState<number | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [copiedLinks, setCopiedLinks] = useState(false)

  // 下载保存路径
  const [saveDir, setSaveDir] = useState('')

  // 批量片源偏好
  const [selectedSubgroup, setSelectedSubgroup] = useState<string>('ALL')
  const [selectedResolution, setSelectedResolution] = useState<string>('ALL')
  const [selectedLang, setSelectedLang] = useState<string>('ALL')
  const [selectedFormat, setSelectedFormat] = useState<'ALL' | 'mp4' | 'mkv'>('ALL')

  // 单集手动覆盖（ep.id -> item.id | SKIP_VALUE）
  const [manualOverrides, setManualOverrides] = useState<Record<number, string>>({})

  useEffect(() => {
    setPool((prev) => mergeBtResourceItems(prev, initialBtItems))
  }, [initialBtItems])

  useEffect(() => {
    void window.api.anime
      .getDefaultDownloadDir(primaryTitle)
      .then((dir) => setSaveDir(dir))
      .catch(() => {})
  }, [primaryTitle])

  const mergeIntoPool = useCallback(
    (incoming: BtResourceItem[]) => {
      if (incoming.length === 0) return
      setPool((prev) => mergeBtResourceItems(prev, incoming))
      onMergeBtItems?.(incoming)
    },
    [onMergeBtItems]
  )

  const runSearch = useCallback(
    async (kw: string, sources: BtSourceId[]) => {
      const trimmed = kw.trim()
      if (!trimmed || sources.length === 0) return
      setSearching(true)
      try {
        const res = await window.api.anime.searchBtResources({
          keyword: trimmed,
          altKeyword:
            subject.name && subject.name !== trimmed ? subject.name : undefined,
          sources
        })
        mergeIntoPool(res.items)
        if (res.items.length === 0) {
          pushToast('暂未搜到新片源，可以尝试精简番剧关键词', 'info')
        }
      } catch (err) {
        pushToast(formatUserError(err, '搜索下载片源失败，请稍后重试'), 'error')
      } finally {
        setSearching(false)
      }
    },
    [mergeIntoPool, pushToast, subject.name]
  )

  // 如果打开弹窗时还没有任何片源缓存，自动搜一次
  useEffect(() => {
    if (initialBtItems.length === 0 && primaryTitle.trim()) {
      void runSearch(primaryTitle, ['mikan', 'dmhy', 'acgrip', 'nyaa'])
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 根据画质/语言/格式做基础筛选，用于提取字幕组覆盖率
  const qualityFilteredPool = useMemo(() => {
    return pool.filter((it) => {
      if (!it.torrentUrl && !it.magnetUrl) return false
      if (selectedResolution !== 'ALL' && it.resolution !== selectedResolution) return false
      if (selectedLang !== 'ALL' && it.subtitleLang !== selectedLang) return false
      if (selectedFormat !== 'ALL' && it.formatHint !== selectedFormat) return false
      return true
    })
  }, [pool, selectedResolution, selectedLang, selectedFormat])

  const resolutions = useMemo(() => {
    const set = new Set<string>()
    for (const it of pool) {
      if (it.resolution) set.add(it.resolution)
    }
    return ['2160p', '1080p', '720p', '480p'].filter((r) => set.has(r))
  }, [pool])

  const languages = useMemo(() => {
    const set = new Set<string>()
    for (const it of pool) {
      if (it.subtitleLang) set.add(it.subtitleLang)
    }
    return Array.from(set)
  }, [pool])

  // 统计各字幕组对当前已选集数的覆盖数
  const subgroupStats = useMemo(() => {
    const names = new Set<string>()
    for (const it of qualityFilteredPool) {
      if (it.subgroup) names.add(it.subgroup)
    }

    const stats: Array<{ name: string; coveredCount: number; itemCount: number }> = []
    for (const sg of names) {
      const sgItems = qualityFilteredPool.filter((it) => it.subgroup === sg)
      let covered = 0
      for (const ep of sortedEpisodes) {
        const sort = ep.type === 0 ? ep.sort : null
        const hasMatch =
          sort !== null
            ? sgItems.some((it) => doesBtItemMatchEpisode(it, sort))
            : sgItems.length > 0
        if (hasMatch) covered += 1
      }
      if (covered > 0) {
        stats.push({ name: sg, coveredCount: covered, itemCount: sgItems.length })
      }
    }

    return stats
      .sort((a, b) => b.coveredCount - a.coveredCount || b.itemCount - a.itemCount)
      .slice(0, 12)
  }, [qualityFilteredPool, sortedEpisodes])

  // 每一集的候选列表 + 当前选中资源
  const episodeAssignments = useMemo(() => {
    const poolById = new Map(pool.map((it) => [it.id, it]))

    return sortedEpisodes.map((ep) => {
      const targetSort = ep.type === 0 ? ep.sort : null
      const allCandidates = pool
        .filter((it) => {
          if (!it.torrentUrl && !it.magnetUrl) return false
          return targetSort !== null ? doesBtItemMatchEpisode(it, targetSort) : true
        })
        .sort((a, b) => {
          const aExact = targetSort !== null && a.episodeSort === targetSort ? 1 : 0
          const bExact = targetSort !== null && b.episodeSort === targetSort ? 1 : 0
          if (aExact !== bExact) return bExact - aExact
          const aSg = selectedSubgroup !== 'ALL' && a.subgroup === selectedSubgroup ? 1 : 0
          const bSg = selectedSubgroup !== 'ALL' && b.subgroup === selectedSubgroup ? 1 : 0
          if (aSg !== bSg) return bSg - aSg
          return (b.seeders ?? 0) - (a.seeders ?? 0)
        })

      // 自动按批量偏好匹配
      const preferredPool = qualityFilteredPool.filter((it) =>
        selectedSubgroup === 'ALL' ? true : it.subgroup === selectedSubgroup
      )
      const autoItem =
        pickBestBtResourceForEpisode(preferredPool, targetSort, {
          subgroup: selectedSubgroup === 'ALL' ? null : selectedSubgroup,
          resolution: selectedResolution === 'ALL' ? null : selectedResolution,
          subtitleLang: selectedLang === 'ALL' ? null : selectedLang,
          formatHint: selectedFormat === 'ALL' ? undefined : selectedFormat
        }) ??
        (selectedSubgroup === 'ALL'
          ? pickBestBtResourceForEpisode(pool, targetSort, {
              resolution: selectedResolution === 'ALL' ? null : selectedResolution,
              subtitleLang: selectedLang === 'ALL' ? null : selectedLang,
              formatHint: selectedFormat === 'ALL' ? undefined : selectedFormat
            })
          : null)

      const override = manualOverrides[ep.id]
      let chosen: BtResourceItem | null = autoItem
      let skipped = false
      if (override === SKIP_VALUE) {
        chosen = null
        skipped = true
      } else if (override) {
        chosen = poolById.get(override) ?? autoItem
      }

      return {
        ep,
        candidates: allCandidates,
        chosen,
        skipped
      }
    })
  }, [
    pool,
    qualityFilteredPool,
    sortedEpisodes,
    selectedSubgroup,
    selectedResolution,
    selectedLang,
    selectedFormat,
    manualOverrides
  ])

  const matchedAssignments = useMemo(
    () => episodeAssignments.filter((a) => Boolean(a.chosen)),
    [episodeAssignments]
  )

  const missingAssignments = useMemo(
    () => episodeAssignments.filter((a) => !a.chosen && !a.skipped),
    [episodeAssignments]
  )

  // 检测是否多个集数指向同一合集包
  const hasSharedCollection = useMemo(() => {
    const counts = new Map<string, number>()
    for (const a of matchedAssignments) {
      if (!a.chosen) continue
      const key = (a.chosen.torrentUrl || a.chosen.magnetUrl || a.chosen.id).trim()
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    return Array.from(counts.values()).some((c) => c > 1)
  }, [matchedAssignments])

  const handleSupplementSingleEp = async (ep: BgmEpisode) => {
    const baseKw = queryText.trim() || primaryTitle
    if (!baseKw || supplementingEpId !== null) return
    setSupplementingEpId(ep.id)
    try {
      const epStr = ep.sort < 10 ? `0${ep.sort}` : String(ep.sort)
      const res = await window.api.anime.searchBtResources({
        keyword: `${baseKw} ${epStr}`,
        altKeyword:
          subject.name && subject.name !== baseKw ? `${subject.name} ${epStr}` : undefined,
        episodeSort: ep.type === 0 ? ep.sort : null,
        sources: enabledSources
      })
      if (res.items.length > 0) {
        mergeIntoPool(res.items)
        pushToast(`已为第 ${ep.sort} 集补搜到 ${res.items.length} 条片源`, 'success')
      } else {
        pushToast(`暂未搜到第 ${ep.sort} 集的独立片源`, 'info')
      }
    } catch (err) {
      pushToast(formatUserError(err, '补搜片源失败，请稍后重试'), 'error')
    } finally {
      setSupplementingEpId(null)
    }
  }

  const handleSupplementAllMissing = async () => {
    const targets = missingAssignments.slice(0, 8)
    if (targets.length === 0 || supplementing) return
    const baseKw = queryText.trim() || primaryTitle
    if (!baseKw) return
    setSupplementing(true)
    try {
      let foundTotal = 0
      for (const item of targets) {
        const ep = item.ep
        const epStr = ep.sort < 10 ? `0${ep.sort}` : String(ep.sort)
        try {
          const res = await window.api.anime.searchBtResources({
            keyword: `${baseKw} ${epStr}`,
            altKeyword:
              subject.name && subject.name !== baseKw
                ? `${subject.name} ${epStr}`
                : undefined,
            episodeSort: ep.type === 0 ? ep.sort : null,
            sources: enabledSources
          })
          if (res.items.length > 0) {
            mergeIntoPool(res.items)
            foundTotal += res.items.length
          }
        } catch {
          // 忽略单集补搜错误，继续补搜其余集
        }
      }
      if (foundTotal > 0) {
        pushToast(`补搜完成，共补充 ${foundTotal} 条候选片源`, 'success')
      } else {
        pushToast('补搜完成，暂未发现新的匹配片源', 'info')
      }
    } finally {
      setSupplementing(false)
    }
  }

  const handlePickSaveDir = async () => {
    const picked = await window.api.dialog.pickDirectory({
      title: '选择批量下载保存文件夹',
      defaultPath: saveDir || undefined
    })
    if (picked) {
      setSaveDir(picked)
    }
  }

  const handleCopyAllLinks = async () => {
    const uniqueLinks = Array.from(
      new Set(
        matchedAssignments
          .map((a) => a.chosen?.magnetUrl || a.chosen?.torrentUrl)
          .filter((v): v is string => Boolean(v))
      )
    )
    if (uniqueLinks.length === 0) {
      pushToast('没有可复制的下载链接', 'info')
      return
    }
    try {
      await navigator.clipboard.writeText(uniqueLinks.join('\n'))
      setCopiedLinks(true)
      pushToast(`已复制 ${uniqueLinks.length} 条磁力 / 种子链接`, 'success')
      setTimeout(() => setCopiedLinks(false), 1800)
    } catch {
      pushToast('复制失败，请稍后重试', 'error')
    }
  }

  const handleStartBatchDownload = async () => {
    if (matchedAssignments.length === 0 || submitting) return
    setSubmitting(true)
    try {
      const enqueueItems: BtDownloadEnqueueItem[] = matchedAssignments
        .filter((a): a is typeof a & { chosen: BtResourceItem } => Boolean(a.chosen))
        .map((a) => ({
          subjectId: subject.id,
          subjectTitle: primaryTitle,
          episodeSorts: [a.ep.sort],
          episodeLabel: a.ep.type === 0 ? `第 ${a.ep.sort} 集` : `SP ${a.ep.sort}`,
          title: a.chosen.title,
          sourceName: a.chosen.sourceName,
          subgroup: a.chosen.subgroup,
          torrentUrl: a.chosen.torrentUrl,
          magnetUrl: a.chosen.magnetUrl,
          saveDir: saveDir || undefined
        }))

      const updatedTasks = await window.api.anime.enqueueBtDownloads(enqueueItems)
      setDownloadTasks(updatedTasks)
      onStarted(enqueueItems.length, saveDir)
    } catch (err) {
      pushToast(formatUserError(err, '创建批量下载任务失败，请稍后重试'), 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const toggleSource = (id: BtSourceId) => {
    setEnabledSources((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((x) => x !== id) : prev
      }
      return [...prev, id]
    })
  }

  const applyBatchPreference = (fn: () => void) => {
    fn()
    setManualOverrides({})
  }

  return (
    <ModalOverlay onClose={onClose} closeDisabled={submitting}>
      <div className="kohaku-modal flex h-[min(86vh,760px)] w-full max-w-3xl flex-col overflow-hidden">
        {/* 顶栏 */}
        <div className="flex items-start justify-between gap-4 border-b border-[var(--glass-border)] px-6 py-5">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-[length:var(--fs-h2)] leading-snug font-semibold text-[var(--text-primary)]">
              <Download className="h-4 w-4 text-[var(--accent-color)]" />
              选择下载片源
            </h2>
            <p className="mt-1 truncate text-[length:var(--fs-label)] text-[var(--text-muted)]">
              {primaryTitle} · 已选 {formatEpisodeCompactSummary(sortedEpisodes)}
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[var(--r-sm)] text-[var(--text-muted)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-40"
            title="关闭"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 主体滚动区 */}
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {/* 下载目录 */}
          <div className="rounded-[var(--r-md)] bg-[var(--surface-subtle)] flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 text-[length:var(--fs-label)]">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <FolderOpen className="h-4 w-4 shrink-0 text-[var(--accent-color)]" />
              <span className="shrink-0 text-[var(--text-secondary)]">保存至</span>
              <span
                title={saveDir}
                className="min-w-0 truncate font-mono text-xs text-[var(--text-primary)]"
              >
                {saveDir || '正在读取默认下载目录...'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handlePickSaveDir()}
              className="ui-btn-secondary shrink-0 cursor-pointer rounded-[var(--r-sm)] px-2.5 py-1 text-[length:var(--fs-label)] font-medium"
            >
              更改目录
            </button>
          </div>

          {/* 片源站与搜索 */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {ALL_BT_SOURCES.map((src) => {
                const active = enabledSources.includes(src.id)
                return (
                  <button
                    key={src.id}
                    type="button"
                    onClick={() => toggleSource(src.id)}
                    className={`cursor-pointer rounded-[var(--r-sm)] px-2.5 py-1 text-[length:var(--fs-label)] font-medium transition ${
                      active ? 'accent-pill' : 'ui-btn-secondary'
                    }`}
                  >
                    {src.label}
                  </button>
                )
              })}
            </div>

            <div className="flex flex-1 items-center gap-2 sm:max-w-xs">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void runSearch(queryText, enabledSources)
                  }}
                  placeholder="输入番剧关键词重新搜索..."
                  className="ui-input w-full py-1.5 pr-2.5 pl-8 text-[length:var(--fs-label)]"
                />
              </div>
              <button
                type="button"
                disabled={searching}
                onClick={() => void runSearch(queryText, enabledSources)}
                className="ui-btn-secondary flex shrink-0 cursor-pointer items-center gap-1 rounded-[var(--r-sm)] px-3 py-1.5 text-[length:var(--fs-label)] font-medium"
              >
                {searching ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                搜索
              </button>
            </div>
          </div>

          {/* 一键按字幕组 / 画质 / 语言 / 格式统一选源 */}
          <div className="rounded-[var(--r-md)] bg-[var(--surface-subtle)] space-y-2.5 p-3.5 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 shrink-0 font-medium text-[var(--text-secondary)]">
                字幕组
              </span>
              <button
                type="button"
                onClick={() => applyBatchPreference(() => setSelectedSubgroup('ALL'))}
                className={`cursor-pointer rounded-[var(--r-sm)] px-2.5 py-1 text-xs transition ${
                  selectedSubgroup === 'ALL'
                    ? 'accent-btn'
                    : 'bg-[var(--surface-chip)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                自动优选
              </button>
              {subgroupStats.map((sg) => (
                <button
                  key={sg.name}
                  type="button"
                  onClick={() => applyBatchPreference(() => setSelectedSubgroup(sg.name))}
                  className={`cursor-pointer rounded-[var(--r-sm)] px-2.5 py-1 text-xs transition ${
                    selectedSubgroup === sg.name
                      ? 'accent-btn'
                      : 'bg-[var(--surface-chip)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  {sg.name} ({sg.coveredCount}/{sortedEpisodes.length})
                </button>
              ))}
              {subgroupStats.length === 0 && !searching && (
                <span className="text-xs text-[var(--text-muted)]">
                  暂无可分组字幕组，可尝试修改关键词搜索
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-[var(--glass-border)] pt-2.5">
              {resolutions.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[var(--text-muted)]">画质</span>
                  <button
                    type="button"
                    onClick={() => applyBatchPreference(() => setSelectedResolution('ALL'))}
                    className={`cursor-pointer rounded-[var(--r-sm)] px-2 py-0.5 text-xs transition ${
                      selectedResolution === 'ALL'
                        ? 'accent-pill font-medium'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    不限
                  </button>
                  {resolutions.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => applyBatchPreference(() => setSelectedResolution(r))}
                      className={`cursor-pointer rounded-[var(--r-sm)] px-2 py-0.5 text-xs transition ${
                        selectedResolution === r
                          ? 'accent-btn'
                          : 'bg-[var(--surface-chip)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              )}

              {languages.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 border-l border-[var(--glass-border)] pl-2">
                  <span className="text-[var(--text-muted)]">语言</span>
                  <button
                    type="button"
                    onClick={() => applyBatchPreference(() => setSelectedLang('ALL'))}
                    className={`cursor-pointer rounded-[var(--r-sm)] px-2 py-0.5 text-xs transition ${
                      selectedLang === 'ALL'
                        ? 'accent-pill font-medium'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    不限
                  </button>
                  {languages.map((lang) => (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => applyBatchPreference(() => setSelectedLang(lang))}
                      className={`cursor-pointer rounded-[var(--r-sm)] px-2 py-0.5 text-xs transition ${
                        selectedLang === lang
                          ? 'accent-btn'
                          : 'bg-[var(--surface-chip)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
                      }`}
                    >
                      {lang}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1 border-l border-[var(--glass-border)] pl-2">
                <span className="text-[var(--text-muted)]">格式</span>
                {(['ALL', 'mp4', 'mkv'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => applyBatchPreference(() => setSelectedFormat(fmt))}
                    className={`cursor-pointer rounded-[var(--r-sm)] px-2 py-0.5 text-xs uppercase transition ${
                      selectedFormat === fmt
                        ? fmt === 'ALL'
                          ? 'accent-pill font-medium'
                          : 'accent-btn'
                        : 'bg-[var(--surface-chip)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    {fmt === 'ALL' ? '不限' : fmt}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 缺失提示 + 一键补搜 */}
          {missingAssignments.length > 0 && (
            <div className="ui-badge-warning flex flex-wrap items-center justify-between gap-2 rounded-[var(--r-md)] px-3.5 py-2.5 text-[length:var(--fs-label)]">
              <span className="flex items-center gap-1.5">
                <AlertCircle className="h-4 w-4 shrink-0" />
                有 {missingAssignments.length} 集在当前片源池中尚未匹配到资源
              </span>
              <button
                type="button"
                disabled={supplementing}
                onClick={() => void handleSupplementAllMissing()}
                className="accent-btn flex cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-3 py-1 text-xs"
              >
                {supplementing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                {supplementing ? '正在补搜...' : '补搜缺失集数'}
              </button>
            </div>
          )}

          {/* 逐集片源确认列表 */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-[length:var(--fs-label)]">
              <span className="font-semibold text-[var(--text-primary)]">
                分集片源预览（可逐集微调）
              </span>
              <span className="text-xs text-[var(--text-muted)]">
                已匹配 {matchedAssignments.length} / {sortedEpisodes.length} 集
              </span>
            </div>

            {searching && pool.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-10 text-sm text-[var(--text-muted)]">
                <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-color)]" />
                正在搜索可用下载片源...
              </div>
            ) : (
              <div className="space-y-2.5">
                {episodeAssignments.map(({ ep, candidates, chosen, skipped }) => {
                  const epLabel = ep.type === 0 ? `第 ${ep.sort} 集` : `SP ${ep.sort}`
                  const selectValue = skipped ? SKIP_VALUE : (chosen?.id ?? SKIP_VALUE)
                  const isSup = supplementingEpId === ep.id

                  return (
                    <div
                      key={ep.id}
                      className="flex flex-col gap-2 rounded-[var(--r-md)] bg-[var(--surface-subtle)] p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 sm:w-36 sm:shrink-0">
                        <div className="flex items-center gap-1.5 text-[length:var(--fs-label)] font-semibold text-[var(--text-primary)]">
                          <span>{epLabel}</span>
                          {chosen?.isCollection && (
                            <span className="accent-pill rounded-[var(--r-sm)] px-1.5 py-0.5 text-xs">
                              合集单下
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                          {ep.nameCn || ep.name || '正片'}
                        </div>
                      </div>

                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        {candidates.length > 0 ? (
                          <EpisodeSourceSelect
                            value={selectValue}
                            candidates={candidates}
                            onChange={(nextVal) =>
                              setManualOverrides((prev) => ({
                                ...prev,
                                [ep.id]: nextVal
                              }))
                            }
                          />
                        ) : (
                          <div className="flex flex-1 items-center justify-between gap-2 rounded-[var(--r-sm)] bg-[var(--surface-input)] px-3 py-1.5 text-xs text-[var(--text-muted)]">
                            <span>暂无匹配片源</span>
                            <button
                              type="button"
                              disabled={isSup || supplementing}
                              onClick={() => void handleSupplementSingleEp(ep)}
                              className="cursor-pointer font-medium text-[var(--accent-text)] hover:underline disabled:opacity-50"
                            >
                              {isSup ? '补搜中...' : '单独补搜'}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        {/* 底部操作栏 */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--glass-border)] px-6 py-4">
          <div className="min-w-0 text-xs text-[var(--text-muted)]">
            {hasSharedCollection
              ? '所选集数命中同一合集包，将自动合并为单个任务并只下载勾选的剧集'
              : `将在后台同时下载最多 2 个任务，自动保存至目标文件夹`}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={matchedAssignments.length === 0}
              onClick={() => void handleCopyAllLinks()}
              className="ui-btn-secondary flex cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-3 py-2 text-[length:var(--fs-label)] font-medium"
              title="复制已匹配集数的磁力或种子链接"
            >
              {copiedLinks ? (
                <Check className="h-3.5 w-3.5 text-[var(--success-text)]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              复制链接
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="ui-btn-secondary cursor-pointer rounded-[var(--r-sm)] px-4 py-2 text-[length:var(--fs-label)] font-medium"
            >
              取消
            </button>

            <button
              type="button"
              disabled={submitting || matchedAssignments.length === 0}
              onClick={() => void handleStartBatchDownload()}
              className="accent-btn flex cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-5 py-2 text-[length:var(--fs-label)] font-semibold shadow-sm"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {submitting
                ? '正在加入下载队列...'
                : `开始批量下载 (${matchedAssignments.length} 集)`}
            </button>
          </div>
        </div>
      </div>
    </ModalOverlay>
  )
}
