import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  FolderOpen,
  Library,
  Loader2,
  RotateCcw,
  ShieldBan,
  SlidersHorizontal,
  Trash2
} from 'lucide-react'
import {
  DEFAULT_DANMAKU_APPEARANCE,
  type DanmakuCacheStats,
  type DanmakuChineseConvert
} from '@shared/types'
import { GlassCard } from '@renderer/components/GlassCard'
import { useAppStore } from '@renderer/stores/useAppStore'
import { formatUserError } from '@shared/utils/error-message'

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB'
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

const CONVERT_OPTIONS: Array<{ value: DanmakuChineseConvert; label: string }> = [
  { value: 'simplified', label: '转为简体中文' },
  { value: 'traditional', label: '转为繁体中文' },
  { value: 'none', label: '保持原样' }
]

export function DanmakuSettingsTab() {
  const danmaku = useAppStore((s) => s.danmaku)
  const updateDanmaku = useAppStore((s) => s.updateDanmaku)
  const pushToast = useAppStore((s) => s.pushToast)

  const [apiUrlDraft, setApiUrlDraft] = useState(danmaku.customApiBaseUrl)
  const [cacheStats, setCacheStats] = useState<DanmakuCacheStats | null>(null)
  const [clearingCache, setClearingCache] = useState(false)

  useEffect(() => {
    setApiUrlDraft(danmaku.customApiBaseUrl)
  }, [danmaku.customApiBaseUrl])

  const refreshCacheStats = useCallback(async () => {
    try {
      const stats = await window.api.player.getDanmakuCacheStats()
      setCacheStats(stats)
    } catch {
      // ignore
    }
  }, [])

  useEffect(() => {
    void refreshCacheStats()
  }, [refreshCacheStats])

  const trimmedDraft = apiUrlDraft.trim()
  const isDraftValid = trimmedDraft === '' || /^https?:\/\/.+/i.test(trimmedDraft)
  const isDraftDirty = trimmedDraft !== danmaku.customApiBaseUrl.trim()

  const blockRuleCount = useMemo(
    () =>
      danmaku.blockRulesText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean).length,
    [danmaku.blockRulesText]
  )

  const handleSaveApiUrl = async () => {
    if (!isDraftValid) return
    const normalized = trimmedDraft.replace(/\/+$/, '').replace(/\/api\/v2$/i, '')
    await updateDanmaku({ customApiBaseUrl: normalized }, true)
    setApiUrlDraft(normalized)
    pushToast(normalized ? '自定义弹幕库地址已保存' : '已恢复使用内置弹弹play 弹幕库', 'success')
  }

  const handleResetApiUrl = async () => {
    setApiUrlDraft('')
    await updateDanmaku({ customApiBaseUrl: '' }, true)
    pushToast('已恢复使用内置弹弹play 弹幕库', 'info')
  }

  const handleClearCache = async () => {
    setClearingCache(true)
    try {
      const res = await window.api.player.clearDanmakuCache()
      await refreshCacheStats()
      pushToast(
        res.freedBytes > 0
          ? `已清空弹幕缓存，释放 ${formatBytes(res.freedBytes)}`
          : '弹幕缓存已是空的',
        'success'
      )
    } catch (err) {
      pushToast(formatUserError(err, '清空弹幕缓存失败，请稍后重试'), 'error')
    } finally {
      setClearingCache(false)
    }
  }

  const handleResetAppearance = async () => {
    await updateDanmaku({ ...DEFAULT_DANMAKU_APPEARANCE }, true)
    pushToast('已恢复默认弹幕外观', 'info')
  }

  return (
    <div className="flex flex-col gap-6">
      {/* 1. 弹幕库配置 */}
      <GlassCard padding="lg">
        <div className="mb-5 flex items-center gap-2.5">
          <Library className="h-4 w-4 text-[var(--accent-color)]" />
          <div>
            <h3 className="text-base font-semibold text-[var(--text-primary)]">弹幕库配置</h3>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              配置弹幕来源、自动匹配方式、繁简转换与本地弹幕缓存
            </p>
          </div>
        </div>

        <div className="space-y-5">
          {/* 弹幕库地址 */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                弹幕库服务地址
              </label>
              <span className="rounded-full bg-[var(--surface-chip)] px-2.5 py-0.5 text-[11px] text-[var(--text-muted)]">
                {danmaku.customApiBaseUrl.trim() ? '自定义弹幕库' : '内置弹弹play 弹幕库'}
              </span>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={apiUrlDraft}
                onChange={(e) => setApiUrlDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && isDraftValid && isDraftDirty) {
                    void handleSaveApiUrl()
                  }
                }}
                placeholder="留空默认使用内置弹弹play 弹幕库（支持填写兼容自建/镜像地址）"
                className="ui-input min-w-0 flex-1 px-3 py-2 text-sm"
              />
              <button
                type="button"
                disabled={!isDraftValid || !isDraftDirty}
                onClick={() => void handleSaveApiUrl()}
                className="accent-btn shrink-0 whitespace-nowrap rounded-xl px-4 py-2 text-xs disabled:opacity-45 cursor-pointer"
              >
                保存
              </button>
              {danmaku.customApiBaseUrl.trim() && (
                <button
                  type="button"
                  onClick={() => void handleResetApiUrl()}
                  className="ui-btn-secondary shrink-0 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-medium cursor-pointer"
                >
                  恢复默认
                </button>
              )}
            </div>
            {!isDraftValid ? (
              <p className="mt-1.5 text-[11px] text-[var(--danger-text)]">
                请输入以 http:// 或 https:// 开头的完整地址
              </p>
            ) : (
              <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                无需任何账号即可使用内置弹幕库；如果你搭建了兼容弹弹play 格式的弹幕服务，可在此切换。
              </p>
            )}
          </div>

          {/* 开关项 */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <ToggleOptionRow
              title="开播时自动匹配弹幕"
              description="打开番剧或本地视频时自动按片名搜寻对应集数的弹幕"
              checked={danmaku.autoMatch}
              onChange={(checked) => void updateDanmaku({ autoMatch: checked }, true)}
            />

            <ToggleOptionRow
              title="合并多站弹幕源"
              description="同时获取 B 站、A 站等关联站点的弹幕，弹幕数量更丰富"
              checked={danmaku.includeRelatedSources}
              onChange={(checked) =>
                void updateDanmaku({ includeRelatedSources: checked }, true)
              }
            />
          </div>

          {/* 繁简转换 */}
          <div>
            <div className="mb-2 text-xs font-medium text-[var(--text-secondary)]">
              弹幕文字繁简转换
            </div>
            <div className="grid grid-cols-3 gap-2">
              {CONVERT_OPTIONS.map((opt) => {
                const active = danmaku.chineseConvert === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => void updateDanmaku({ chineseConvert: opt.value }, true)}
                    className={`rounded-xl px-3 py-2 text-xs font-medium transition cursor-pointer ${
                      active ? 'accent-pill' : 'ui-btn-secondary'
                    }`}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* 弹幕本地缓存 */}
          <div className="glass-subtle flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
            <div className="min-w-0 flex-1 text-[var(--text-secondary)]">
              <span>
                当前弹幕缓存：
                <strong className="ml-1 text-[var(--text-primary)]">
                  {cacheStats ? formatBytes(cacheStats.totalBytes) : '统计中...'}
                </strong>
                {cacheStats && (
                  <span className="ml-1.5 text-[var(--text-muted)]">
                    （已缓存 {cacheStats.entryCount} 集）
                  </span>
                )}
              </span>
              {cacheStats?.cacheRoot && (
                <div
                  title={cacheStats.cacheRoot}
                  className="mt-0.5 truncate font-mono text-[11px] text-[var(--text-muted)]"
                >
                  {cacheStats.cacheRoot}
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {cacheStats?.cacheRoot && (
                <button
                  type="button"
                  onClick={() => void window.api.shell.openPath(cacheStats.cacheRoot)}
                  className="ui-btn-secondary flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-medium cursor-pointer"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  打开目录
                </button>
              )}
              <button
                type="button"
                disabled={clearingCache || !cacheStats || cacheStats.entryCount === 0}
                onClick={() => void handleClearCache()}
                className="ui-badge-danger flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-medium transition hover:opacity-85 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                {clearingCache ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                一键清空缓存
              </button>
            </div>
          </div>
        </div>
      </GlassCard>

      {/* 2. 默认弹幕外观与显示 */}
      <GlassCard padding="lg">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="h-4 w-4 text-[var(--accent-color)]" />
            <div>
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                默认弹幕外观与显示
              </h3>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                设置全局默认弹幕样式，在播放器内微调时也会自动同步保存
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleResetAppearance()}
            className="ui-btn-secondary flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-medium cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            恢复默认
          </button>
        </div>

        <div className="space-y-5">
          <ToggleOptionRow
            title="默认开启弹幕"
            description="打开番剧时默认显示弹幕，播放中可随时按 D 键切换"
            checked={danmaku.enabled}
            onChange={(checked) => void updateDanmaku({ enabled: checked }, true)}
          />

          {/* 默认显示类型 */}
          <div>
            <div className="mb-2 text-xs font-medium text-[var(--text-secondary)]">
              默认显示类型
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {(
                [
                  ['showScroll', '滚动弹幕'],
                  ['showTop', '顶部弹幕'],
                  ['showBottom', '底部弹幕']
                ] as const
              ).map(([key, label]) => {
                const on = danmaku[key]
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => void updateDanmaku({ [key]: !on }, true)}
                    className={`rounded-xl px-3 py-2 text-xs font-medium transition cursor-pointer ${
                      on ? 'accent-pill' : 'ui-btn-secondary opacity-70'
                    }`}
                  >
                    {label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* 2x2 外观滑块 */}
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 flex justify-between text-xs">
                <span className="font-medium text-[var(--text-secondary)]">不透明度</span>
                <span className="font-mono text-[var(--text-muted)]">
                  {Math.round(danmaku.opacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.2}
                max={1}
                step={0.05}
                value={danmaku.opacity}
                onChange={(e) => void updateDanmaku({ opacity: Number(e.target.value) })}
                className="w-full accent-[var(--accent-color)] cursor-pointer"
              />
            </div>

            <div>
              <div className="mb-1.5 flex justify-between text-xs">
                <span className="font-medium text-[var(--text-secondary)]">字号大小</span>
                <span className="font-mono text-[var(--text-muted)]">{danmaku.fontSize}px</span>
              </div>
              <input
                type="range"
                min={16}
                max={34}
                step={1}
                value={danmaku.fontSize}
                onChange={(e) => void updateDanmaku({ fontSize: Number(e.target.value) })}
                className="w-full accent-[var(--accent-color)] cursor-pointer"
              />
            </div>

            <div>
              <div className="mb-1.5 flex justify-between text-xs">
                <span className="font-medium text-[var(--text-secondary)]">滚动速度</span>
                <span className="font-mono text-[var(--text-muted)]">
                  {danmaku.speed.toFixed(1)}x
                </span>
              </div>
              <input
                type="range"
                min={0.6}
                max={2.0}
                step={0.1}
                value={danmaku.speed}
                onChange={(e) => void updateDanmaku({ speed: Number(e.target.value) })}
                className="w-full accent-[var(--accent-color)] cursor-pointer"
              />
            </div>

            <div>
              <div className="mb-1.5 flex justify-between text-xs">
                <span className="font-medium text-[var(--text-secondary)]">显示区域</span>
                <span className="font-mono text-[var(--text-muted)]">
                  {Math.round(danmaku.areaRatio * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.25}
                max={1}
                step={0.05}
                value={danmaku.areaRatio}
                onChange={(e) => void updateDanmaku({ areaRatio: Number(e.target.value) })}
                className="w-full accent-[var(--accent-color)] cursor-pointer"
              />
            </div>
          </div>
        </div>
      </GlassCard>

      {/* 3. 全局屏蔽关键词 */}
      <GlassCard padding="lg">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldBan className="h-4 w-4 text-[var(--accent-color)]" />
            <div>
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                全局弹幕屏蔽词
              </h3>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                每行输入一个不想看到的词，所有番剧播放时都会自动隐藏匹配的弹幕
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="rounded-full bg-[var(--surface-chip)] px-2.5 py-1 text-[11px] text-[var(--text-muted)]">
              {blockRuleCount > 0 ? `已启用 ${blockRuleCount} 条` : '暂未设置'}
            </span>
            {blockRuleCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  void updateDanmaku({ blockRulesText: '' }, true)
                  pushToast('已清空屏蔽词列表', 'info')
                }}
                className="ui-btn-secondary flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-medium hover:border-[var(--danger-border)] hover:text-[var(--danger-text)] cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                清空
              </button>
            )}
          </div>
        </div>

        <textarea
          rows={5}
          value={danmaku.blockRulesText}
          onChange={(e) => void updateDanmaku({ blockRulesText: e.target.value })}
          placeholder={'剧透\n刷屏词'}
          className="ui-input w-full p-3 text-sm leading-relaxed"
        />
        <p className="mt-2 text-[11px] text-[var(--text-muted)]">
          输入后自动保存并立即生效；如需按规则过滤，也可用 /规则/ 包裹书写。
        </p>
      </GlassCard>
    </div>
  )
}

interface ToggleOptionRowProps {
  title: string
  description: string
  checked: boolean
  onChange: (checked: boolean) => void
}

function ToggleOptionRow({
  title,
  description,
  checked,
  onChange
}: ToggleOptionRowProps) {
  return (
    <div className="glass-subtle flex items-center justify-between gap-4 px-4 py-3">
      <div className="min-w-0">
        <div className="text-xs font-medium text-[var(--text-primary)]">{title}</div>
        <div className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-muted)]">
          {description}
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition cursor-pointer ${
          checked ? 'bg-[var(--accent-color)]' : 'bg-[var(--glass-border-strong)]'
        }`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
            checked ? 'left-[22px]' : 'left-0.5'
          }`}
        />
      </button>
    </div>
  )
}
