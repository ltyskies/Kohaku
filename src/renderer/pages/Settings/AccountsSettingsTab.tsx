import { useEffect, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  Trash2,
  UserCheck
} from 'lucide-react'
import type { SecretKey } from '@shared/types'
import { GlassCard } from '@renderer/components/GlassCard'
import { useAppStore } from '@renderer/stores/useAppStore'
import {
  SettingsRow,
  SettingsSectionHeader,
  SettingsSlider
} from './SettingsLayout'

export function AccountsSettingsTab() {
  const general = useAppStore((s) => s.general)
  const secrets = useAppStore((s) => s.secrets)
  const bgmProfile = useAppStore((s) => s.bgmProfile)
  const bgmLoggingIn = useAppStore((s) => s.bgmLoggingIn)
  const updateGeneral = useAppStore((s) => s.updateGeneral)
  const saveSecret = useAppStore((s) => s.saveSecret)
  const removeSecret = useAppStore((s) => s.removeSecret)
  const loginBangumi = useAppStore((s) => s.loginBangumi)
  const logoutBangumi = useAppStore((s) => s.logoutBangumi)
  const refreshBgmProfile = useAppStore((s) => s.refreshBgmProfile)

  const [showManualToken, setShowManualToken] = useState(false)
  const [inputs, setInputs] = useState<Record<SecretKey, string>>({
    bangumi_token: '',
    dandanplay_secret: '',
    ymgal_secret: ''
  })

  useEffect(() => {
    if (secrets.bangumi_token.configured && !bgmProfile) {
      void refreshBgmProfile()
    }
  }, [secrets.bangumi_token.configured, bgmProfile, refreshBgmProfile])

  const handleSaveSecret = async (key: SecretKey) => {
    const val = inputs[key].trim()
    if (!val) return
    await saveSecret(key, val)
    setInputs((prev) => ({ ...prev, [key]: '' }))
  }

  return (
    <div className="flex flex-col gap-[var(--space-block)]">
      {/* Bangumi */}
      <GlassCard padding="lg">
        <SettingsSectionHeader
          icon={<KeyRound className="h-4 w-4" />}
          title="Bangumi 番组计划"
          description="用于同步追番收藏，以及检索中文游戏和番剧资料"
          action={
            secrets.bangumi_token.configured ? (
              <>
                <button
                  type="button"
                  disabled={bgmLoggingIn}
                  onClick={() => void loginBangumi()}
                  className="ui-btn-secondary inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-3.5 text-[length:var(--fs-label)] font-medium disabled:opacity-50"
                >
                  {bgmLoggingIn ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <LogIn className="h-3.5 w-3.5" />
                  )}
                  切换账号
                </button>
                <button
                  type="button"
                  onClick={() => void logoutBangumi()}
                  className="ui-btn-secondary inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-3.5 text-[length:var(--fs-label)] font-medium hover:border-[var(--danger-border)] hover:text-[var(--danger-text)]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  退出登录
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={bgmLoggingIn}
                onClick={() => void loginBangumi()}
                className="accent-btn inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-4 text-[length:var(--fs-label)] font-medium disabled:opacity-50"
              >
                {bgmLoggingIn ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <LogIn className="h-3.5 w-3.5" />
                )}
                {bgmLoggingIn ? '正在等待授权窗口...' : '直接登录 Bangumi'}
              </button>
            )
          }
        />

        {/* 登录态展示卡 */}
        {secrets.bangumi_token.configured ? (
          <div className="mb-5 flex items-center gap-3.5 rounded-[var(--r-md)] bg-[var(--success-bg)] px-4 py-3">
            {bgmProfile?.avatarUrl ? (
              <img
                src={bgmProfile.avatarUrl}
                alt={bgmProfile.nickname}
                className="h-10 w-10 rounded-full object-cover ring-1 ring-[var(--glass-border-strong)]"
              />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--surface-base)] text-[var(--success-text)]">
                <UserCheck className="h-5 w-5" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                  {bgmProfile?.nickname || general.bangumiUsername || '已登录 Bangumi 账号'}
                </span>
                <span className="ui-badge-success rounded-full px-2 py-0.5 text-xs font-medium">
                  已登录 · 安全保存
                </span>
              </div>
              <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                {bgmProfile
                  ? `@${bgmProfile.username} (UID ${bgmProfile.id})`
                  : '登录状态已在本机安全保存'}
              </p>
            </div>
          </div>
        ) : (
          <div className="mb-5 rounded-[var(--r-md)] bg-[var(--surface-subtle)] px-4 py-3 text-[length:var(--fs-label)] leading-relaxed text-[var(--text-muted)]">
            点击右上角「直接登录 Bangumi」会弹出官方授权窗口；登录账号并在页面点一下「生成」后，Kohaku 会自动完成绑定并安全保存，无需手动复制。
          </div>
        )}

        <div className="divide-y divide-[var(--glass-border)]">
          <SettingsRow
            label="Bangumi 用户名"
            description="登录后会自动获取，也可手动填写用于读取公开收藏"
          >
            <input
              type="text"
              value={general.bangumiUsername}
              onChange={(e) => void updateGeneral({ bangumiUsername: e.target.value })}
              placeholder="登录后自动获取，也可留空"
              className="ui-input h-9 w-full max-w-md px-3 text-sm"
            />
          </SettingsRow>

          <SettingsRow
            label="判定「已看」播放进度"
            description="本地观看达到该比例后自动标记为已看完"
          >
            <SettingsSlider
              ariaLabel="本地判定已看的播放进度"
              valueText={`${Math.round(general.autoSyncBangumiThreshold * 100)}%`}
              min={60}
              max={95}
              step={5}
              value={Math.round(general.autoSyncBangumiThreshold * 100)}
              onChange={(val) =>
                void updateGeneral({ autoSyncBangumiThreshold: val / 100 })
              }
            />
          </SettingsRow>

          <SettingsRow
            align="start"
            label="手动填写授权码"
            description="无法弹窗登录时的备用绑定方式"
            badge={
              <span
                className={
                  secrets.bangumi_token.configured
                    ? 'ui-badge-success rounded-full px-2 py-0.5 text-xs font-medium'
                    : 'rounded-full bg-[var(--surface-chip)] px-2 py-0.5 text-xs text-[var(--text-muted)]'
                }
              >
                {secrets.bangumi_token.configured ? '已保存' : '未填写'}
              </span>
            }
          >
            <div className="flex w-full max-w-md flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowManualToken((v) => !v)}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 text-[length:var(--fs-label)] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  {showManualToken ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                  {showManualToken ? '收起输入框' : '展开手动授权码'}
                </button>
                {showManualToken && (
                  <button
                    type="button"
                    onClick={() =>
                      void window.api.shell.openExternal(
                        'https://next.bgm.tv/demo/access-token'
                      )
                    }
                    className="inline-flex cursor-pointer items-center gap-1 text-[length:var(--fs-label)] text-[var(--accent-text)] hover:underline"
                  >
                    打开 Bangumi 授权页
                    <ExternalLink className="h-3 w-3" />
                  </button>
                )}
              </div>

              {showManualToken && (
                <div className="flex items-center gap-2">
                  <input
                    type="password"
                    value={inputs.bangumi_token}
                    onChange={(e) =>
                      setInputs((p) => ({ ...p, bangumi_token: e.target.value }))
                    }
                    placeholder={
                      secrets.bangumi_token.configured
                        ? '已安全保存（输入新内容可覆盖）'
                        : '粘贴 Bangumi 授权码...'
                    }
                    className="ui-input h-9 min-w-0 flex-1 px-3 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveSecret('bangumi_token')}
                    disabled={!inputs.bangumi_token.trim()}
                    className="accent-btn h-9 shrink-0 cursor-pointer rounded-[var(--r-sm)] px-4 text-[length:var(--fs-label)]"
                  >
                    保存
                  </button>
                  {secrets.bangumi_token.configured && (
                    <button
                      type="button"
                      title="清除已保存内容"
                      onClick={() => void removeSecret('bangumi_token')}
                      className="ui-btn-secondary flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-[var(--r-sm)] hover:border-[var(--danger-border)] hover:text-[var(--danger-text)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </SettingsRow>
        </div>
      </GlassCard>
    </div>
  )
}
