import { useEffect, useMemo, useState } from 'react'
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Filter,
  Loader2,
  Magnet,
  Play,
  RefreshCw,
  Search
} from 'lucide-react'
import { useAppStore } from '@renderer/stores/useAppStore'
import { usePlayerStore } from '@renderer/stores/usePlayerStore'
import type {
  AnimeWatchHistoryRecord,
  BgmAnimeSubject,
  BgmEpisode,
  BtResourceItem,
  BtSourceId
} from '@shared/types'

interface BtSourcePanelProps {
  subject: BgmAnimeSubject
  selectedEp: BgmEpisode | null
  historyByEp: Map<number, AnimeWatchHistoryRecord>
  onCloseDrawer: () => void
}

const ALL_BT_SOURCES: Array<{ id: BtSourceId; label: string }> = [
  { id: 'mikan', label: '蜜柑计划' },
  { id: 'dmhy', label: '动漫花园' },
  { id: 'acgrip', label: 'ACG.RIP' },
  { id: 'nyaa', label: 'Nyaa' }
]

export function BtSourcePanel({
  subject,
  selectedEp,
  historyByEp,
  onCloseDrawer
}: BtSourcePanelProps) {
  const pushToast = useAppStore((s) => s.pushToast)
  const openInPlayer = usePlayerStore((s) => s.openInPlayer)

  const [queryText, setQueryText] = useState(subject.nameCn || subject.name)
  const [enabledSources, setEnabledSources] = useState<BtSourceId[]>([
    'mikan',
    'dmhy',
    'acgrip',
    'nyaa'
  ])
  const [searching, setSearching] = useState(false)
  const [hasSearched, setHasSearched] = useState(false)
  const [items, setItems] = useState<BtResourceItem[]>([])
  const [errors, setErrors] = useState<string[]>([])

  // 多维筛选状态
  const [onlyCurrentEp, setOnlyCurrentEp] = useState(true)
  const [selectedSubgroup, setSelectedSubgroup] = useState<string>('ALL')
  const [selectedResolution, setSelectedResolution] = useState<string>('ALL')
  const [selectedLang, setSelectedLang] = useState<string>('ALL')

  const [startingId, setStartingId] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const runSearch = async (kw: string, sources: BtSourceId[]) => {
    const trimmed = kw.trim()
    if (!trimmed || sources.length === 0) return
    setSearching(true)
    setErrors([])
    try {
      const res = await window.api.anime.searchBtResources({
        keyword: trimmed,
        altKeyword: subject.name && subject.name !== trimmed ? subject.name : undefined,
        episodeSort: selectedEp?.type === 0 ? selectedEp.sort : null,
        sources
      })
      setItems(res.items)
      setErrors(res.errors.map((e) => `${e.sourceName}: ${e.message}`))
      setHasSearched(true)
      setSelectedSubgroup('ALL')
      setSelectedResolution('ALL')
      setSelectedLang('ALL')
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '检索公开字幕组源失败', 'error')
    } finally {
      setSearching(false)
    }
  }

  // 打开番剧详情时自动聚合搜索一次
  useEffect(() => {
    const defaultKw = subject.nameCn || subject.name
    setQueryText(defaultKw)
    void runSearch(defaultKw, ['mikan', 'dmhy', 'acgrip', 'nyaa'])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject.id])

  const toggleSource = (id: BtSourceId) => {
    setEnabledSources((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((x) => x !== id) : prev
      }
      return [...prev, id]
    })
  }

  // 动态提取筛选项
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

  const targetEpSort = selectedEp?.type === 0 ? selectedEp.sort : null

  const epMatchedCount = useMemo(() => {
    if (targetEpSort === null) return 0
    return items.filter((it) => it.episodeSort === targetEpSort || it.isCollection).length
  }, [items, targetEpSort])

  const filteredItems = useMemo(() => {
    return items.filter((it) => {
      if (onlyCurrentEp && targetEpSort !== null && epMatchedCount > 0) {
        if (it.episodeSort !== targetEpSort && !it.isCollection) return false
      }
      if (selectedSubgroup !== 'ALL' && it.subgroup !== selectedSubgroup) return false
      if (selectedResolution !== 'ALL' && it.resolution !== selectedResolution) return false
      if (selectedLang !== 'ALL' && it.subtitleLang !== selectedLang) return false
      return true
    })
  }, [
    items,
    onlyCurrentEp,
    targetEpSort,
    epMatchedCount,
    selectedSubgroup,
    selectedResolution,
    selectedLang
  ])

  const handleStartStream = async (item: BtResourceItem) => {
    // 优先用 .torrent 直链（秒拿元数据），其次磁力链接
    const targetUrl = item.torrentUrl || item.magnetUrl
    if (!targetUrl) {
      pushToast('该条目缺少可用的种子或磁力链接', 'error')
      return
    }

    setStartingId(item.id)
    try {
      const result = await window.api.anime.startBtStream({
        magnetOrTorrentUrl: targetUrl,
        title: item.title,
        preferredEpisodeSort: targetEpSort ?? item.episodeSort ?? null
      })

      const savedHistory = selectedEp ? historyByEp.get(selectedEp.id) : undefined
      const title = subject.nameCn || subject.name
      const epTitle = selectedEp
        ? `第 ${selectedEp.sort} 话 ${selectedEp.nameCn || ''}`.trim()
        : item.episodeSort !== null
          ? `第 ${item.episodeSort} 话`
          : result.fileName

      openInPlayer({
        title,
        episodeTitle: epTitle,
        url: result.streamUrl,
        isHls: false,
        bangumiSubjectId: subject.id,
        episodeId: selectedEp?.id,
        episodeSort: selectedEp?.sort ?? item.episodeSort ?? undefined,
        sourceId: `bt:${item.sourceId}`,
        channelName: item.subgroup ?? item.sourceName,
        startPositionSec: savedHistory?.positionSec ?? 0,
        btSessionId: result.sessionId,
        btMagnetUrl: result.magnetUrl ?? item.magnetUrl,
        btCacheDir: result.cacheDir,
        btFileName: result.fileName
      })

      pushToast(`已建立 BT 边下边播流：${result.fileName}`, 'success')
      onCloseDrawer()
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '启动 BT 边下边播失败', 'error')
    } finally {
      setStartingId(null)
    }
  }

  const handleCopyMagnet = async (item: BtResourceItem) => {
    const text = item.magnetUrl || item.torrentUrl
    if (!text) {
      pushToast('没有可复制的磁力或种子链接', 'error')
      return
    }
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(item.id)
      pushToast(
        item.magnetUrl ? '已复制磁力链接到剪贴板' : '已复制种子链接到剪贴板',
        'success'
      )
      setTimeout(() => {
        setCopiedId((cur) => (cur === item.id ? null : cur))
      }, 1800)
    } catch {
      pushToast('写入剪贴板失败', 'error')
    }
  }

  return (
    <div className="space-y-3">
      {/* 搜索栏与公开源开关 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {ALL_BT_SOURCES.map((src) => {
            const active = enabledSources.includes(src.id)
            return (
              <button
                key={src.id}
                type="button"
                onClick={() => toggleSource(src.id)}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                  active
                    ? 'bg-[var(--accent-color)] text-white'
                    : 'bg-white/5 text-[var(--text-muted)] hover:bg-white/10'
                }`}
              >
                {src.label}
              </button>
            )
          })}
        </div>

        <button
          type="button"
          disabled={searching}
          onClick={() => void runSearch(queryText, enabledSources)}
          className="flex items-center gap-1 rounded-md border border-[var(--glass-border)] bg-white/5 px-2.5 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-white/10 disabled:opacity-50"
        >
          <RefreshCw className={`h-3 w-3 ${searching ? 'animate-spin' : ''}`} />
          刷新源
        </button>
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          value={queryText}
          onChange={(e) => setQueryText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void runSearch(queryText, enabledSources)
          }}
          placeholder="输入番剧名搜索 Mikan / DMHY / ACG.RIP / Nyaa..."
          className="flex-1 rounded-lg border border-[var(--glass-border)] bg-black/30 px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-color)]"
        />
        <button
          type="button"
          disabled={searching}
          onClick={() => void runSearch(queryText, enabledSources)}
          className="flex items-center gap-1.5 rounded-lg bg-[var(--accent-color)] px-4 py-2 text-xs font-medium text-white hover:brightness-110 disabled:opacity-50"
        >
          {searching ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Search className="h-3.5 w-3.5" />
          )}
          搜索字幕组源
        </button>
      </div>

      {/* 多维筛选条 */}
      {items.length > 0 && (
        <div className="space-y-2 rounded-lg border border-[var(--glass-border)] bg-black/20 p-2.5">
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="flex items-center gap-1 text-[var(--text-muted)]">
              <Filter className="h-3 w-3" />
              筛选:
            </span>

            {targetEpSort !== null && (
              <button
                type="button"
                onClick={() => setOnlyCurrentEp((v) => !v)}
                className={`rounded-md px-2 py-0.5 transition ${
                  onlyCurrentEp && epMatchedCount > 0
                    ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                    : 'bg-white/5 text-[var(--text-secondary)] hover:bg-white/10'
                }`}
              >
                {epMatchedCount > 0
                  ? `仅看第 ${targetEpSort} 话/合集 (${epMatchedCount})`
                  : `第 ${targetEpSort} 话暂无精确匹配，显示全部`}
              </button>
            )}

            {resolutions.length > 0 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSelectedResolution('ALL')}
                  className={`rounded px-1.5 py-0.5 ${
                    selectedResolution === 'ALL'
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-color)]'
                      : 'text-[var(--text-muted)] hover:bg-white/5'
                  }`}
                >
                  全部画质
                </button>
                {resolutions.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setSelectedResolution(r)}
                    className={`rounded px-1.5 py-0.5 ${
                      selectedResolution === r
                        ? 'bg-[var(--accent-color)] text-white'
                        : 'bg-white/5 text-[var(--text-secondary)] hover:bg-white/10'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            )}

            {languages.length > 0 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSelectedLang('ALL')}
                  className={`rounded px-1.5 py-0.5 ${
                    selectedLang === 'ALL'
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-color)]'
                      : 'text-[var(--text-muted)] hover:bg-white/5'
                  }`}
                >
                  全部字幕
                </button>
                {languages.map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setSelectedLang(lang)}
                    className={`rounded px-1.5 py-0.5 ${
                      selectedLang === lang
                        ? 'bg-[var(--accent-color)] text-white'
                        : 'bg-white/5 text-[var(--text-secondary)] hover:bg-white/10'
                    }`}
                  >
                    {lang}
                  </button>
                ))}
              </div>
            )}
          </div>

          {subgroups.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 text-[11px]">
              <span className="mr-1 text-[var(--text-muted)]">字幕组:</span>
              <button
                type="button"
                onClick={() => setSelectedSubgroup('ALL')}
                className={`rounded px-2 py-0.5 ${
                  selectedSubgroup === 'ALL'
                    ? 'bg-[var(--accent-color)] text-white'
                    : 'bg-white/5 text-[var(--text-secondary)] hover:bg-white/10'
                }`}
              >
                全部 ({items.length})
              </button>
              {subgroups.map((sg) => (
                <button
                  key={sg}
                  type="button"
                  onClick={() => setSelectedSubgroup(sg)}
                  className={`rounded px-2 py-0.5 ${
                    selectedSubgroup === sg
                      ? 'bg-[var(--accent-color)] text-white'
                      : 'bg-white/5 text-[var(--text-secondary)] hover:bg-white/10'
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
        <div className="space-y-0.5 rounded-lg bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
          <div>部分数据源暂不可达（如网络受限可在设置中配置代理）：</div>
          {errors.map((err, i) => (
            <div key={i} className="opacity-85">
              · {err}
            </div>
          ))}
        </div>
      )}

      {searching && items.length === 0 && (
        <div className="flex items-center justify-center gap-2 py-10 text-xs text-[var(--text-muted)]">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-color)]" />
          正在并行检索蜜柑计划 / 动漫花园 / ACG.RIP / Nyaa...
        </div>
      )}

      {!searching && hasSearched && filteredItems.length === 0 && (
        <div className="rounded-lg border border-dashed border-[var(--glass-border)] py-8 text-center text-xs text-[var(--text-muted)]">
          未找到符合当前筛选条件的字幕组资源，可尝试简化搜索关键词或关闭集数筛选。
        </div>
      )}

      {/* 资源结果列表 */}
      {filteredItems.length > 0 && (
        <div className="max-h-[380px] space-y-2 overflow-y-auto pr-1">
          {filteredItems.slice(0, 50).map((item) => {
            const isStarting = startingId === item.id
            const isCopied = copiedId === item.id

            return (
              <div
                key={item.id}
                className="flex flex-col gap-2 rounded-lg border border-[var(--glass-border)] bg-black/25 p-3 transition hover:border-[var(--accent-color)]/60 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className="rounded bg-white/10 px-1.5 py-0.5 font-medium text-[var(--text-secondary)]">
                      {item.sourceName}
                    </span>
                    {item.subgroup && (
                      <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-medium text-[var(--accent-color)]">
                        {item.subgroup}
                      </span>
                    )}
                    {item.episodeSort !== null && (
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-medium text-emerald-300">
                        第 {item.episodeSort} 话
                      </span>
                    )}
                    {item.isCollection && (
                      <span className="rounded bg-sky-500/20 px-1.5 py-0.5 font-medium text-sky-300">
                        合集
                      </span>
                    )}
                    {item.resolution && (
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[var(--text-primary)]">
                        {item.resolution}
                      </span>
                    )}
                    {item.subtitleLang && (
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[var(--text-secondary)]">
                        {item.subtitleLang}
                      </span>
                    )}
                    {item.formatHint === 'mp4' && (
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">
                        MP4 · 内置推荐
                      </span>
                    )}
                    {item.formatHint === 'mkv' && (
                      <span className="rounded bg-purple-500/15 px-1.5 py-0.5 text-purple-300">
                        MKV
                      </span>
                    )}
                    {item.sizeText && (
                      <span className="text-[var(--text-muted)]">{item.sizeText}</span>
                    )}
                    {item.seeders !== null && (
                      <span className="text-emerald-300">做种 {item.seeders}</span>
                    )}
                  </div>

                  <div
                    className="line-clamp-2 text-xs font-medium text-[var(--text-primary)]"
                    title={item.title}
                  >
                    {item.title}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={Boolean(startingId)}
                    onClick={() => void handleStartStream(item)}
                    className="flex items-center gap-1.5 rounded-lg bg-[var(--accent-color)] px-3 py-1.5 text-xs font-medium text-white hover:brightness-110 disabled:opacity-50"
                  >
                    {isStarting ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        解析中...
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" />
                        边下边播
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopyMagnet(item)}
                    title={item.magnetUrl ? '复制磁力链接' : '复制种子链接'}
                    className="flex items-center gap-1 rounded-lg border border-[var(--glass-border)] bg-white/5 px-2 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-white/10 hover:text-[var(--text-primary)]"
                  >
                    {isCopied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Magnet className="h-3.5 w-3.5" />
                    )}
                    <Copy className="h-3 w-3 opacity-70" />
                  </button>

                  <button
                    type="button"
                    disabled={!item.torrentUrl}
                    onClick={() => {
                      if (item.torrentUrl) {
                        void window.api.shell.openExternal(item.torrentUrl)
                      }
                    }}
                    title={
                      item.torrentUrl
                        ? '下载 .torrent 种子文件'
                        : '该源未提供 .torrent 文件下载（请复制磁力链接）'
                    }
                    className={`rounded-lg border border-[var(--glass-border)] bg-white/5 p-1.5 transition ${
                      item.torrentUrl
                        ? 'text-[var(--text-secondary)] hover:bg-white/10 hover:text-[var(--text-primary)] cursor-pointer'
                        : 'cursor-not-allowed text-[var(--text-muted)] opacity-35'
                    }`}
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    disabled={!item.pageUrl}
                    onClick={() => {
                      if (item.pageUrl) {
                        void window.api.shell.openExternal(item.pageUrl)
                      }
                    }}
                    title={item.pageUrl ? '在浏览器打开发布页' : '该源未提供发布页链接'}
                    className={`rounded-lg border border-[var(--glass-border)] bg-white/5 p-1.5 transition ${
                      item.pageUrl
                        ? 'text-[var(--text-secondary)] hover:bg-white/10 hover:text-[var(--text-primary)] cursor-pointer'
                        : 'cursor-not-allowed text-[var(--text-muted)] opacity-35'
                    }`}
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
