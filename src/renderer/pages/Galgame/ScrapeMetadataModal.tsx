import { useEffect, useState } from 'react'
import {
  Check,
  ExternalLink,
  EyeOff,
  Loader2,
  Search,
  X
} from 'lucide-react'
import type {
  ApplyMetadataInput,
  GameRecord,
  MetadataCandidate,
  MetadataSource
} from '@shared/types'
import { AmberIcon } from '@renderer/components/AmberIcon'
import { cn } from '@renderer/lib/cn'
import { useAppStore } from '@renderer/stores/useAppStore'
import { METADATA_SOURCE_LABELS } from './utils'

interface ScrapeMetadataModalProps {
  game: GameRecord | null
  onClose: () => void
  onApplied: (updated: GameRecord) => void
}

interface MergeDraft {
  title: string
  originalTitle: string
  aliases: string[]
  developer: string
  releaseDate: string
  description: string
  tags: string[]
  coverRemoteUrl: string | null
  isNsfw: boolean
  bangumiId: number | null
  vndbId: string | null
  ymgalId: number | null
}

const ALL_SOURCES: MetadataSource[] = ['vndb', 'bangumi', 'ymgal']

export function ScrapeMetadataModal({
  game,
  onClose,
  onApplied
}: ScrapeMetadataModalProps) {
  const pushToast = useAppStore((s) => s.pushToast)
  const nsfwSafeMode = useAppStore((s) => s.general.nsfwSafeMode)

  const [keyword, setKeyword] = useState('')
  const [enabledSources, setEnabledSources] = useState<MetadataSource[]>(ALL_SOURCES)
  const [searching, setSearching] = useState(false)
  const [applying, setApplying] = useState(false)
  const [candidates, setCandidates] = useState<MetadataCandidate[]>([])
  const [errors, setErrors] = useState<Partial<Record<MetadataSource, string>>>({})
  const [selectedCandidate, setSelectedCandidate] = useState<MetadataCandidate | null>(null)
  const [draft, setDraft] = useState<MergeDraft | null>(null)

  useEffect(() => {
    if (!game) return
    setKeyword(game.title)
    setCandidates([])
    setErrors({})
    setSelectedCandidate(null)
    setDraft({
      title: game.title,
      originalTitle: game.originalTitle ?? '',
      aliases: game.aliases,
      developer: game.developer ?? '',
      releaseDate: game.releaseDate ?? '',
      description: game.description ?? '',
      tags: game.tags,
      coverRemoteUrl: null,
      isNsfw: game.isNsfw,
      bangumiId: game.bangumiId,
      vndbId: game.vndbId,
      ymgalId: game.ymgalId
    })
  }, [game])

  if (!game || !draft) return null

  const toggleSource = (src: MetadataSource) => {
    setEnabledSources((prev) =>
      prev.includes(src)
        ? prev.length > 1
          ? prev.filter((s) => s !== src)
          : prev
        : [...prev, src]
    )
  }

  const handleSearch = async () => {
    if (!keyword.trim()) return
    setSearching(true)
    setErrors({})
    try {
      const res = await window.api.galgame.scrapeSearch(keyword.trim(), enabledSources)
      setCandidates(res.candidates)
      setErrors(res.errors)
      if (res.candidates.length > 0) {
        setSelectedCandidate(res.candidates[0])
      } else {
        setSelectedCandidate(null)
        pushToast('未检索到匹配条目，可尝试更换原名或关键词', 'info')
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '元数据检索失败', 'error')
    } finally {
      setSearching(false)
    }
  }

  const applyCandidateAll = (c: MetadataCandidate) => {
    setDraft((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        title: c.title || prev.title,
        originalTitle: c.originalTitle ?? prev.originalTitle,
        aliases: Array.from(new Set([...prev.aliases, ...c.aliases])).slice(0, 12),
        developer: c.developer ?? prev.developer,
        releaseDate: c.releaseDate ?? prev.releaseDate,
        description: c.description ?? prev.description,
        tags: c.tags.length > 0 ? Array.from(new Set([...c.tags, ...prev.tags])).slice(0, 18) : prev.tags,
        coverRemoteUrl: c.coverUrl ?? prev.coverRemoteUrl,
        isNsfw: c.isNsfw,
        bangumiId: c.source === 'bangumi' ? Number(c.sourceId) || prev.bangumiId : prev.bangumiId,
        vndbId: c.source === 'vndb' ? c.sourceId : prev.vndbId,
        ymgalId: c.source === 'ymgal' ? Number(c.sourceId) || prev.ymgalId : prev.ymgalId
      }
    })
    pushToast(`已将 ${METADATA_SOURCE_LABELS[c.source]} 全部字段填入合并预览`, 'success')
  }

  const pickField = (
    c: MetadataCandidate,
    field: 'title' | 'developer' | 'releaseDate' | 'description' | 'tags' | 'cover'
  ) => {
    setDraft((prev) => {
      if (!prev) return prev
      const next = {
        ...prev,
        bangumiId: c.source === 'bangumi' ? Number(c.sourceId) || prev.bangumiId : prev.bangumiId,
        vndbId: c.source === 'vndb' ? c.sourceId : prev.vndbId,
        ymgalId: c.source === 'ymgal' ? Number(c.sourceId) || prev.ymgalId : prev.ymgalId
      }
      if (field === 'title') {
        next.title = c.title
        if (c.originalTitle) next.originalTitle = c.originalTitle
      } else if (field === 'developer' && c.developer) {
        next.developer = c.developer
      } else if (field === 'releaseDate' && c.releaseDate) {
        next.releaseDate = c.releaseDate
      } else if (field === 'description' && c.description) {
        next.description = c.description
      } else if (field === 'tags' && c.tags.length > 0) {
        next.tags = Array.from(new Set([...prev.tags, ...c.tags])).slice(0, 18)
      } else if (field === 'cover' && c.coverUrl) {
        next.coverRemoteUrl = c.coverUrl
      }
      return next
    })
  }

  const handleApply = async () => {
    setApplying(true)
    try {
      const payload: ApplyMetadataInput = {
        gameId: game.id,
        title: draft.title.trim() || game.title,
        originalTitle: draft.originalTitle.trim() || null,
        aliases: draft.aliases,
        developer: draft.developer.trim() || null,
        releaseDate: draft.releaseDate.trim() || null,
        description: draft.description.trim() || null,
        tags: draft.tags,
        coverRemoteUrl: draft.coverRemoteUrl,
        isNsfw: draft.isNsfw,
        bangumiId: draft.bangumiId,
        vndbId: draft.vndbId,
        ymgalId: draft.ymgalId
      }
      const updated = await window.api.galgame.applyMetadata(payload)
      pushToast('元数据已合并保存，封面已缓存至本地', 'success')
      onApplied(updated)
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '应用元数据失败', 'error')
    } finally {
      setApplying(false)
    }
  }

  return (
    <div className="fixed inset-y-0 right-0 left-[var(--sidebar-width,228px)] z-50 flex items-center justify-center bg-black/60 p-6 backdrop-blur-sm transition-[left] duration-200">
      <div className="glass-surface flex h-[86vh] w-full max-w-5xl flex-col overflow-hidden shadow-2xl">
        {/* 顶栏 */}
        <div className="flex items-center justify-between border-b border-[var(--glass-border)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <AmberIcon className="h-4 w-4 text-[var(--accent-color)]" />
            <h2 className="text-base font-semibold">多源元数据搜索与字段合并</h2>
            <span className="text-xs text-[var(--text-muted)]">· {game.title}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-white/10 hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 搜索条 */}
        <div className="flex flex-wrap items-center gap-3 border-b border-[var(--glass-border)] px-5 py-3">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSearch()
              }}
              placeholder="输入中文名、日文原名或英文名进行并发检索..."
              className="w-full rounded-lg border border-[var(--glass-border)] bg-black/20 py-2 pl-9 pr-3 text-sm outline-none focus:border-[var(--accent-color)]"
            />
          </div>

          <div className="flex items-center gap-1.5">
            {ALL_SOURCES.map((src) => {
              const active = enabledSources.includes(src)
              return (
                <button
                  key={src}
                  type="button"
                  onClick={() => toggleSource(src)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'bg-[var(--accent-color)] text-white'
                      : 'border border-[var(--glass-border)] bg-white/5 text-[var(--text-muted)]'
                  }`}
                >
                  {METADATA_SOURCE_LABELS[src]}
                </button>
              )
            })}
          </div>

          <button
            type="button"
            disabled={searching}
            onClick={() => void handleSearch()}
            className="flex items-center gap-1.5 rounded-lg bg-[var(--accent-color)] px-4 py-2 text-xs font-medium text-white transition hover:brightness-110 disabled:opacity-50"
          >
            {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
            {searching ? '检索中...' : '并发检索'}
          </button>
        </div>

        {/* 错误提示条 */}
        {Object.keys(errors).length > 0 && (
          <div className="flex flex-wrap gap-2 border-b border-[var(--glass-border)] bg-amber-500/10 px-5 py-2 text-xs text-amber-300">
            {(Object.entries(errors) as Array<[MetadataSource, string]>).map(([src, msg]) => (
              <span key={src}>
                [{METADATA_SOURCE_LABELS[src]}] {msg}
              </span>
            ))}
          </div>
        )}

        {/* 主体双栏：左侧候选结果 + 右侧字段合并工作台 */}
        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-[var(--glass-border)] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
          {/* 左栏：候选列表 */}
          <div className="flex min-h-0 flex-col lg:col-span-6">
            <div className="border-b border-[var(--glass-border)] px-4 py-2 text-xs text-[var(--text-muted)]">
              候选条目（{candidates.length}）— 可从不同源按字段组合选取
            </div>
            <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
              {candidates.length === 0 ? (
                <div className="flex h-48 items-center justify-center text-xs text-[var(--text-muted)]">
                  点击上方「并发检索」查询 VNDB / Bangumi / YMGal
                </div>
              ) : (
                candidates.map((c) => {
                  const isSelected =
                    selectedCandidate?.source === c.source &&
                    selectedCandidate?.sourceId === c.sourceId
                  const masked = nsfwSafeMode && c.isNsfw
                  return (
                    <div
                      key={`${c.source}-${c.sourceId}`}
                      onClick={() => setSelectedCandidate(c)}
                      className={cn(
                        'glass-subtle cursor-pointer p-3 transition',
                        isSelected && 'border-[var(--accent-color)] ring-1 ring-[var(--accent-color)]'
                      )}
                    >
                      <div className="flex gap-3">
                        <div className="relative h-20 w-16 shrink-0 overflow-hidden rounded-md bg-black/30">
                          {c.coverUrl ? (
                            <img
                              src={c.coverUrl}
                              alt={c.title}
                              className={cn(
                                'h-full w-full object-cover',
                                masked && 'scale-110 blur-md'
                              )}
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center text-[10px] text-[var(--text-muted)]">
                              无封面
                            </div>
                          )}
                          {masked && (
                            <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                              <EyeOff className="h-3.5 w-3.5 text-white" />
                            </div>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="accent-pill rounded px-1.5 py-0.5 text-[10px] font-semibold">
                              {METADATA_SOURCE_LABELS[c.source]}
                            </span>
                            <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                              {c.score !== null && <span>★ {c.score}</span>}
                              {c.releaseDate && <span>{c.releaseDate}</span>}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  void window.api.shell.openExternal(c.sourceUrl)
                                }}
                                className="hover:text-[var(--accent-color)]"
                                title="在浏览器打开条目页"
                              >
                                <ExternalLink className="h-3 w-3" />
                              </button>
                            </div>
                          </div>

                          <div className="mt-1 truncate text-sm font-medium">{c.title}</div>
                          {c.originalTitle && (
                            <div className="truncate text-[11px] text-[var(--text-muted)]">
                              {c.originalTitle}
                            </div>
                          )}
                          {c.developer && (
                            <div className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
                              开发商：{c.developer}
                            </div>
                          )}

                          {/* 按字段快捷采纳按钮 */}
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                applyCandidateAll(c)
                              }}
                              className="rounded bg-[var(--accent-color)] px-2 py-0.5 text-[11px] font-medium text-white hover:brightness-110"
                            >
                              全量填入
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                pickField(c, 'title')
                              }}
                              className="rounded bg-white/10 px-2 py-0.5 text-[11px] hover:bg-white/20"
                            >
                              用标题
                            </button>
                            {c.coverUrl && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  pickField(c, 'cover')
                                }}
                                className="rounded bg-white/10 px-2 py-0.5 text-[11px] hover:bg-white/20"
                              >
                                用封面
                              </button>
                            )}
                            {c.description && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  pickField(c, 'description')
                                }}
                                className="rounded bg-white/10 px-2 py-0.5 text-[11px] hover:bg-white/20"
                              >
                                用简介
                              </button>
                            )}
                            {c.developer && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  pickField(c, 'developer')
                                }}
                                className="rounded bg-white/10 px-2 py-0.5 text-[11px] hover:bg-white/20"
                              >
                                用开发商
                              </button>
                            )}
                            {c.tags.length > 0 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  pickField(c, 'tags')
                                }}
                                className="rounded bg-white/10 px-2 py-0.5 text-[11px] hover:bg-white/20"
                              >
                                合并标签
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </div>

          {/* 右栏：合并结果预览与编辑 */}
          <div className="flex min-h-0 flex-col lg:col-span-6">
            <div className="border-b border-[var(--glass-border)] px-4 py-2 text-xs text-[var(--text-muted)]">
              合并结果预览（可手动微调后保存）
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              <div className="flex gap-3">
                <div className="relative h-28 w-20 shrink-0 overflow-hidden rounded-lg border border-[var(--glass-border)] bg-black/25">
                  {draft.coverRemoteUrl || game.coverUrl ? (
                    <img
                      src={draft.coverRemoteUrl || game.coverUrl || ''}
                      alt="封面预览"
                      className={cn(
                        'h-full w-full object-cover',
                        nsfwSafeMode && draft.isNsfw && 'scale-110 blur-md'
                      )}
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-[11px] text-[var(--text-muted)]">
                      暂无封面
                    </div>
                  )}
                </div>

                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <input
                    type="text"
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    placeholder="主标题"
                    className="w-full rounded-lg border border-[var(--glass-border)] bg-black/20 px-2.5 py-1.5 text-sm font-medium outline-none focus:border-[var(--accent-color)]"
                  />
                  <input
                    type="text"
                    value={draft.originalTitle}
                    onChange={(e) => setDraft({ ...draft, originalTitle: e.target.value })}
                    placeholder="原名（日文/英文）"
                    className="w-full rounded-lg border border-[var(--glass-border)] bg-black/20 px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent-color)]"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={draft.developer}
                      onChange={(e) => setDraft({ ...draft, developer: e.target.value })}
                      placeholder="开发商 / 社团"
                      className="rounded-lg border border-[var(--glass-border)] bg-black/20 px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent-color)]"
                    />
                    <input
                      type="text"
                      value={draft.releaseDate}
                      onChange={(e) => setDraft({ ...draft, releaseDate: e.target.value })}
                      placeholder="发售日期 YYYY-MM-DD"
                      className="rounded-lg border border-[var(--glass-border)] bg-black/20 px-2.5 py-1.5 text-xs outline-none focus:border-[var(--accent-color)]"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs text-[var(--text-secondary)]">简介</label>
                <textarea
                  rows={5}
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  placeholder="游戏简介..."
                  className="w-full resize-none rounded-lg border border-[var(--glass-border)] bg-black/20 p-2.5 text-xs leading-relaxed outline-none focus:border-[var(--accent-color)]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                  标签（{draft.tags.length}）
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {draft.tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px]"
                    >
                      {tag}
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({ ...draft, tags: draft.tags.filter((t) => t !== tag) })
                        }
                        className="text-[var(--text-muted)] hover:text-white"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                  {draft.tags.length === 0 && (
                    <span className="text-xs text-[var(--text-muted)]">暂无标签</span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                <label className="flex cursor-pointer items-center gap-2 text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={draft.isNsfw}
                    onChange={(e) => setDraft({ ...draft, isNsfw: e.target.checked })}
                    className="accent-[var(--accent-color)]"
                  />
                  NSFW 条目
                </label>
                <div className="flex gap-2 text-[11px] text-[var(--text-muted)]">
                  {draft.vndbId && <span>VNDB: {draft.vndbId}</span>}
                  {draft.bangumiId && <span>BGM: {draft.bangumiId}</span>}
                  {draft.ymgalId && <span>YMGal: {draft.ymgalId}</span>}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 底部操作栏 */}
        <div className="flex items-center justify-end gap-2.5 border-t border-[var(--glass-border)] px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-4 py-2 text-xs text-[var(--text-secondary)] hover:bg-white/10"
          >
            取消
          </button>
          <button
            type="button"
            disabled={applying}
            onClick={() => void handleApply()}
            className="flex items-center gap-1.5 rounded-lg bg-[var(--accent-color)] px-4 py-2 text-xs font-medium text-white shadow transition hover:brightness-110 disabled:opacity-50"
          >
            {applying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            {applying ? '正在缓存封面并保存...' : '应用合并结果'}
          </button>
        </div>
      </div>
    </div>
  )
}
