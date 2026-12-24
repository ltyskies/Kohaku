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
    <div className="flex flex-col gap-6">
      {/* Bangumi */}
      <GlassCard padding="lg">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              Bangumi 番组计划
            </h3>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              用于同步追番收藏，以及检索中文游戏和番剧资料
            </p>
          </div>

          <div className="flex items-center gap-2">
            {secrets.bangumi_token.configured ? (
              <>
                <button
                  type="button"
                  disabled={bgmLoggingIn}
                  onClick={() => void loginBangumi()}
                  className="ui-btn-secondary flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium disabled:opacity-50 cursor-pointer"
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
                  className="ui-btn-secondary flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium hover:border-[var(--danger-border)] hover:text-[var(--danger-text)] cursor-pointer"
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
                className="accent-btn flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium disabled:opacity-50 cursor-pointer"
              >
                {bgmLoggingIn ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <LogIn className="h-3.5 w-3.5" />
                )}
                {bgmLoggingIn ? '正在等待授权窗口...' : '直接登录 Bangumi'}
              </button>
            )}
          </div>
        </div>

        {/* 登录态展示卡 */}
        {secrets.bangumi_token.configured ? (
          <div className="mb-5 flex items-center gap-3.5 rounded-xl border border-[var(--success-border)] bg-[var(--success-bg)] px-4 py-3">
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
                <span className="ui-badge-success rounded-full px-2 py-0.5 text-[10px] font-medium">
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
          <div className="glass-subtle mb-5 px-4 py-3 text-xs leading-relaxed text-[var(--text-muted)]">
            点击右上角「直接登录 Bangumi」会弹出官方授权窗口；登录账号并在页面点一下「生成」后，Kohaku 会自动完成绑定并安全保存，无需手动复制。
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
              Bangumi 用户名（登录后自动获取）
            </label>
            <input
              type="text"
              value={general.bangumiUsername}
              onChange={(e) => void updateGeneral({ bangumiUsername: e.target.value })}
              placeholder="登录后自动获取，也可留空"
              className="ui-input w-full px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
              本地判定「已看」的播放进度（当前 {Math.round(general.autoSyncBangumiThreshold * 100)}%）
            </label>
            <input
              type="range"
              min={60}
              max={95}
              step={5}
              value={Math.round(general.autoSyncBangumiThreshold * 100)}
              onChange={(e) =>
                void updateGeneral({
                  autoSyncBangumiThreshold: Number(e.target.value) / 100
                })
              }
              className="mt-2.5 w-full accent-[var(--accent-color)] cursor-pointer"
            />
          </div>
        </div>

        {/* 备用：手动填写访问令牌 */}
        <div className="mt-5 border-t border-[var(--glass-border)] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowManualToken((v) => !v)}
              className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {showManualToken ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              无法弹窗登录？手动填写授权码
            </button>
            {showManualToken && (
              <button
                type="button"
                onClick={() =>
                  void window.api.shell.openExternal('https://next.bgm.tv/demo/access-token')
                }
                className="flex items-center gap-1 text-xs text-[var(--accent-color)] hover:underline cursor-pointer"
              >
                打开 Bangumi 授权页
                <ExternalLink className="h-3 w-3" />
              </button>
            )}
          </div>

          {showManualToken && (
            <SecretInputRow
              compact
              label="Bangumi 授权码"
              configured={secrets.bangumi_token.configured}
              value={inputs.bangumi_token}
              placeholder="粘贴 Bangumi 授权码..."
              onChange={(v) => setInputs((p) => ({ ...p, bangumi_token: v }))}
              onSave={() => void handleSaveSecret('bangumi_token')}
              onDelete={() => void removeSecret('bangumi_token')}
            />
          )}
        </div>
      </GlassCard>
    </div>
  )
}

interface SecretInputRowProps {
  label: string
  configured: boolean
  value: string
  placeholder: string
  compact?: boolean
  onChange: (value: string) => void
  onSave: () => void
  onDelete: () => void
}

function SecretInputRow({
  label,
  configured,
  value,
  placeholder,
  compact = false,
  onChange,
  onSave,
  onDelete
}: SecretInputRowProps) {
  return (
    <div className={compact ? 'mt-3.5' : 'mt-4 border-t border-[var(--glass-border)] pt-4'}>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
          <KeyRound className="h-3.5 w-3.5" />
          {label}
        </span>
        <span
          className={
            configured
              ? 'ui-badge-success rounded-full px-2.5 py-0.5 text-[11px] font-medium'
              : 'rounded-full bg-[var(--surface-chip)] px-2.5 py-0.5 text-[11px] text-[var(--text-muted)]'
          }
        >
          {configured ? '已安全保存' : '未填写'}
        </span>
      </div>
      <div className="flex gap-2">
        <input
          type="password"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={configured ? '已安全保存（输入新内容可覆盖）' : placeholder}
          className="ui-input flex-1 px-3 py-2 text-sm"
        />
        <button
          type="button"
          onClick={onSave}
          disabled={!value.trim()}
          className="accent-btn rounded-xl px-4 py-2 text-xs cursor-pointer"
        >
          保存
        </button>
        {configured && (
          <button
            type="button"
            title="清除已保存内容"
            onClick={onDelete}
            className="ui-btn-secondary flex items-center justify-center rounded-xl px-3 hover:border-[var(--danger-border)] hover:text-[var(--danger-text)] cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  )
}
