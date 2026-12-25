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
import { PageHeader } from '@renderer/components/PageHeader'
import { POSTER_GRID_CLASS, PosterCard } from '@renderer/components/PosterCard'
import { cn } from '@renderer/lib/cn'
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
      <div className="kohaku-modal flex w-full max-w-lg flex-col overflow-hidden">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--glass-border)] px-6 py-5">
          <div>
            <h2 className="text-[length:var(--fs-h2)] leading-snug font-semibold text-[var(--text-primary)]">
              打开本地视频或在线链接
            </h2>
            <p className="mt-1 text-[length:var(--fs-label)] text-[var(--text-muted)]">
              直接用沉浸式播放器观看，支持加载外挂字幕与弹幕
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

        <div className="space-y-5 px-6 py-5">
          {/* 本地视频 */}
          <div className="glass-subtle flex items-center justify-between gap-4 p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--r-md)] bg-[var(--accent-soft)] text-[var(--accent-color)]">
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
              className="accent-btn flex shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-4 py-2 text-[length:var(--fs-label)]"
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
          <form onSubmit={(e) => void handleOpenUrl(e)} className="rounded-[var(--r-md)] bg-[var(--surface-subtle)] space-y-3 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
              <Link2 className="h-4 w-4 text-[var(--accent-color)]" />
              播放在线视频链接或磁力链接
            </div>
            <input
              type="text"
              required
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="粘贴 https:// 视频地址 或 magnet:? 磁力链接"
              className="ui-input w-full px-3.5 py-2 text-sm"
            />
            <input
              type="text"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              placeholder="番剧名称（选填，用于自动匹配弹幕）"
              className="ui-input w-full px-3.5 py-2 text-sm"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={openingUrl || !urlInput.trim()}
                className="accent-btn flex cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-5 py-2 text-[length:var(--fs-label)]"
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
  ): { shortText?: string; detailText?: string; ratio?: number } => {
    const local = summaryBySubjectId.get(subject.id)
    const total = subject.totalEpisodes || 0
    if (!local) {
      return {}
    }
    const watched = local.watchedEpisodeCount
    const latestSort = local.latestEpisodeSort
    let detailText = `本地已看 ${watched} / ${total || '?'} 集`
    let shortText = `已看 ${watched}/${total || '?'}`
    if (watched === 0 && latestSort !== null) {
      detailText = `看到第 ${latestSort} 集 / 共 ${total || '?'} 集`
      shortText = `第 ${latestSort} 集`
    } else if (latestSort !== null && latestSort > watched) {
      detailText = `看到第 ${latestSort} 集 · 已看 ${watched}/${total || '?'}`
      shortText = `已看 ${watched}/${total || '?'}`
    }
    let ratio = total > 0 ? Math.round((watched / total) * 100) : 0
    if (ratio === 0 && local.latestDurationSec > 0 && local.latestPositionSec > 0) {
      const epPct = Math.min(1, local.latestPositionSec / local.latestDurationSec)
      ratio = total > 0 ? Math.max(4, Math.round((epPct / total) * 100)) : Math.round(epPct * 100)
    }
    return { shortText, detailText, ratio }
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
    metaText?: string,
    metaTitle?: string,
    progressRatio?: number
  ) => {
    const displayTitle = subject.nameCn || subject.name
    const blurred = nsfwSafeMode && subject.isNsfw
    const hasBadges = subject.score !== null || blurred

    return (
      <PosterCard
        key={subject.id}
        title={displayTitle}
        subtitle={subject.date ? `${subject.date} 开播` : '开播待定'}
        meta={metaText}
        metaTitle={metaTitle}
        coverUrl={subject.coverUrl}
        masked={blurred}
        progress={progressRatio}
        fallbackIcon={<Tv className="h-8 w-8 text-[var(--text-muted)] opacity-50" />}
        badges={
          hasBadges ? (
            <>
              {subject.score !== null && (
                <span className="flex items-center gap-1 rounded-[var(--r-sm)] bg-black/72 px-2 py-0.5 text-xs font-semibold text-amber-300 shadow-sm backdrop-blur-md">
                  <Star className="h-3 w-3 fill-amber-300" />
                  {subject.score.toFixed(1)}
                </span>
              )}
              {blurred && (
                <span className="rounded-[var(--r-sm)] bg-black/75 px-2 py-0.5 text-xs font-semibold text-white shadow-sm backdrop-blur-md">
                  NSFW
                </span>
              )}
            </>
          ) : undefined
        }
        onClick={() => setActiveSubjectId(subject.id)}
        onPlay={() => setActiveSubjectId(subject.id)}
        playLabel={`查看《${displayTitle}》`}
      />
    )
  }

  const headerSubtitle = submittedSearch
    ? searchQuery.isLoading
      ? '正在搜索 Bangumi 番剧...'
      : `搜索「${submittedSearch}」 · 找到 ${(searchQuery.data ?? []).length} 部相关番剧`
    : canLoadCollections && collectionsQuery.data
      ? `同步 Bangumi 追番收藏 · 当前分类共 ${collectionsQuery.data.length} 部`
      : '同步 Bangumi 追番收藏，本地自动统计集数进度，一键选源畅看或批量下载'

  return (
    <div className="flex w-full flex-col gap-[var(--space-section)] pb-10">
      {/* 统一页面头部与无背景分类筛选栏 */}
      <PageHeader
        title="追番"
        subtitle={headerSubtitle}
        actions={
          <>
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
                  className="ui-input h-9 w-52 pr-8 pl-9 text-[length:var(--fs-label)] sm:w-56"
                />
                {searchInput && (
                  <button
                    type="button"
                    aria-label="清空搜索"
                    onClick={() => {
                      setSearchInput('')
                      setSubmittedSearch('')
                    }}
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-[var(--text-muted)] transition hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="accent-btn h-9 cursor-pointer px-4 text-[length:var(--fs-label)]"
              >
                搜索
              </button>
            </form>

            <button
              type="button"
              onClick={() => setShowQuickOpenModal(true)}
              className="ui-btn-secondary flex h-9 cursor-pointer items-center gap-1.5 px-3 text-[length:var(--fs-label)] font-medium"
            >
              <FileVideo className="h-3.5 w-3.5 text-[var(--accent-color)]" />
              本地视频 / 链接
            </button>

            <button
              type="button"
              onClick={() => setShowMediaModal(true)}
              className="ui-btn-secondary flex h-9 cursor-pointer items-center gap-1.5 px-3 text-[length:var(--fs-label)] font-medium"
            >
              <HardDrive className="h-3.5 w-3.5 text-[var(--success-text)]" />
              媒体库
            </button>

            <button
              type="button"
              onClick={() => setShowSubModal(true)}
              className="ui-btn-secondary flex h-9 cursor-pointer items-center gap-1.5 px-3 text-[length:var(--fs-label)] font-medium"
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
              className="ui-btn-secondary flex h-9 w-9 cursor-pointer items-center justify-center"
              title="刷新列表"
              aria-label="刷新列表"
            >
              <RefreshCw
                className={cn(
                  'h-4 w-4',
                  (collectionsQuery.isFetching || searchQuery.isFetching) && 'animate-spin'
                )}
              />
            </button>
          </>
        }
        toolbar={
          !submittedSearch ? (
            COLLECTION_TABS.map((tab) => {
              const active = collectionType === tab.type
              return (
                <button
                  key={tab.type}
                  type="button"
                  onClick={() => setCollectionType(tab.type)}
                  className={cn(
                    'h-8 cursor-pointer rounded-[var(--r-sm)] px-3 text-[length:var(--fs-label)] font-medium transition-colors',
                    active
                      ? 'accent-pill'
                      : 'text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                  )}
                >
                  {tab.label}
                </button>
              )
            })
          ) : (
            <span className="text-[length:var(--fs-label)] text-[var(--text-secondary)]">
              搜索结果：「<strong className="text-[var(--text-primary)]">{submittedSearch}</strong>」
            </span>
          )
        }
        toolbarEnd={
          submittedSearch ? (
            <button
              type="button"
              onClick={() => {
                setSearchInput('')
                setSubmittedSearch('')
              }}
              className="ui-btn-secondary h-8 cursor-pointer px-3 text-[length:var(--fs-label)] font-medium"
            >
              返回我的追番表
            </button>
          ) : undefined
        }
      />

      {/* 内容主体 */}
      {submittedSearch ? (
        searchQuery.isLoading ? (
          <div className="flex items-center justify-center py-24 text-sm text-[var(--text-muted)]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[var(--accent-color)]" />
            正在搜索番剧...
          </div>
        ) : searchQuery.isError ? (
          <GlassCard className="p-6 text-center text-sm text-[var(--danger-text)]">
            {formatUserError(searchQuery.error, '请检查网络连接或代理设置', '搜索失败')}
          </GlassCard>
        ) : (searchQuery.data ?? []).length === 0 ? (
          <GlassCard className="p-12 text-center text-sm text-[var(--text-muted)]">
            没有找到相关番剧，换个关键词试试吧
          </GlassCard>
        ) : (
          <div className={POSTER_GRID_CLASS}>
            {(searchQuery.data ?? []).map((subj) => {
              const local = buildLocalCardProgress(subj)
              const fallbackMeta = subj.totalEpisodes ? `共 ${subj.totalEpisodes} 集` : undefined
              return renderCard(
                subj,
                local.shortText ?? fallbackMeta,
                local.detailText ?? fallbackMeta,
                local.ratio
              )
            })}
          </div>
        )
      ) : !canLoadCollections ? (
        <GlassCard
          padding="lg"
          className="flex flex-col items-center justify-center gap-4 py-14 text-center"
        >
          <div className="flex h-14 w-14 items-center justify-center rounded-[var(--r-md)] bg-[var(--accent-soft)] text-[var(--accent-color)]">
            <Tv className="h-7 w-7" />
          </div>
          <div>
            <p className="text-base font-bold text-[var(--text-primary)]">
              登录 Bangumi 同步你的追番表
            </p>
            <p className="mt-1.5 max-w-md text-sm leading-relaxed text-[var(--text-muted)]">
              登录后即可自动同步「在看 / 想看 / 看过」收藏列表，观看进度与集数统计自动保存在本机。不登录也可以直接搜索番剧或打开本地视频。
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={bgmLoggingIn}
              onClick={() => void loginBangumi()}
              className="accent-btn flex cursor-pointer items-center gap-2 rounded-[var(--r-sm)] px-5 py-2.5 text-sm"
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
              className="ui-btn-secondary flex cursor-pointer items-center gap-1.5 rounded-[var(--r-sm)] px-4 py-2.5 text-sm"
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
          <p className="text-sm text-[var(--danger-text)]">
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
              className="ui-btn-secondary cursor-pointer rounded-[var(--r-sm)] px-4 py-1.5 text-[length:var(--fs-label)]"
            >
              重试
            </button>
            <button
              type="button"
              disabled={bgmLoggingIn}
              onClick={() => void loginBangumi()}
              className="accent-btn cursor-pointer rounded-[var(--r-sm)] px-4 py-1.5 text-[length:var(--fs-label)]"
            >
              重新登录 Bangumi
            </button>
          </div>
        </GlassCard>
      ) : (collectionsQuery.data ?? []).length === 0 ? (
        <GlassCard className="p-12 text-center text-sm text-[var(--text-muted)]">
          这个分类下还没有番剧记录
        </GlassCard>
      ) : (
        <div className={POSTER_GRID_CLASS}>
          {(collectionsQuery.data ?? []).map((item) => {
            const total = item.subject.totalEpisodes || 0
            const local = buildLocalCardProgress(item.subject)
            const fallbackShort = total > 0 ? `0/${total} 集` : '未观看'
            const fallbackDetail = `本地已看 0 / ${total || '?'} 集`
            return renderCard(
              item.subject,
              local.shortText ?? fallbackShort,
              local.detailText ?? fallbackDetail,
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
