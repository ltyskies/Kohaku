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
    <div className="flex flex-col gap-5">
      {/* Bangumi */}
      <GlassCard>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold">Bangumi (番组计划)</h3>
            <p className="text-xs text-[var(--text-muted)]">
              用于同步追番收藏、自动标记分集看过及搜索 Galgame 中文条目
            </p>
          </div>

          <div className="flex items-center gap-2">
            {secrets.bangumi_token.configured ? (
              <>
                <button
                  type="button"
                  disabled={bgmLoggingIn}
                  onClick={() => void loginBangumi()}
                  className="flex items-center gap-1.5 rounded-lg border border-[var(--glass-border)] bg-black/15 px-3 py-1.5 text-xs text-[var(--text-primary)] hover:border-[var(--accent-color)] disabled:opacity-50 cursor-pointer"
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
                  className="flex items-center gap-1.5 rounded-lg border border-[var(--glass-border)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:border-rose-400/50 hover:text-rose-400 cursor-pointer"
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
                className="accent-btn flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium disabled:opacity-50 cursor-pointer"
              >
                {bgmLoggingIn ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <LogIn className="h-3.5 w-3.5" />
                )}
                {bgmLoggingIn ? '正在等待窗口授权...' : '直接登录 Bangumi'}
              </button>
            )}
          </div>
        </div>

        {/* 登录态展示卡 */}
        {secrets.bangumi_token.configured ? (
          <div className="mb-4 flex items-center gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/8 px-3.5 py-2.5">
            {bgmProfile?.avatarUrl ? (
              <img
                src={bgmProfile.avatarUrl}
                alt={bgmProfile.nickname}
                className="h-10 w-10 rounded-full object-cover ring-1 ring-white/15"
              />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-300">
                <UserCheck className="h-5 w-5" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                  {bgmProfile?.nickname || general.bangumiUsername || '已登录 Bangumi 账号'}
                </span>
                <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] text-emerald-300">
                  已授权 · 加密保存
                </span>
              </div>
              <p className="truncate text-xs text-[var(--text-muted)]">
                {bgmProfile
                  ? `@${bgmProfile.username} (UID ${bgmProfile.id})`
                  : '已通过 safeStorage 加密保存 Access Token'}
              </p>
            </div>
          </div>
        ) : (
          <div className="mb-4 rounded-xl border border-[var(--glass-border)] bg-black/15 px-3.5 py-2.5 text-xs text-[var(--text-muted)]">
            点击右上角「直接登录 Bangumi」将弹出内置窗口；登录账号并在页面点一下「生成」后，Kohaku 会自动捕获并加密保存，无需手动复制 Token。
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs text-[var(--text-secondary)]">
              Bangumi 用户名（登录后自动同步，用于构造合规 User-Agent）
            </label>
            <input
              type="text"
              value={general.bangumiUsername}
              onChange={(e) => void updateGeneral({ bangumiUsername: e.target.value })}
              placeholder="登录后自动获取，或手动填写"
              className="w-full rounded-lg border border-[var(--glass-border)] bg-black/15 px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-border)]"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs text-[var(--text-secondary)]">
              自动标记已看进度阈值（当前 {Math.round(general.autoSyncBangumiThreshold * 100)}%）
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
              className="mt-2 w-full accent-[var(--accent-color)] cursor-pointer"
            />
          </div>
        </div>

        {/* 备用：手动粘贴 Token */}
        <div className="mt-4 border-t border-[var(--glass-border)] pt-3">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setShowManualToken((v) => !v)}
              className="flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {showManualToken ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              高级选项：手动粘贴 Personal Access Token
            </button>
            {showManualToken && (
              <button
                type="button"
                onClick={() =>
                  void window.api.shell.openExternal('https://next.bgm.tv/demo/access-token')
                }
                className="flex items-center gap-1 text-xs text-[var(--accent-color)] hover:underline cursor-pointer"
              >
                在浏览器打开 Token 页面
                <ExternalLink className="h-3 w-3" />
              </button>
            )}
          </div>

          {showManualToken && (
            <SecretInputRow
              compact
              label="Personal Access Token"
              configured={secrets.bangumi_token.configured}
              value={inputs.bangumi_token}
              placeholder="粘贴 Bangumi Personal Access Token..."
              onChange={(v) => setInputs((p) => ({ ...p, bangumi_token: v }))}
              onSave={() => void handleSaveSecret('bangumi_token')}
              onDelete={() => void removeSecret('bangumi_token')}
            />
          )}
        </div>
      </GlassCard>

      {/* 弹弹play & YMGal */}
      <GlassCard>
        <h3 className="mb-1 text-base font-semibold">弹弹play 与 YMGal</h3>
        <p className="mb-4 text-xs text-[var(--text-muted)]">
          分别用于追番弹幕拉取与中文 Galgame 元数据补充（VNDB 读接口免鉴权）
        </p>

        <div className="mb-2">
          <label className="mb-1.5 block text-xs text-[var(--text-secondary)]">
            弹弹play AppId
          </label>
          <input
            type="text"
            value={general.dandanplayAppId}
            onChange={(e) => void updateGeneral({ dandanplayAppId: e.target.value })}
            placeholder="可选：开放平台 AppId"
            className="w-full rounded-lg border border-[var(--glass-border)] bg-black/15 px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-border)]"
          />
        </div>

        <SecretInputRow
          label="弹弹play AppSecret"
          configured={secrets.dandanplay_secret.configured}
          value={inputs.dandanplay_secret}
          placeholder="输入后点击加密保存..."
          onChange={(v) => setInputs((p) => ({ ...p, dandanplay_secret: v }))}
          onSave={() => void handleSaveSecret('dandanplay_secret')}
          onDelete={() => void removeSecret('dandanplay_secret')}
        />

        <SecretInputRow
          label="YMGal OAuth ClientSecret（可选）"
          configured={secrets.ymgal_secret.configured}
          value={inputs.ymgal_secret}
          placeholder="输入后点击加密保存..."
          onChange={(v) => setInputs((p) => ({ ...p, ymgal_secret: v }))}
          onSave={() => void handleSaveSecret('ymgal_secret')}
          onDelete={() => void removeSecret('ymgal_secret')}
        />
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
    <div className={compact ? 'mt-3' : 'mt-4 border-t border-[var(--glass-border)] pt-4'}>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
          <KeyRound className="h-3.5 w-3.5" />
          {label}
        </span>
        <span
          className={
            configured
              ? 'rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-400'
              : 'rounded-full bg-white/8 px-2 py-0.5 text-[11px] text-[var(--text-muted)]'
          }
        >
          {configured ? '已加密保存' : '未配置'}
        </span>
      </div>
      <div className="flex gap-2">
        <input
          type="password"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={configured ? '已保存（输入新值可覆盖）' : placeholder}
          className="flex-1 rounded-lg border border-[var(--glass-border)] bg-black/15 px-3 py-1.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-border)]"
        />
        <button
          type="button"
          onClick={onSave}
          disabled={!value.trim()}
          className="accent-btn rounded-lg px-3.5 py-1.5 text-xs disabled:opacity-40 cursor-pointer"
        >
          加密保存
        </button>
        {configured && (
          <button
            type="button"
            title="清除凭证"
            onClick={onDelete}
            className="flex items-center justify-center rounded-lg border border-[var(--glass-border)] px-2.5 text-[var(--text-secondary)] hover:border-rose-400/40 hover:text-rose-400 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  )
}
