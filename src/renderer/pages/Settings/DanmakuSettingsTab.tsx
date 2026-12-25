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
import {
  SettingsRow,
  SettingsSectionHeader,
  SettingsSlider,
  SettingsSwitch
} from './SettingsLayout'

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
    <div className="flex flex-col gap-[var(--space-block)]">
      {/* 1. 弹幕库配置 */}
      <GlassCard padding="lg">
        <SettingsSectionHeader
          icon={<Library className="h-4 w-4" />}
          title="弹幕库配置"
          description="配置弹幕来源、自动匹配方式、繁简转换与本地弹幕缓存"
        />

        <div className="divide-y divide-[var(--glass-border)]">
          <SettingsRow
            align="start"
            label="弹幕库服务地址"
            description="留空使用内置弹弹play 弹幕库，也可填写自建或镜像地址"
            badge={
              <span className="rounded-full bg-[var(--surface-chip)] px-2 py-0.5 text-xs text-[var(--text-muted)]">
                {danmaku.customApiBaseUrl.trim() ? '自定义' : '内置'}
              </span>
            }
          >
            <div className="w-full max-w-xl">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={apiUrlDraft}
                  onChange={(e) => setApiUrlDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && isDraftValid && isDraftDirty) {
                      void handleSaveApiUrl()
                    }
                  }}
                  placeholder="留空默认使用内置弹弹play 弹幕库（支持填写兼容地址）"
                  className="ui-input h-9 min-w-0 flex-1 px-3 text-sm"
                />
                <button
                  type="button"
                  disabled={!isDraftValid || !isDraftDirty}
                  onClick={() => void handleSaveApiUrl()}
                  className="accent-btn h-9 shrink-0 cursor-pointer whitespace-nowrap rounded-[var(--r-sm)] px-4 text-[length:var(--fs-label)] disabled:opacity-45"
                >
                  保存
                </button>
                {danmaku.customApiBaseUrl.trim() && (
                  <button
                    type="button"
                    onClick={() => void handleResetApiUrl()}
                    className="ui-btn-secondary h-9 shrink-0 cursor-pointer whitespace-nowrap rounded-[var(--r-sm)] px-3 text-[length:var(--fs-label)] font-medium"
                  >
                    恢复默认
                  </button>
                )}
              </div>
              {!isDraftValid && (
                <p className="mt-1.5 text-xs text-[var(--danger-text)]">
                  请输入以 http:// 或 https:// 开头的完整地址
                </p>
              )}
            </div>
          </SettingsRow>

          <SettingsRow
            label="开播时自动匹配弹幕"
            description="打开番剧或本地视频时自动按片名搜寻对应集数的弹幕"
          >
            <SettingsSwitch
              ariaLabel="开播时自动匹配弹幕"
              checked={danmaku.autoMatch}
              onChange={(checked) => void updateDanmaku({ autoMatch: checked }, true)}
            />
          </SettingsRow>

          <SettingsRow
            label="合并多站弹幕源"
            description="同时获取 B 站、A 站等关联站点的弹幕，弹幕数量更丰富"
          >
            <SettingsSwitch
              ariaLabel="合并多站弹幕源"
              checked={danmaku.includeRelatedSources}
              onChange={(checked) =>
                void updateDanmaku({ includeRelatedSources: checked }, true)
              }
            />
          </SettingsRow>

          <SettingsRow
            label="弹幕文字繁简转换"
            description="在渲染弹幕前统一进行中文繁简转换"
          >
            <div className="grid w-full max-w-md grid-cols-3 gap-2">
              {CONVERT_OPTIONS.map((opt) => {
                const active = danmaku.chineseConvert === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => void updateDanmaku({ chineseConvert: opt.value }, true)}
                    className={`h-9 cursor-pointer rounded-[var(--r-sm)] px-2.5 text-[length:var(--fs-label)] font-medium transition ${
                      active ? 'accent-pill' : 'ui-btn-secondary'
                    }`}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </SettingsRow>

          <SettingsRow
            align="start"
            label="本地弹幕缓存"
            description={
              cacheStats
                ? `当前占用 ${formatBytes(cacheStats.totalBytes)}（已缓存 ${cacheStats.entryCount} 集）`
                : '正在统计缓存占用...'
            }
          >
            <div className="flex w-full max-w-xl flex-wrap items-center justify-between gap-3 sm:justify-end">
              {cacheStats?.cacheRoot && (
                <span
                  title={cacheStats.cacheRoot}
                  className="min-w-0 flex-1 truncate font-mono text-xs text-[var(--text-muted)] sm:text-right"
                >
                  {cacheStats.cacheRoot}
                </span>
              )}
              <div className="flex shrink-0 items-center gap-2">
                {cacheStats?.cacheRoot && (
                  <button
                    type="button"
                    onClick={() => void window.api.shell.openPath(cacheStats.cacheRoot)}
                    className="ui-btn-secondary inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-[var(--r-sm)] px-3 text-[length:var(--fs-label)] font-medium"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    打开目录
                  </button>
                )}
                <button
                  type="button"
                  disabled={clearingCache || !cacheStats || cacheStats.entryCount === 0}
                  onClick={() => void handleClearCache()}
                  className="ui-badge-danger inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-[var(--r-sm)] px-3 text-[length:var(--fs-label)] font-medium transition hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {clearingCache ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  清空缓存
                </button>
              </div>
            </div>
          </SettingsRow>
        </div>
      </GlassCard>

      {/* 2. 默认弹幕外观与显示 */}
      <GlassCard padding="lg">
        <SettingsSectionHeader
          icon={<SlidersHorizontal className="h-4 w-4" />}
          title="默认弹幕外观与显示"
          description="设置全局默认弹幕样式，在播放器内微调时也会自动同步保存"
          action={
            <button
              type="button"
              onClick={() => void handleResetAppearance()}
              className="ui-btn-secondary inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-[var(--r-sm)] px-3 text-[length:var(--fs-label)] font-medium"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              恢复默认
            </button>
          }
        />

        <div className="divide-y divide-[var(--glass-border)]">
          <SettingsRow
            label="默认开启弹幕"
            description="打开番剧时默认显示弹幕，播放中可随时按 D 键切换"
          >
            <SettingsSwitch
              ariaLabel="默认开启弹幕"
              checked={danmaku.enabled}
              onChange={(checked) => void updateDanmaku({ enabled: checked }, true)}
            />
          </SettingsRow>

          <SettingsRow
            label="默认显示类型"
            description="控制滚动、顶部与底部弹幕的默认开关状态"
          >
            <div className="grid w-full max-w-md grid-cols-3 gap-2">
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
                    className={`h-9 cursor-pointer rounded-[var(--r-sm)] px-2.5 text-[length:var(--fs-label)] font-medium transition ${
                      on ? 'accent-pill' : 'ui-btn-secondary opacity-70'
                    }`}
                  >
                    {label}
                  </button>
                )
              })}
            </div>
          </SettingsRow>

          <SettingsRow label="弹幕不透明度">
            <SettingsSlider
              ariaLabel="弹幕不透明度"
              valueText={`${Math.round(danmaku.opacity * 100)}%`}
              min={0.2}
              max={1}
              step={0.05}
              value={danmaku.opacity}
              onChange={(v) => void updateDanmaku({ opacity: v })}
            />
          </SettingsRow>

          <SettingsRow label="字号大小">
            <SettingsSlider
              ariaLabel="弹幕字号大小"
              valueText={`${danmaku.fontSize}px`}
              min={16}
              max={34}
              step={1}
              value={danmaku.fontSize}
              onChange={(v) => void updateDanmaku({ fontSize: v })}
            />
          </SettingsRow>

          <SettingsRow label="滚动速度">
            <SettingsSlider
              ariaLabel="弹幕滚动速度"
              valueText={`${danmaku.speed.toFixed(1)}x`}
              min={0.6}
              max={2.0}
              step={0.1}
              value={danmaku.speed}
              onChange={(v) => void updateDanmaku({ speed: v })}
            />
          </SettingsRow>

          <SettingsRow label="显示区域比例">
            <SettingsSlider
              ariaLabel="弹幕显示区域比例"
              valueText={`${Math.round(danmaku.areaRatio * 100)}%`}
              min={0.25}
              max={1}
              step={0.05}
              value={danmaku.areaRatio}
              onChange={(v) => void updateDanmaku({ areaRatio: v })}
            />
          </SettingsRow>
        </div>
      </GlassCard>

      {/* 3. 全局屏蔽关键词 */}
      <GlassCard padding="lg">
        <SettingsSectionHeader
          icon={<ShieldBan className="h-4 w-4" />}
          title="全局弹幕屏蔽词"
          description="每行输入一个不想看到的词，所有番剧播放时都会自动隐藏匹配的弹幕"
          action={
            <>
              <span className="rounded-full bg-[var(--surface-chip)] px-2.5 py-1 text-xs text-[var(--text-secondary)]">
                {blockRuleCount > 0 ? `已启用 ${blockRuleCount} 条` : '暂未设置'}
              </span>
              {blockRuleCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    void updateDanmaku({ blockRulesText: '' }, true)
                    pushToast('已清空屏蔽词列表', 'info')
                  }}
                  className="ui-btn-secondary inline-flex h-9 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-[var(--r-sm)] px-3 text-[length:var(--fs-label)] font-medium hover:border-[var(--danger-border)] hover:text-[var(--danger-text)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  清空
                </button>
              )}
            </>
          }
        />

        <SettingsRow
          align="start"
          label="屏蔽规则列表"
          description="输入后自动保存并立即生效；如需正则过滤可用 /规则/ 包裹"
        >
          <textarea
            rows={5}
            value={danmaku.blockRulesText}
            onChange={(e) => void updateDanmaku({ blockRulesText: e.target.value })}
            placeholder={'剧透\n刷屏词'}
            className="ui-input w-full max-w-xl p-3 text-sm leading-relaxed"
          />
        </SettingsRow>
      </GlassCard>
    </div>
  )
}
