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
import { ModalOverlay } from '@renderer/components/ModalOverlay'
import { useAppStore } from '@renderer/stores/useAppStore'
import { formatUserError } from '@shared/utils/error-message'
import type { AnimeResolvedSource } from '@shared/types'

interface SubscriptionModalProps {
  onClose: () => void
}

const EXAMPLE_RULE_JSON = JSON.stringify(
  {
    name: '示例在线片源',
    sources: [
      {
        id: 'example-source-1',
        name: '示例线路 1',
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
      pushToast('已添加在线片源订阅', 'success')
    } catch (err) {
      pushToast(formatUserError(err, '添加片源失败，请检查链接或格式'), 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const handleRefresh = async (subId: string) => {
    setRefreshingId(subId)
    try {
      await window.api.anime.refreshSubscription(subId)
      invalidate()
      pushToast('片源已更新，你的开关与路线优先级已保留', 'success')
    } catch (err) {
      pushToast(formatUserError(err, '更新片源失败，请检查网络连接'), 'error')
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
    pushToast('已移除该片源订阅', 'info')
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
    <ModalOverlay onClose={onClose} closeDisabled={submitting}>
      <div className="kohaku-modal flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden">
        {/* 头部 */}
        <div className="flex items-start justify-between gap-4 border-b border-[var(--glass-border)] px-6 py-5">
          <div>
            <h2 className="text-[length:var(--fs-h2)] leading-snug font-semibold text-[var(--text-primary)]">
              自定义在线片源
            </h2>
            <p className="mt-1 text-[length:var(--fs-label)] text-[var(--text-muted)]">
              添加在线片源链接或本地片源配置；点击更新时会自动保留你的启用开关与路线优先级
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[var(--r-sm)] text-[var(--text-muted)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            title="关闭"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* 添加片源表单 */}
          <div className="rounded-[var(--r-md)] bg-[var(--surface-subtle)] p-4">
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setMode('url')}
                  className={`cursor-pointer rounded-[var(--r-sm)] px-3.5 py-1.5 text-[length:var(--fs-label)] font-medium transition ${
                    mode === 'url' ? 'accent-pill' : 'ui-btn-secondary'
                  }`}
                >
                  在线订阅链接
                </button>
                <button
                  type="button"
                  onClick={() => setMode('json')}
                  className={`cursor-pointer rounded-[var(--r-sm)] px-3.5 py-1.5 text-[length:var(--fs-label)] font-medium transition ${
                    mode === 'json' ? 'accent-pill' : 'ui-btn-secondary'
                  }`}
                >
                  导入片源配置
                </button>
              </div>

              {mode === 'json' && (
                <button
                  type="button"
                  onClick={() => setRawJson(EXAMPLE_RULE_JSON)}
                  className="flex cursor-pointer items-center gap-1 text-[length:var(--fs-label)] font-medium text-[var(--accent-text)] hover:underline"
                >
                  <FileCode2 className="h-3.5 w-3.5" />
                  填入示例模板
                </button>
              )}
            </div>

            <div className="space-y-3">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="片源名称（选填，留空将自动命名）"
                className="ui-input w-full px-3.5 py-2 text-sm"
              />

              {mode === 'url' ? (
                <input
                  type="text"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="粘贴在线片源订阅地址（https://...）"
                  className="ui-input w-full px-3.5 py-2 text-sm"
                />
              ) : (
                <textarea
                  rows={6}
                  value={rawJson}
                  onChange={(e) => setRawJson(e.target.value)}
                  placeholder="在此粘贴片源配置文本"
                  className="ui-input w-full p-3.5 font-mono text-xs"
                />
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleAdd()}
                  className="accent-btn flex cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-4 py-2 text-[length:var(--fs-label)]"
                >
                  {submitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  添加片源
                </button>
              </div>
            </div>
          </div>

          {/* 已有片源订阅列表 */}
          <div className="space-y-3">
            <h3 className="text-[length:var(--fs-label)] font-semibold text-[var(--text-muted)]">
              已添加的片源 ({subscriptions.length})
            </h3>

            {isLoading ? (
              <div className="py-8 text-center text-sm text-[var(--text-muted)]">
                加载中...
              </div>
            ) : subscriptions.length === 0 ? (
              <div className="rounded-[var(--r-md)] bg-[var(--surface-subtle)] p-8 text-center text-sm text-[var(--text-muted)]">
                还没有添加自定义在线片源。平时可直接使用内置字幕组片源，需要扩展站点时再从上方添加。
              </div>
            ) : (
              subscriptions.map((sub) => (
                <div
                  key={sub.id}
                  className="rounded-[var(--r-md)] bg-[var(--surface-subtle)] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                          {sub.name}
                        </span>
                        <span className="rounded-[var(--r-sm)] bg-[var(--surface-chip)] px-2 py-0.5 text-xs text-[var(--text-secondary)]">
                          {sub.sourceCount} 条线路
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs text-[var(--text-muted)]">
                        {sub.url.startsWith('local://') ? '本地导入配置' : sub.url} · 更新于{' '}
                        {new Date(sub.updatedAt).toLocaleString()}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="flex cursor-pointer items-center gap-1.5 text-[length:var(--fs-label)] text-[var(--text-secondary)]">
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
                          className="ui-btn-secondary flex cursor-pointer items-center gap-1 rounded-[var(--r-sm)] px-3 py-1.5 text-[length:var(--fs-label)] disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`h-3 w-3 ${refreshingId === sub.id ? 'animate-spin' : ''}`}
                          />
                          更新片源
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleDeleteSub(sub.id)}
                        className="cursor-pointer rounded-[var(--r-sm)] p-2 text-[var(--danger-text)] transition hover:bg-[var(--danger-bg)]"
                        title="移除片源"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* 子线路独立开关与优先级 */}
                  {sub.sources.length > 0 && (
                    <div className="mt-3.5 grid grid-cols-1 gap-2 border-t border-[var(--glass-border)] pt-3.5 sm:grid-cols-2">
                      {sub.sources.map((src) => (
                        <div
                          key={src.rule.id}
                          className="flex items-center justify-between gap-2 rounded-[var(--r-sm)] bg-[var(--surface-input)] px-3 py-2 text-[length:var(--fs-label)]"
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

                          <div className="flex shrink-0 items-center gap-1.5">
                            <span className="text-xs text-[var(--text-muted)]">
                              优先级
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
                              className="ui-input w-14 px-2 py-1 text-center text-xs"
                              title="数字越小越靠前展示"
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
    </ModalOverlay>
  )
}
