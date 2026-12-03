import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  HardDrive,
  Loader2,
  LogIn,
  Radio,
  RefreshCw,
  Search,
  Settings,
  Star,
  Tv
} from 'lucide-react'
import { GlassCard } from '@renderer/components/GlassCard'
import { useAppStore } from '@renderer/stores/useAppStore'
import type { BgmAnimeSubject, BgmCollectionType } from '@shared/types'
import { AnimeDetailDrawer } from './AnimeDetailDrawer'
import { MediaLibraryModal } from './MediaLibraryModal'
import { SubscriptionModal } from './SubscriptionModal'

const COLLECTION_TABS: Array<{ type: BgmCollectionType; label: string }> = [
  { type: 3, label: '在看' },
  { type: 1, label: '想看' },
  { type: 2, label: '看过' },
  { type: 4, label: '搁置' },
  { type: 5, label: '抛弃' }
]

export function AnimePage() {
  const setActivePage = useAppStore((s) => s.setActivePage)
  const nsfwSafeMode = useAppStore((s) => s.general.nsfwSafeMode)
  const bangumiUsername = useAppStore((s) => s.general.bangumiUsername)
  const hasBgmToken = useAppStore((s) => s.secrets.bangumi_token.configured)
  const bgmLoggingIn = useAppStore((s) => s.bgmLoggingIn)
  const loginBangumi = useAppStore((s) => s.loginBangumi)
  const pendingAnimeSubjectId = useAppStore((s) => s.pendingAnimeSubjectId)
  const clearPendingAnimeSubject = useAppStore((s) => s.clearPendingAnimeSubject)

  const [collectionType, setCollectionType] = useState<BgmCollectionType>(3)
  const [searchInput, setSearchInput] = useState('')
  const [submittedSearch, setSubmittedSearch] = useState('')
  const [activeSubjectId, setActiveSubjectId] = useState<number | null>(null)
  const [showSubModal, setShowSubModal] = useState(false)
  const [showMediaModal, setShowMediaModal] = useState(false)

  useEffect(() => {
    if (pendingAnimeSubjectId !== null) {
      setActiveSubjectId(pendingAnimeSubjectId)
      clearPendingAnimeSubject()
    }
  }, [pendingAnimeSubjectId, clearPendingAnimeSubject])

  const canLoadCollections = Boolean(bangumiUsername.trim() || hasBgmToken)

  const collectionsQuery = useQuery({
    queryKey: ['anime', 'bgm-collections', collectionType],
    queryFn: () => window.api.anime.getBgmCollections(collectionType),
    enabled: canLoadCollections && !submittedSearch
  })

  const searchQuery = useQuery({
    queryKey: ['anime', 'bgm-search', submittedSearch],
    queryFn: () => window.api.anime.searchBgmAnime(submittedSearch, 20),
    enabled: Boolean(submittedSearch)
  })

  const subscriptionsQuery = useQuery({
    queryKey: ['anime', 'subscriptions'],
    queryFn: () => window.api.anime.listSubscriptions()
  })

  const totalEnabledSources = (subscriptionsQuery.data ?? [])
    .filter((s) => s.enabled)
    .reduce((acc, s) => acc + s.sources.filter((src) => src.enabled).length, 0)

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setSubmittedSearch(searchInput.trim())
  }

  const renderCard = (
    subject: BgmAnimeSubject,
    progressText?: string
  ) => {
    const blurred = nsfwSafeMode && subject.isNsfw
    return (
      <GlassCard
        key={subject.id}
        onClick={() => setActiveSubjectId(subject.id)}
        className="group cursor-pointer overflow-hidden p-0 transition hover:-translate-y-0.5 hover:border-[var(--accent-color)]/70"
      >
        <div className="relative aspect-[3/4] w-full overflow-hidden bg-black/30">
          {subject.coverUrl ? (
            <img
              src={subject.coverUrl}
              alt={subject.nameCn}
              loading="lazy"
              className={`h-full w-full object-cover transition duration-300 group-hover:scale-105 ${
                blurred ? 'scale-110 blur-xl' : ''
              }`}
            />
          ) : (
            <div className="flex h-full items-center justify-center text-[var(--text-muted)]">
              <Tv className="h-8 w-8 opacity-40" />
            </div>
          )}

          {subject.score !== null && (
            <div className="absolute top-2 right-2 flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-medium text-amber-300 backdrop-blur-sm">
              <Star className="h-3 w-3 fill-amber-300" />
              {subject.score.toFixed(1)}
            </div>
          )}

          {progressText && (
            <div className="absolute right-2 bottom-2 left-2 rounded-md bg-black/70 px-2 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
              {progressText}
            </div>
          )}
        </div>

        <div className="p-3">
          <h3 className="line-clamp-2 text-xs font-semibold text-[var(--text-primary)]">
            {subject.nameCn || subject.name}
          </h3>
          {subject.date && (
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              {subject.date}
            </p>
          )}
        </div>
      </GlassCard>
    )
  }

  return (
    <div className="flex w-full flex-col gap-5 pb-8">
      {/* 顶栏 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--text-primary)]">
            PC 追番与播放
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-1.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value)
                  if (!e.target.value.trim()) setSubmittedSearch('')
                }}
                placeholder="搜索 Bangumi 番剧..."
                className="w-52 rounded-lg border border-[var(--glass-border)] bg-[var(--glass-surface-strong)] py-1.5 pr-3 pl-8 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-color)]"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-[var(--accent-color)] px-3 py-1.5 text-xs font-medium text-white hover:brightness-110"
            >
              搜索
            </button>
          </form>

          <button
            type="button"
            onClick={() => setShowMediaModal(true)}
            className="flex items-center gap-1.5 rounded-lg border border-[var(--glass-border)] bg-[var(--glass-surface-strong)] px-3 py-1.5 text-xs text-[var(--text-primary)] transition hover:border-[var(--accent-color)] cursor-pointer"
          >
            <HardDrive className="h-3.5 w-3.5 text-emerald-400" />
            本地 / 私有源
          </button>

          <button
            type="button"
            onClick={() => setShowSubModal(true)}
            className="flex items-center gap-1.5 rounded-lg border border-[var(--glass-border)] bg-[var(--glass-surface-strong)] px-3 py-1.5 text-xs text-[var(--text-primary)] transition hover:border-[var(--accent-color)] cursor-pointer"
          >
            <Radio className="h-3.5 w-3.5 text-[var(--accent-color)]" />
            规则订阅 ({totalEnabledSources})
          </button>

          <button
            type="button"
            onClick={() => {
              if (submittedSearch) {
                void searchQuery.refetch()
              } else {
                void collectionsQuery.refetch()
              }
            }}
            className="rounded-lg border border-[var(--glass-border)] bg-[var(--glass-surface)] p-1.5 text-[var(--text-secondary)] hover:border-[var(--accent-color)] hover:text-[var(--text-primary)]"
            title="刷新列表"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Bangumi 分类标签 */}
      {!submittedSearch ? (
        <div className="flex flex-wrap items-center gap-2">
          {COLLECTION_TABS.map((tab) => (
            <button
              key={tab.type}
              type="button"
              onClick={() => setCollectionType(tab.type)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
                collectionType === tab.type
                  ? 'bg-[var(--accent-color)] text-white shadow-sm'
                  : 'border border-[var(--glass-border)] bg-[var(--glass-surface)] text-[var(--text-secondary)] hover:border-[var(--accent-color)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      ) : (
        <div className="flex items-center justify-between rounded-lg border border-[var(--glass-border)] bg-[var(--glass-surface)] px-3.5 py-2 text-xs">
          <span className="text-[var(--text-secondary)]">
            Bangumi 番剧搜索结果：「{submittedSearch}」
          </span>
          <button
            type="button"
            onClick={() => {
              setSearchInput('')
              setSubmittedSearch('')
            }}
            className="text-[var(--accent-color)] hover:underline"
          >
            返回我的追番表
          </button>
        </div>
      )}

      {/* 内容主体 */}
      {submittedSearch ? (
        searchQuery.isLoading ? (
          <div className="flex items-center justify-center py-20 text-sm text-[var(--text-muted)]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[var(--accent-color)]" />
            正在检索 Bangumi...
          </div>
        ) : searchQuery.isError ? (
          <GlassCard className="p-6 text-center text-xs text-rose-300">
            检索失败：
            {searchQuery.error instanceof Error
              ? searchQuery.error.message
              : '未知错误'}
          </GlassCard>
        ) : (searchQuery.data ?? []).length === 0 ? (
          <GlassCard className="p-10 text-center text-xs text-[var(--text-muted)]">
            未找到相关番剧
          </GlassCard>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(185px,1fr))] gap-4">
            {(searchQuery.data ?? []).map((subj) => renderCard(subj))}
          </div>
        )
      ) : !canLoadCollections ? (
        <GlassCard className="flex flex-col items-center justify-center gap-3 p-10 text-center">
          <Tv className="h-10 w-10 text-[var(--accent-color)] opacity-80" />
          <div>
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              尚未登录 Bangumi 账号
            </p>
            <p className="mt-1 max-w-md text-xs text-[var(--text-muted)]">
              直接登录 Bangumi 即可自动同步你的追番表，并开启播放至 85% 自动标记已看进度。你也可以直接通过上方搜索框检索番剧。
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              disabled={bgmLoggingIn}
              onClick={() => void loginBangumi()}
              className="flex items-center gap-1.5 rounded-lg bg-[var(--accent-color)] px-4 py-2 text-xs font-medium text-white hover:brightness-110 disabled:opacity-50 cursor-pointer"
            >
              {bgmLoggingIn ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <LogIn className="h-3.5 w-3.5" />
              )}
              {bgmLoggingIn ? '正在等待登录窗口...' : '直接登录 Bangumi'}
            </button>
            <button
              type="button"
              onClick={() => setActivePage('settings')}
              className="flex items-center gap-1.5 rounded-lg border border-[var(--glass-border)] bg-[var(--glass-surface-strong)] px-3.5 py-2 text-xs text-[var(--text-secondary)] hover:border-[var(--accent-color)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Settings className="h-3.5 w-3.5" /> 前往设置
            </button>
          </div>
        </GlassCard>
      ) : collectionsQuery.isLoading ? (
        <div className="flex items-center justify-center py-20 text-sm text-[var(--text-muted)]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[var(--accent-color)]" />
          正在从 Bangumi 同步追番列表...
        </div>
      ) : collectionsQuery.isError ? (
        <GlassCard className="p-6 text-center text-xs text-rose-300">
          同步追番列表失败：
          {collectionsQuery.error instanceof Error
            ? collectionsQuery.error.message
            : '请检查网络或代理设置'}
        </GlassCard>
      ) : (collectionsQuery.data ?? []).length === 0 ? (
        <GlassCard className="p-10 text-center text-xs text-[var(--text-muted)]">
          该分类下暂无追番记录
        </GlassCard>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(185px,1fr))] gap-4">
          {(collectionsQuery.data ?? []).map((item) =>
            renderCard(
              item.subject,
              `已看 ${item.epStatus} / ${item.subject.totalEpisodes || '?'} 话`
            )
          )}
        </div>
      )}

      {/* 番剧详情与多源选集抽屉 */}
      {activeSubjectId !== null && (
        <AnimeDetailDrawer
          subjectId={activeSubjectId}
          onClose={() => setActiveSubjectId(null)}
        />
      )}

      {/* 外部规则订阅与数据源管理弹窗 */}
      {showSubModal && (
        <SubscriptionModal onClose={() => setShowSubModal(false)} />
      )}

      {/* 本地 / WebDAV / Jellyfin 私有媒体源弹窗 */}
      {showMediaModal && (
        <MediaLibraryModal onClose={() => setShowMediaModal(false)} />
      )}
    </div>
  )
}
