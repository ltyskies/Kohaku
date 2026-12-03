import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  FileCode2,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  X
} from 'lucide-react'
import { useAppStore } from '@renderer/stores/useAppStore'
import type { AnimeResolvedSource } from '@shared/types'

interface SubscriptionModalProps {
  onClose: () => void
}

const EXAMPLE_RULE_JSON = JSON.stringify(
  {
    name: '示例规则合集',
    sources: [
      {
        id: 'example-source-1',
        name: '示例在线源',
        baseUrl: 'https://example.com',
        tier: 1,
        search: {
          urlTemplate: 'https://example.com/search?wd={keyword}',
          method: 'GET',
          itemSelector: '.search-list .item',
          titleSelector: 'a.title',
          urlSelector: 'a.title',
          urlAttr: 'href',
          coverSelector: 'img',
          coverAttr: 'src'
        },
        detail: {
          channelSelector: '.playlist',
          channelNameSelector: '.playlist-tabs .tab',
          episodeSelector: 'a.ep',
          episodeTitleSelector: '',
          episodeUrlAttr: 'href'
        },
        play: {
          mode: 'sniff'
        }
      }
    ]
  },
  null,
  2
)

export function SubscriptionModal({ onClose }: SubscriptionModalProps) {
  const queryClient = useQueryClient()
  const pushToast = useAppStore((s) => s.pushToast)

  const [mode, setMode] = useState<'url' | 'json'>('url')
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [rawJson, setRawJson] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [refreshingId, setRefreshingId] = useState<string | null>(null)

  const { data: subscriptions = [], isLoading } = useQuery({
    queryKey: ['anime', 'subscriptions'],
    queryFn: () => window.api.anime.listSubscriptions()
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['anime', 'subscriptions'] })
  }

  const handleAdd = async () => {
    setSubmitting(true)
    try {
      await window.api.anime.addSubscription({
        name: name.trim() || undefined,
        url: mode === 'url' ? url.trim() : `local://${Date.now()}`,
        rawJsonOverride: mode === 'json' ? rawJson.trim() : undefined
      })
      setName('')
      setUrl('')
      setRawJson('')
      invalidate()
      pushToast('已添加追番规则订阅', 'success')
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '添加订阅失败', 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const handleRefresh = async (subId: string) => {
    setRefreshingId(subId)
    try {
      await window.api.anime.refreshSubscription(subId)
      invalidate()
      pushToast('远端规则已热更新（本地数据源开关与 Tier 优先级已保留）', 'success')
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '刷新失败', 'error')
    } finally {
      setRefreshingId(null)
    }
  }

  const handleToggleSub = async (subId: string, enabled: boolean) => {
    await window.api.anime.toggleSubscription(subId, enabled)
    invalidate()
  }

  const handleDeleteSub = async (subId: string) => {
    await window.api.anime.deleteSubscription(subId)
    invalidate()
    pushToast('已移除规则订阅', 'info')
  }

  const handleUpdateSourcePref = async (
    src: AnimeResolvedSource,
    patch: { enabled?: boolean; customTier?: number | null }
  ) => {
    await window.api.anime.updateSourcePref({
      sourceId: src.rule.id,
      enabled: patch.enabled ?? src.enabled,
      customTier: patch.customTier !== undefined ? patch.customTier : src.customTier
    })
    invalidate()
  }

  return (
    <div className="fixed inset-y-0 right-0 left-[var(--sidebar-width,228px)] z-50 flex items-center justify-center bg-black/65 p-6 backdrop-blur-sm transition-[left] duration-200">
      <div className="kohaku-glass flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-[var(--radius-card)] border border-[var(--glass-border)] shadow-2xl">
        {/* 头部 */}
        <div className="flex items-center justify-between border-b border-[var(--glass-border)] px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              外部规则订阅与数据源管理
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              远端规则热更新仅覆盖规则定义，绝不覆盖你在本地调整的数据源开关与 Tier 优先级
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-white/10 hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* 添加订阅表单 */}
          <div className="rounded-xl border border-[var(--glass-border)] bg-black/20 p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setMode('url')}
                  className={`rounded-lg px-3 py-1 text-xs font-medium transition ${
                    mode === 'url'
                      ? 'bg-[var(--accent-color)] text-white'
                      : 'bg-white/5 text-[var(--text-secondary)] hover:bg-white/10'
                  }`}
                >
                  远端 JSON 订阅 URL
                </button>
                <button
                  type="button"
                  onClick={() => setMode('json')}
                  className={`rounded-lg px-3 py-1 text-xs font-medium transition ${
                    mode === 'json'
                      ? 'bg-[var(--accent-color)] text-white'
                      : 'bg-white/5 text-[var(--text-secondary)] hover:bg-white/10'
                  }`}
                >
                  粘贴本地规则 JSON
                </button>
              </div>

              {mode === 'json' && (
                <button
                  type="button"
                  onClick={() => setRawJson(EXAMPLE_RULE_JSON)}
                  className="flex items-center gap-1 text-xs text-[var(--accent-color)] hover:underline"
                >
                  <FileCode2 className="h-3.5 w-3.5" /> 填入示例模板
                </button>
              )}
            </div>

            <div className="space-y-2.5">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="订阅名称（可选，默认读取 JSON 内 name 或域名）"
                className="w-full rounded-lg border border-[var(--glass-border)] bg-black/30 px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-color)]"
              />

              {mode === 'url' ? (
                <input
                  type="text"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://.../anime-rules.json"
                  className="w-full rounded-lg border border-[var(--glass-border)] bg-black/30 px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-color)]"
                />
              ) : (
                <textarea
                  rows={6}
                  value={rawJson}
                  onChange={(e) => setRawJson(e.target.value)}
                  placeholder="粘贴符合 Kohaku 规则格式的 JSON 数组或 { name, sources: [...] }"
                  className="w-full rounded-lg border border-[var(--glass-border)] bg-black/30 p-3 font-mono text-[11px] text-[var(--text-primary)] outline-none focus:border-[var(--accent-color)]"
                />
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleAdd()}
                  className="flex items-center gap-1.5 rounded-lg bg-[var(--accent-color)] px-4 py-2 text-xs font-medium text-white transition hover:brightness-110 disabled:opacity-50"
                >
                  {submitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  添加规则订阅
                </button>
              </div>
            </div>
          </div>

          {/* 已有订阅列表 */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold tracking-wider text-[var(--text-muted)] uppercase">
              已配置订阅 ({subscriptions.length})
            </h3>

            {isLoading ? (
              <div className="py-6 text-center text-xs text-[var(--text-muted)]">
                加载中...
              </div>
            ) : subscriptions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--glass-border)] p-6 text-center text-xs text-[var(--text-muted)]">
                暂无外部规则订阅。你可以通过上方添加远端 JSON URL，或粘贴本地 JSON 规则。
              </div>
            ) : (
              subscriptions.map((sub) => (
                <div
                  key={sub.id}
                  className="rounded-xl border border-[var(--glass-border)] bg-black/15 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                          {sub.name}
                        </span>
                        <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                          {sub.sourceCount} 个源
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]">
                        {sub.url} · 更新于{' '}
                        {new Date(sub.updatedAt).toLocaleString()}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                        <input
                          type="checkbox"
                          checked={sub.enabled}
                          onChange={(e) =>
                            void handleToggleSub(sub.id, e.target.checked)
                          }
                          className="accent-[var(--accent-color)]"
                        />
                        启用
                      </label>

                      {/^https?:\/\//i.test(sub.url) && (
                        <button
                          type="button"
                          disabled={refreshingId === sub.id}
                          onClick={() => void handleRefresh(sub.id)}
                          className="flex items-center gap-1 rounded-lg border border-[var(--glass-border)] px-2.5 py-1 text-xs text-[var(--text-primary)] hover:border-[var(--accent-color)] disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`h-3 w-3 ${refreshingId === sub.id ? 'animate-spin' : ''}`}
                          />
                          热更新
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleDeleteSub(sub.id)}
                        className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/15"
                        title="删除订阅"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* 子数据源独立偏好 */}
                  {sub.sources.length > 0 && (
                    <div className="mt-3 grid grid-cols-1 gap-2 border-t border-[var(--glass-border)] pt-3 sm:grid-cols-2">
                      {sub.sources.map((src) => (
                        <div
                          key={src.rule.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-black/20 px-3 py-2 text-xs"
                        >
                          <label className="flex min-w-0 cursor-pointer items-center gap-2">
                            <input
                              type="checkbox"
                              checked={src.enabled}
                              onChange={(e) =>
                                void handleUpdateSourcePref(src, {
                                  enabled: e.target.checked
                                })
                              }
                              className="accent-[var(--accent-color)]"
                            />
                            <span className="truncate text-[var(--text-primary)]">
                              {src.rule.name}
                            </span>
                          </label>

                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] text-[var(--text-muted)]">
                              Tier
                            </span>
                            <input
                              type="number"
                              min={0}
                              max={99}
                              value={src.effectiveTier}
                              onChange={(e) => {
                                const val = Number.parseInt(e.target.value, 10)
                                void handleUpdateSourcePref(src, {
                                  customTier: Number.isNaN(val) ? null : val
                                })
                              }}
                              className="w-12 rounded border border-[var(--glass-border)] bg-black/35 px-1.5 py-0.5 text-center text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-color)]"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
