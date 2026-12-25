import { useMemo, useState } from 'react'
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Filter,
  Flame,
  Loader2,
  Magnet,
  Play,
  RefreshCw,
  Search
} from 'lucide-react'
import { useAppStore } from '@renderer/stores/useAppStore'
import type {
  BgmEpisode,
  BtResourceItem,
  BtSourceId
} from '@shared/types'

interface BtSourcePanelProps {
  episodes: BgmEpisode[]
  filterEp: BgmEpisode | null
  onSelectFilterEp: (ep: BgmEpisode | null) => void
  items: BtResourceItem[]
  errors: string[]
  searching: boolean
  hasSearched: boolean
  queryText: string
  onQueryTextChange: (val: string) => void
  enabledSources: BtSourceId[]
  onToggleSource: (id: BtSourceId) => void
  onRunSearch: (kw: string, sources: BtSourceId[]) => void
  startingItemId: string | null
  busy: boolean
  onPlayItem: (item: BtResourceItem) => void
}

const ALL_BT_SOURCES: Array<{ id: BtSourceId; label: string }> = [
  { id: 'mikan', label: '蜜柑计划' },
  { id: 'dmhy', label: '动漫花园' },
  { id: 'acgrip', label: 'ACG.RIP' },
  { id: 'nyaa', label: 'Nyaa' }
]

export function BtSourcePanel({
  episodes,
  filterEp,
  onSelectFilterEp,
  items,
  errors,
  searching,
  hasSearched,
  queryText,
  onQueryTextChange,
  enabledSources,
  onToggleSource,
  onRunSearch,
  startingItemId,
  busy,
  onPlayItem
}: BtSourcePanelProps) {
  const pushToast = useAppStore((s) => s.pushToast)

  const [selectedSubgroup, setSelectedSubgroup] = useState<string>('ALL')
  const [selectedResolution, setSelectedResolution] = useState<string>('ALL')
  const [selectedLang, setSelectedLang] = useState<string>('ALL')
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const mainEpisodes = useMemo(
    () => episodes.filter((e) => e.type === 0),
    [episodes]
  )

  const subgroups = useMemo(() => {
    const counts = new Map<string, number>()
    for (const it of items) {
      if (it.subgroup) counts.set(it.subgroup, (counts.get(it.subgroup) ?? 0) + 1)
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([name]) => name)
  }, [items])

  const resolutions = useMemo(() => {
    const set = new Set<string>()
    for (const it of items) {
      if (it.resolution) set.add(it.resolution)
    }
    return ['2160p', '1080p', '720p', '480p'].filter((r) => set.has(r))
  }, [items])

  const languages = useMemo(() => {
    const set = new Set<string>()
    for (const it of items) {
      if (it.subtitleLang) set.add(it.subtitleLang)
    }
    return Array.from(set)
  }, [items])

  const targetEpSort = filterEp?.type === 0 ? filterEp.sort : null

  const epMatchedCount = useMemo(() => {
    if (targetEpSort === null) return 0
    return items.filter((it) => it.episodeSort === targetEpSort || it.isCollection).length
  }, [items, targetEpSort])

  const filteredItems = useMemo(() => {
    return items.filter((it) => {
      if (targetEpSort !== null && epMatchedCount > 0) {
        if (it.episodeSort !== targetEpSort && !it.isCollection) return false
      }
      if (selectedSubgroup !== 'ALL' && it.subgroup !== selectedSubgroup) return false
      if (selectedResolution !== 'ALL' && it.resolution !== selectedResolution) return false
      if (selectedLang !== 'ALL' && it.subtitleLang !== selectedLang) return false
      return true
    })
  }, [
    items,
    targetEpSort,
    epMatchedCount,
    selectedSubgroup,
    selectedResolution,
    selectedLang
  ])

  const handleTriggerSearch = () => {
    setSelectedSubgroup('ALL')
    setSelectedResolution('ALL')
    setSelectedLang('ALL')
    onRunSearch(queryText, enabledSources)
  }

  const handleCopyMagnet = async (item: BtResourceItem) => {
    const text = item.magnetUrl || item.torrentUrl
    if (!text) {
      pushToast('没有可复制的分享链接', 'error')
      return
    }
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(item.id)
      pushToast(
        item.magnetUrl ? '已复制磁力链接' : '已复制种子链接',
        'success'
      )
      setTimeout(() => {
        setCopiedId((cur) => (cur === item.id ? null : cur))
      }, 1800)
    } catch {
      pushToast('复制失败，请稍后重试', 'error')
    }
  }

  return (
    <div className="space-y-4">
      {/* 搜索与片源站选择 */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {ALL_BT_SOURCES.map((src) => {
            const active = enabledSources.includes(src.id)
            return (
              <button
                key={src.id}
                type="button"
                onClick={() => onToggleSource(src.id)}
                className={`cursor-pointer rounded-[var(--r-sm)] px-2.5 py-1.5 text-[length:var(--fs-label)] font-medium transition ${
                  active ? 'accent-pill' : 'ui-btn-secondary'
                }`}
              >
                {src.label}
              </button>
            )
          })}
        </div>

        <div className="flex flex-1 items-center gap-2 lg:max-w-md">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => onQueryTextChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleTriggerSearch()
              }}
              placeholder="输入番剧名搜索片源..."
              className="ui-input w-full py-2 pr-3 pl-9 text-[length:var(--fs-label)]"
            />
          </div>
          <button
            type="button"
            disabled={searching}
            onClick={handleTriggerSearch}
            className="accent-btn flex shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-4 py-2 text-[length:var(--fs-label)]"
          >
            {searching ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            搜索片源
          </button>
        </div>
      </div>

      {/* 清晰分组的筛选条 */}
      {items.length > 0 && (
        <div className="rounded-[var(--r-md)] bg-[var(--surface-subtle)] space-y-2.5 p-3.5">
          <div className="flex flex-wrap items-center gap-2 text-[length:var(--fs-label)]">
            <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
              <Filter className="h-3.5 w-3.5" />
              筛选
            </span>

            {mainEpisodes.length > 0 && (
              <select
                value={filterEp ? String(filterEp.id) : 'ALL'}
                onChange={(e) => {
                  if (e.target.value === 'ALL') {
                    onSelectFilterEp(null)
                  } else {
                    const found = mainEpisodes.find(
                      (ep) => String(ep.id) === e.target.value
                    )
                    onSelectFilterEp(found ?? null)
                  }
                }}
                className="ui-input px-2.5 py-1 text-[length:var(--fs-label)]"
              >
                <option value="ALL">全部集数 ({items.length})</option>
                {mainEpisodes.map((ep) => (
                  <option key={ep.id} value={String(ep.id)}>
                    仅看第 {ep.sort} 集
                  </option>
                ))}
              </select>
            )}

            {targetEpSort !== null && epMatchedCount === 0 && (
              <span className="text-xs text-[var(--text-muted)]">
                第 {targetEpSort} 集暂无精确匹配，已显示全部
              </span>
            )}

            {resolutions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1 border-l border-[var(--glass-border)] pl-2">
                <button
                  type="button"
                  onClick={() => setSelectedResolution('ALL')}
                  className={`cursor-pointer rounded-[var(--r-sm)] px-2 py-0.5 text-xs transition ${
                    selectedResolution === 'ALL'
                      ? 'accent-pill font-medium'
                      : 'text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  全部画质
                </button>
                {resolutions.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setSelectedResolution(r)}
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
                <button
                  type="button"
                  onClick={() => setSelectedLang('ALL')}
                  className={`cursor-pointer rounded-[var(--r-sm)] px-2 py-0.5 text-xs transition ${
                    selectedLang === 'ALL'
                      ? 'accent-pill font-medium'
                      : 'text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  全部语言
                </button>
                {languages.map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setSelectedLang(lang)}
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
          </div>

          {subgroups.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--glass-border)] pt-2.5 text-xs">
              <span className="mr-0.5 text-[var(--text-muted)]">字幕组</span>
              <button
                type="button"
                onClick={() => setSelectedSubgroup('ALL')}
                className={`cursor-pointer rounded-[var(--r-sm)] px-2 py-0.5 text-xs transition ${
                  selectedSubgroup === 'ALL'
                    ? 'accent-btn'
                    : 'bg-[var(--surface-chip)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                全部 ({items.length})
              </button>
              {subgroups.map((sg) => (
                <button
                  key={sg}
                  type="button"
                  onClick={() => setSelectedSubgroup(sg)}
                  className={`cursor-pointer rounded-[var(--r-sm)] px-2 py-0.5 text-xs transition ${
                    selectedSubgroup === sg
                      ? 'accent-btn'
                      : 'bg-[var(--surface-chip)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  {sg}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {errors.length > 0 && (
        <div className="ui-badge-warning space-y-1 rounded-[var(--r-md)] px-4 py-3 text-xs">
          <div className="font-medium">
            部分片源站暂时无法连接（如遇网络限制，可在「设置 → 外部工具与代理」中开启网络代理）：
          </div>
          {errors.map((err, i) => (
            <div key={i} className="opacity-85">
              · {err}
            </div>
          ))}
        </div>
      )}

      {searching && items.length === 0 && (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-[var(--text-muted)]">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-color)]" />
          正在搜索可用字幕组片源...
        </div>
      )}

      {!searching && hasSearched && filteredItems.length === 0 && (
        <div className="rounded-[var(--r-md)] bg-[var(--surface-subtle)] py-10 text-center text-sm text-[var(--text-muted)]">
          暂无符合筛选条件的片源，可以尝试精简番剧关键词或切换筛选条件。
        </div>
      )}

      {/* 片源列表 */}
      {filteredItems.length > 0 && (
        <div className="max-h-[520px] space-y-3 overflow-y-auto pr-1">
          {filteredItems.slice(0, 50).map((item) => {
            const isStarting = startingItemId === item.id
            const isCopied = copiedId === item.id
            const canPlay = Boolean(item.torrentUrl || item.magnetUrl)
            const canCopy = Boolean(item.magnetUrl || item.torrentUrl)
            const canDownload = Boolean(item.torrentUrl)
            const canOpenPage = Boolean(item.pageUrl)

            return (
              <div
                key={item.id}
                className="glass-subtle flex items-center justify-between gap-4 px-4 py-3.5"
              >
                <div className="min-w-0 flex-1 space-y-1.5 overflow-hidden">
                  <div className="flex min-w-0 items-center gap-1.5 overflow-hidden whitespace-nowrap text-xs">
                    <span
                      title={item.sourceName}
                      className="min-w-[52px] max-w-[136px] shrink truncate rounded-[var(--r-sm)] bg-[var(--surface-chip)] px-2 py-0.5 font-medium text-[var(--text-secondary)]"
                    >
                      {item.sourceName}
                    </span>
                    {item.subgroup && (
                      <span
                        title={item.subgroup}
                        className="accent-pill min-w-0 max-w-[180px] shrink truncate rounded-[var(--r-sm)] px-2 py-0.5 font-medium"
                      >
                        {item.subgroup}
                      </span>
                    )}
                    {item.episodeSort !== null && (
                      <span className="ui-badge-success shrink-0 rounded-[var(--r-sm)] px-2 py-0.5 font-medium">
                        第 {item.episodeSort} 集
                      </span>
                    )}
                    {item.isCollection && (
                      <span className="accent-pill shrink-0 rounded-[var(--r-sm)] px-2 py-0.5 font-medium">
                        合集
                      </span>
                    )}
                    {item.resolution && (
                      <span className="shrink-0 rounded-[var(--r-sm)] bg-[var(--surface-chip)] px-2 py-0.5 font-medium text-[var(--text-primary)]">
                        {item.resolution}
                      </span>
                    )}
                    {item.subtitleLang && (
                      <span className="shrink-0 rounded-[var(--r-sm)] bg-[var(--surface-chip)] px-2 py-0.5 text-[var(--text-secondary)]">
                        {item.subtitleLang}
                      </span>
                    )}
                    {item.formatHint === 'mp4' && (
                      <span className="ui-badge-success shrink-0 rounded-[var(--r-sm)] px-2 py-0.5 font-medium">
                        推荐直放
                      </span>
                    )}
                    {item.sizeText && (
                      <span className="shrink-0 text-[var(--text-muted)]">
                        {item.sizeText}
                      </span>
                    )}
                    {item.seeders !== null && item.seeders > 0 && (
                      <span className="inline-flex shrink-0 items-center gap-0.5 text-[var(--success-text)]">
                        <Flame className="h-3 w-3" />
                        {item.seeders}
                      </span>
                    )}
                  </div>

                  <div
                    className="truncate text-[length:var(--fs-label)] leading-relaxed font-medium text-[var(--text-primary)]"
                    title={item.title}
                  >
                    {item.title}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
                  <button
                    type="button"
                    disabled={busy || !canPlay}
                    onClick={() => onPlayItem(item)}
                    title={canPlay ? '立即播放' : '该片源暂无可用播放地址'}
                    className="accent-btn flex h-8 min-w-[78px] shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--r-sm)] px-3.5 text-[length:var(--fs-label)]"
                  >
                    {isStarting ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                        准备中
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5 shrink-0 fill-current" />
                        播放
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={!canCopy}
                    onClick={() => void handleCopyMagnet(item)}
                    title={
                      !canCopy
                        ? '该片源暂无可复制的链接'
                        : item.magnetUrl
                          ? '复制磁力链接'
                          : '复制种子链接'
                    }
                    className="ui-btn-secondary flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-[var(--r-sm)] px-2.5 text-xs"
                  >
                    {isCopied ? (
                      <Check className="h-3.5 w-3.5 text-[var(--success-text)]" />
                    ) : (
                      <Magnet className="h-3.5 w-3.5" />
                    )}
                    <Copy className="h-3 w-3 opacity-70" />
                  </button>

                  <button
                    type="button"
                    disabled={!canDownload}
                    onClick={() => {
                      if (item.torrentUrl) {
                        void window.api.shell.openExternal(item.torrentUrl)
                      }
                    }}
                    title={canDownload ? '下载种子文件' : '该片源暂不提供种子文件下载'}
                    className="ui-btn-secondary flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[var(--r-sm)]"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    disabled={!canOpenPage}
                    onClick={() => {
                      if (item.pageUrl) {
                        void window.api.shell.openExternal(item.pageUrl)
                      }
                    }}
                    title={canOpenPage ? '在浏览器中查看发布页' : '该片源暂无发布页链接'}
                    className="ui-btn-secondary flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[var(--r-sm)]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
