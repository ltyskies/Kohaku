import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  FileVideo,
  HardDrive,
  Link2,
  Loader2,
  LogIn,
  Play,
  Radio,
  RefreshCw,
  Search,
  Settings,
  Star,
  Tv,
  X
} from 'lucide-react'
import { GlassCard } from '@renderer/components/GlassCard'
import { ModalOverlay } from '@renderer/components/ModalOverlay'
import { useAppStore } from '@renderer/stores/useAppStore'
import { usePlayerStore } from '@renderer/stores/usePlayerStore'
import { formatUserError } from '@shared/utils/error-message'
import type {
  AnimeSubjectWatchSummary,
  BgmAnimeSubject,
  BgmCollectionType
} from '@shared/types'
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

interface QuickOpenModalProps {
  onClose: () => void
}

function QuickOpenModal({ onClose }: QuickOpenModalProps) {
  const pushToast = useAppStore((s) => s.pushToast)
  const openInPlayer = usePlayerStore((s) => s.openInPlayer)

  const [urlInput, setUrlInput] = useState('')
  const [titleInput, setTitleInput] = useState('')
  const [pickingLocal, setPickingLocal] = useState(false)
  const [openingUrl, setOpeningUrl] = useState(false)

  const handlePickLocalVideo = async () => {
    setPickingLocal(true)
    try {
      const picked = await window.api.player.pickLocalVideo()
      if (!picked) return
      const cleanName = picked.fileName.replace(/\.[^.]+$/, '')
      openInPlayer({
        title: cleanName,
        url: picked.playUrl,
        localFilePath: picked.filePath,
        isHls: picked.fileName.toLowerCase().endsWith('.m3u8')
      })
      onClose()
    } catch (err) {
      pushToast(formatUserError(err, '打开本地视频失败，请重试'), 'error')
    } finally {
      setPickingLocal(false)
    }
  }

  const handleOpenUrl = async (e: React.FormEvent) => {
    e.preventDefault()
    const raw = urlInput.trim()
    if (!raw) return
    setOpeningUrl(true)
    try {
      const isMagnetOrTorrent =
        raw.startsWith('magnet:?') || /\.torrent(\?|$)/i.test(raw)

      if (isMagnetOrTorrent) {
        const res = await window.api.anime.startBtStream({
          magnetOrTorrentUrl: raw,
          title: titleInput.trim() || '在线番剧'
        })
        const videoFiles = res.files.filter((f) => f.isVideo)
        const displayTitle = titleInput.trim() || res.fileName.replace(/\.[^.]+$/, '')
        const playlist = videoFiles.map((f) => ({
          id: `bt-${res.sessionId}-${f.index}`,
          title: displayTitle,
          episodeTitle:
            f.episodeGuess !== null ? `第 ${f.episodeGuess} 集 · ${f.name}` : f.name,
          episodeSort: f.episodeGuess ?? undefined,
          btFileIndex: f.index
        }))
        const activeIdx = videoFiles.findIndex((f) => f.index === res.fileIndex)

        openInPlayer({
          title: displayTitle,
          episodeTitle: res.fileName,
          url: res.streamUrl,
          isHls: false,
          btSessionId: res.sessionId,
          btMagnetUrl: res.magnetUrl ?? (raw.startsWith('magnet:?') ? raw : null),
          btCacheDir: res.cacheDir,
          btFileName: res.fileName,
          playlist: playlist.length > 1 ? playlist : undefined,
          activePlaylistIndex: activeIdx >= 0 ? activeIdx : undefined
        })
      } else {
        const isHls = /\.m3u8(\?|$)/i.test(raw)
        openInPlayer({
          title: titleInput.trim() || '在线视频',
          url: raw,
          isHls
        })
      }
      onClose()
    } catch (err) {
      pushToast(formatUserError(err, '无法打开该视频链接，请检查链接是否有效'), 'error')
    } finally {
      setOpeningUrl(false)
    }
  }

  return (
    <ModalOverlay onClose={onClose} closeDisabled={openingUrl}>
      <div className="kohaku-modal w-full max-w-lg overflow-hidden p-6">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--glass-border)] pb-4">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              打开本地视频或在线链接
            </h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              直接用沉浸式播放器观看，支持加载外挂字幕与弹幕
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ui-btn-secondary cursor-pointer rounded-xl p-1.5"
            title="关闭"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-5">
          {/* 本地视频 */}
          <div className="glass-subtle flex items-center justify-between gap-4 p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-color)]">
                <FileVideo className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-semibold text-[var(--text-primary)]">
                  选择电脑上的视频文件
                </div>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  支持 MP4、MKV、WebM 等常见视频格式
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={pickingLocal}
              onClick={() => void handlePickLocalVideo()}
              className="accent-btn flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
            >
              {pickingLocal ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5 fill-current" />
              )}
              选择文件
            </button>
          </div>

          {/* 在线链接 / 磁力 */}
          <form onSubmit={(e) => void handleOpenUrl(e)} className="glass-subtle space-y-3 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
              <Link2 className="h-4 w-4 text-[var(--accent-color)]" />
              播放在线视频链接或磁力链接
            </div>
            <input
              type="text"
              required
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="粘贴 https:// 视频地址 或 magnet:? 磁力链接"
              className="ui-input w-full px-3.5 py-2 text-xs"
            />
            <input
              type="text"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              placeholder="番剧名称（选填，用于自动匹配弹幕）"
              className="ui-input w-full px-3.5 py-2 text-xs"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={openingUrl || !urlInput.trim()}
                className="accent-btn flex cursor-pointer items-center gap-1.5 rounded-xl px-5 py-2 text-xs"
              >
                {openingUrl ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5 fill-current" />
                )}
                {openingUrl ? '正在打开...' : '立即播放'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalOverlay>
  )
}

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
  const [showQuickOpenModal, setShowQuickOpenModal] = useState(false)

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

  const watchSummariesQuery = useQuery({
    queryKey: ['anime', 'history', 'summaries'],
    queryFn: () => window.api.player.listWatchSummaries()
  })

  const summaryBySubjectId = useMemo(() => {
    const map = new Map<number, AnimeSubjectWatchSummary>()
    for (const s of watchSummariesQuery.data ?? []) {
      map.set(s.bangumiSubjectId, s)
    }
    return map
  }, [watchSummariesQuery.data])

  const buildLocalCardProgress = (
    subject: BgmAnimeSubject
  ): { text?: string; ratio?: number } => {
    const local = summaryBySubjectId.get(subject.id)
    const total = subject.totalEpisodes || 0
    if (!local) {
      return {}
    }
    const watched = local.watchedEpisodeCount
    const latestSort = local.latestEpisodeSort
    let text = `本地已看 ${watched} / ${total || '?'} 集`
    if (watched === 0 && latestSort !== null) {
      text = `看到第 ${latestSort} 集 / 共 ${total || '?'} 集`
    } else if (latestSort !== null && latestSort > watched) {
      text = `看到第 ${latestSort} 集 · 已看 ${watched}/${total || '?'}`
    }
    let ratio = total > 0 ? Math.round((watched / total) * 100) : 0
    if (ratio === 0 && local.latestDurationSec > 0 && local.latestPositionSec > 0) {
      const epPct = Math.min(1, local.latestPositionSec / local.latestDurationSec)
      ratio = total > 0 ? Math.max(4, Math.round((epPct / total) * 100)) : Math.round(epPct * 100)
    }
    return { text, ratio }
  }

  const totalEnabledSources = (subscriptionsQuery.data ?? [])
    .filter((s) => s.enabled)
    .reduce((acc, s) => acc + s.sources.filter((src) => src.enabled).length, 0)

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setSubmittedSearch(searchInput.trim())
  }

  // 选中番剧时切换为宽敞的页内独立详情视图
  if (activeSubjectId !== null) {
    return (
      <AnimeDetailDrawer
        subjectId={activeSubjectId}
        onClose={() => setActiveSubjectId(null)}
      />
    )
  }

  const renderCard = (
    subject: BgmAnimeSubject,
    progressText?: string,
    progressRatio?: number
  ) => {
    const blurred = nsfwSafeMode && subject.isNsfw
    return (
      <GlassCard
        key={subject.id}
        padding="none"
        onClick={() => setActiveSubjectId(subject.id)}
        className="group flex cursor-pointer flex-col overflow-hidden transition duration-200 hover:-translate-y-0.5 hover:border-[var(--accent-border)]"
      >
        <div className="relative aspect-[3/4] w-full overflow-hidden bg-[var(--surface-subtle)]">
          {subject.coverUrl ? (
            <img
              src={subject.coverUrl}
              alt={subject.nameCn || subject.name}
              loading="lazy"
              className={`h-full w-full object-cover transition duration-300 group-hover:scale-105 ${
                blurred ? 'scale-110 blur-xl' : ''
              }`}
            />
          ) : (
            <div className="flex h-full items-center justify-center text-[var(--text-muted)]">
              <Tv className="h-9 w-9 opacity-40" />
            </div>
          )}

          {subject.score !== null && (
            <div className="absolute top-2.5 right-2.5 flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300 backdrop-blur-sm">
              <Star className="h-3 w-3 fill-amber-300" />
              {subject.score.toFixed(1)}
            </div>
          )}

          {progressText && (
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/55 to-transparent px-3 pt-6 pb-2.5">
              <div className="text-[11px] font-medium text-white">{progressText}</div>
              {typeof progressRatio === 'number' && progressRatio > 0 && (
                <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/25">
                  <div
                    className="h-full rounded-full bg-[var(--accent-color)]"
                    style={{ width: `${Math.min(100, progressRatio)}%` }}
                  />
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-1 flex-col justify-between p-3.5">
          <h3 className="line-clamp-2 min-h-[2.4rem] text-xs leading-5 font-semibold text-[var(--text-primary)]">
            {subject.nameCn || subject.name}
          </h3>
          <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
            {subject.date ? `${subject.date} 开播` : '待定'}
          </p>
        </div>
      </GlassCard>
    )
  }

  return (
    <div className="flex w-full flex-col gap-6 pb-10">
      {/* 顶栏 */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">追番</h1>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            同步 Bangumi 追番收藏，本地自动统计集数进度，一键选源畅看或批量下载
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-1.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value)
                  if (!e.target.value.trim()) setSubmittedSearch('')
                }}
                placeholder="搜索番剧名称..."
                className="ui-input w-56 py-2 pr-3 pl-9 text-xs"
              />
            </div>
            <button
              type="submit"
              className="accent-btn cursor-pointer rounded-xl px-4 py-2 text-xs"
            >
              搜索
            </button>
          </form>

          <button
            type="button"
            onClick={() => setShowQuickOpenModal(true)}
            className="ui-btn-secondary flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium"
          >
            <FileVideo className="h-3.5 w-3.5 text-[var(--accent-color)]" />
            本地视频 / 链接
          </button>

          <button
            type="button"
            onClick={() => setShowMediaModal(true)}
            className="ui-btn-secondary flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium"
          >
            <HardDrive className="h-3.5 w-3.5 text-[var(--success-text)]" />
            媒体库
          </button>

          <button
            type="button"
            onClick={() => setShowSubModal(true)}
            className="ui-btn-secondary flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium"
          >
            <Radio className="h-3.5 w-3.5 text-[var(--accent-color)]" />
            自定义片源{totalEnabledSources > 0 ? ` (${totalEnabledSources})` : ''}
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
            className="ui-btn-secondary cursor-pointer rounded-xl p-2"
            title="刷新列表"
          >
            <RefreshCw
              className={`h-4 w-4 ${
                collectionsQuery.isFetching || searchQuery.isFetching
                  ? 'animate-spin'
                  : ''
              }`}
            />
          </button>
        </div>
      </div>

      {/* 分类标签或搜索结果条 */}
      {!submittedSearch ? (
        <div className="flex flex-wrap items-center gap-2">
          {COLLECTION_TABS.map((tab) => {
            const active = collectionType === tab.type
            return (
              <button
                key={tab.type}
                type="button"
                onClick={() => setCollectionType(tab.type)}
                className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-medium transition ${
                  active ? 'accent-btn shadow-xs' : 'ui-btn-secondary'
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>
      ) : (
        <div className="glass-subtle flex items-center justify-between px-4 py-2.5 text-xs">
          <span className="text-[var(--text-secondary)]">
            搜索结果：「<strong className="text-[var(--text-primary)]">{submittedSearch}</strong>」
          </span>
          <button
            type="button"
            onClick={() => {
              setSearchInput('')
              setSubmittedSearch('')
            }}
            className="cursor-pointer font-medium text-[var(--accent-color)] hover:underline"
          >
            返回我的追番表
          </button>
        </div>
      )}

      {/* 内容主体 */}
      {submittedSearch ? (
        searchQuery.isLoading ? (
          <div className="flex items-center justify-center py-24 text-sm text-[var(--text-muted)]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[var(--accent-color)]" />
            正在搜索番剧...
          </div>
        ) : searchQuery.isError ? (
          <GlassCard className="p-6 text-center text-xs text-[var(--danger-text)]">
            {formatUserError(searchQuery.error, '请检查网络连接或代理设置', '搜索失败')}
          </GlassCard>
        ) : (searchQuery.data ?? []).length === 0 ? (
          <GlassCard className="p-12 text-center text-xs text-[var(--text-muted)]">
            没有找到相关番剧，换个关键词试试吧
          </GlassCard>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-5">
            {(searchQuery.data ?? []).map((subj) => {
              const local = buildLocalCardProgress(subj)
              return renderCard(subj, local.text, local.ratio)
            })}
          </div>
        )
      ) : !canLoadCollections ? (
        <GlassCard
          padding="lg"
          className="flex flex-col items-center justify-center gap-4 py-14 text-center"
        >
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-color)]">
            <Tv className="h-7 w-7" />
          </div>
          <div>
            <p className="text-base font-bold text-[var(--text-primary)]">
              登录 Bangumi 同步你的追番表
            </p>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text-muted)]">
              登录后即可自动同步「在看 / 想看 / 看过」收藏列表，观看进度与集数统计自动保存在本机。不登录也可以直接搜索番剧或打开本地视频。
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={bgmLoggingIn}
              onClick={() => void loginBangumi()}
              className="accent-btn flex cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-xs"
            >
              {bgmLoggingIn ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <LogIn className="h-3.5 w-3.5" />
              )}
              {bgmLoggingIn ? '等待登录完成...' : '登录 Bangumi'}
            </button>
            <button
              type="button"
              onClick={() => setActivePage('settings')}
              className="ui-btn-secondary flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs"
            >
              <Settings className="h-3.5 w-3.5" />
              账号设置
            </button>
          </div>
        </GlassCard>
      ) : collectionsQuery.isLoading ? (
        <div className="flex items-center justify-center py-24 text-sm text-[var(--text-muted)]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[var(--accent-color)]" />
          正在同步追番列表...
        </div>
      ) : collectionsQuery.isError ? (
        <GlassCard className="flex flex-col items-center gap-3 p-8 text-center">
          <p className="text-xs text-[var(--danger-text)]">
            {formatUserError(
              collectionsQuery.error,
              '请检查网络连接或重新登录 Bangumi 账号',
              '同步追番列表失败'
            )}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void collectionsQuery.refetch()}
              className="ui-btn-secondary cursor-pointer rounded-xl px-4 py-1.5 text-xs"
            >
              重试
            </button>
            <button
              type="button"
              disabled={bgmLoggingIn}
              onClick={() => void loginBangumi()}
              className="accent-btn cursor-pointer rounded-xl px-4 py-1.5 text-xs"
            >
              重新登录 Bangumi
            </button>
          </div>
        </GlassCard>
      ) : (collectionsQuery.data ?? []).length === 0 ? (
        <GlassCard className="p-12 text-center text-xs text-[var(--text-muted)]">
          这个分类下还没有番剧记录
        </GlassCard>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-5">
          {(collectionsQuery.data ?? []).map((item) => {
            const total = item.subject.totalEpisodes || 0
            const local = buildLocalCardProgress(item.subject)
            return renderCard(
              item.subject,
              local.text ?? `本地已看 0 / ${total || '?'} 集`,
              local.ratio ?? 0
            )
          })}
        </div>
      )}

      {/* 快捷播放本地视频 / 在线链接弹窗 */}
      {showQuickOpenModal && (
        <QuickOpenModal onClose={() => setShowQuickOpenModal(false)} />
      )}

      {/* 自定义在线片源弹窗 */}
      {showSubModal && (
        <SubscriptionModal onClose={() => setShowSubModal(false)} />
      )}

      {/* 本地与私有媒体库弹窗 */}
      {showMediaModal && (
        <MediaLibraryModal onClose={() => setShowMediaModal(false)} />
      )}
    </div>
  )
}
