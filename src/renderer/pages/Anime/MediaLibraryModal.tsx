import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  Cloud,
  ExternalLink,
  Film,
  Folder,
  FolderOpen,
  HardDrive,
  Loader2,
  Play,
  Plus,
  Server,
  Trash2,
  X
} from 'lucide-react'
import { ModalOverlay } from '@renderer/components/ModalOverlay'
import { useAppStore } from '@renderer/stores/useAppStore'
import { usePlayerStore } from '@renderer/stores/usePlayerStore'
import { formatUserError } from '@shared/utils/error-message'
import type { MediaBrowseItem, MediaSourceConfig, MediaSourceType } from '@shared/types'

interface Props {
  onClose: () => void
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return ''
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

function sourceTypeLabel(type: MediaSourceType): string {
  if (type === 'local') return '本地文件夹'
  if (type === 'webdav') return 'WebDAV 网盘'
  return 'Jellyfin 媒体库'
}

export function MediaLibraryModal({ onClose }: Props) {
  const queryClient = useQueryClient()
  const pushToast = useAppStore((s) => s.pushToast)
  const openInPlayer = usePlayerStore((s) => s.openInPlayer)

  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null)
  const [currentPath, setCurrentPath] = useState<string | undefined>(undefined)
  const [pathHistory, setPathHistory] = useState<Array<string | undefined>>([])
  const [showAddForm, setShowAddForm] = useState(false)

  // 添加表单状态
  const [sourceType, setSourceType] = useState<MediaSourceType>('local')
  const [name, setName] = useState('')
  const [endpoint, setEndpoint] = useState('')
  const [username, setUsername] = useState('')
  const [credential, setCredential] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const sourcesQuery = useQuery({
    queryKey: ['media', 'sources'],
    queryFn: () => window.api.media.listSources()
  })

  const sources = sourcesQuery.data ?? []
  const activeSource: MediaSourceConfig | null =
    sources.find((s) => s.id === selectedSourceId) ?? sources[0] ?? null

  const browseQuery = useQuery({
    queryKey: ['media', 'browse', activeSource?.id, currentPath ?? ''],
    queryFn: () => window.api.media.browseSource(activeSource!.id, currentPath),
    enabled: Boolean(activeSource)
  })

  const handlePickLocalDir = async () => {
    const dir = await window.api.dialog.pickDirectory({ title: '选择本地番剧文件夹' })
    if (dir) {
      setEndpoint(dir)
      if (!name.trim()) {
        const folderName = dir.split(/[\\/]/).filter(Boolean).pop() || '本地番剧库'
        setName(folderName)
      }
    }
  }

  const handleAddSource = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    try {
      const created = await window.api.media.addSource({
        name,
        type: sourceType,
        endpoint,
        username: username || undefined,
        credential: credential || undefined
      })
      await queryClient.invalidateQueries({ queryKey: ['media', 'sources'] })
      setSelectedSourceId(created.id)
      setCurrentPath(undefined)
      setPathHistory([])
      setShowAddForm(false)
      setName('')
      setEndpoint('')
      setUsername('')
      setCredential('')
      pushToast(`已添加媒体库「${created.name}」`, 'success')
    } catch (err) {
      pushToast(formatUserError(err, '添加媒体库失败，请检查配置'), 'error')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDeleteSource = async (src: MediaSourceConfig) => {
    try {
      await window.api.media.deleteSource(src.id)
      if (selectedSourceId === src.id) {
        setSelectedSourceId(null)
        setCurrentPath(undefined)
        setPathHistory([])
      }
      await queryClient.invalidateQueries({ queryKey: ['media', 'sources'] })
      pushToast(`已移除媒体库「${src.name}」`, 'info')
    } catch (err) {
      pushToast(formatUserError(err, '移除失败，请稍后重试'), 'error')
    }
  }

  const handleEnterFolder = (item: MediaBrowseItem) => {
    setPathHistory((prev) => [...prev, currentPath])
    setCurrentPath(item.pathOrId)
  }

  const handleGoBack = () => {
    if (pathHistory.length > 0) {
      const next = [...pathHistory]
      const prevPath = next.pop()
      setPathHistory(next)
      setCurrentPath(prevPath)
    } else if (
      browseQuery.data?.parentPath !== null &&
      browseQuery.data?.parentPath !== undefined
    ) {
      setCurrentPath(browseQuery.data.parentPath || undefined)
    }
  }

  const handlePlayBuiltIn = (item: MediaBrowseItem) => {
    if (!item.playUrl) return
    const ext = (item.extension || '').toLowerCase()
    if (ext === '.mkv' || ext === '.avi' || ext === '.flv') {
      pushToast('如遇无画面或无声，可在播放器右上角一键切换外部播放器观看', 'info')
    }
    const cleanTitle = item.name.replace(/\.[^.]+$/, '')
    const siblingVideos = (browseQuery.data?.items ?? []).filter(
      (entry) => entry.kind !== 'folder' && Boolean(entry.playUrl)
    )
    const playlist = siblingVideos.map((entry, idx) => {
      const entryTitle = entry.name.replace(/\.[^.]+$/, '')
      return {
        id: entry.id || entry.pathOrId || `${entry.name}-${idx}`,
        title: entryTitle,
        episodeTitle: entry.guessedEpisode ? `第 ${entry.guessedEpisode} 集` : entryTitle,
        url: entry.playUrl,
        localFilePath: entry.localFilePath,
        isHls: (entry.extension || '').toLowerCase() === '.m3u8',
        headers: entry.headers ? { extra: entry.headers } : undefined,
        episodeSort: entry.guessedEpisode ?? undefined
      }
    })
    const activeIndex = siblingVideos.findIndex((entry) => entry.id === item.id)

    openInPlayer({
      title: cleanTitle,
      episodeTitle: item.guessedEpisode ? `第 ${item.guessedEpisode} 集` : undefined,
      url: item.playUrl,
      localFilePath: item.localFilePath,
      isHls: ext === '.m3u8',
      headers: item.headers ? { extra: item.headers } : undefined,
      episodeSort: item.guessedEpisode ?? undefined,
      playlist: playlist.length > 1 ? playlist : undefined,
      activePlaylistIndex: activeIndex >= 0 ? activeIndex : undefined
    })
    onClose()
  }

  const handlePlayMpv = async (item: MediaBrowseItem) => {
    const target = item.localFilePath || item.playUrl
    if (!target) return
    try {
      await window.api.player.launchMpv({
        urlOrPath: target,
        title: item.name.replace(/\.[^.]+$/, ''),
        headers: item.headers ? { extra: item.headers } : undefined
      })
      pushToast(`已用外部播放器打开「${item.name}」`, 'success')
    } catch (err) {
      pushToast(
        formatUserError(err, '启动外部播放器失败，请在设置中检查播放器路径', '启动外部播放器失败'),
        'error'
      )
    }
  }

  const sourceIcon = (type: MediaSourceType) => {
    if (type === 'local') return <HardDrive className="h-4 w-4 text-[var(--success-text)]" />
    if (type === 'webdav') return <Cloud className="h-4 w-4 text-[var(--accent-color)]" />
    return <Server className="h-4 w-4 text-[var(--warning-text)]" />
  }

  return (
    <ModalOverlay onClose={onClose} closeDisabled={submitting}>
      <div className="kohaku-modal flex h-[82vh] w-full max-w-5xl flex-col gap-5 overflow-hidden p-6">
        {/* 顶栏 */}
        <div className="flex items-start justify-between gap-4 border-b border-[var(--glass-border)] pb-4">
          <div>
            <h2 className="text-lg font-bold text-[var(--text-primary)]">
              本地与私有媒体库
            </h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              连接电脑上的番剧文件夹，或连接自己的网盘 (WebDAV) / Jellyfin 媒体库；播放时自动加载同目录剧集并支持弹幕
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="accent-btn flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              {showAddForm ? '收起表单' : '添加媒体库'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="ui-btn-secondary cursor-pointer rounded-xl p-2"
              title="关闭"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 添加表单 */}
        {showAddForm && (
          <form
            onSubmit={(e) => void handleAddSource(e)}
            className="glass-subtle grid grid-cols-1 gap-4 p-4 sm:grid-cols-2"
          >
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              {(
                [
                  { id: 'local', label: '本地文件夹' },
                  { id: 'webdav', label: 'WebDAV 网盘' },
                  { id: 'jellyfin', label: 'Jellyfin 媒体库' }
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSourceType(t.id)}
                  className={`cursor-pointer rounded-xl px-3.5 py-1.5 text-xs font-medium transition ${
                    sourceType === t.id ? 'accent-pill' : 'ui-btn-secondary'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                显示名称
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  sourceType === 'local'
                    ? '例如：D 盘番剧收藏'
                    : sourceType === 'webdav'
                      ? '例如：家庭 NAS 番剧'
                      : '例如：我的 Jellyfin'
                }
                className="ui-input w-full px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                {sourceType === 'local'
                  ? '文件夹位置'
                  : sourceType === 'webdav'
                    ? 'WebDAV 链接地址'
                    : 'Jellyfin 服务器地址'}
              </label>
              <div className="flex gap-2">
                <input
                  required
                  value={endpoint}
                  onChange={(e) => setEndpoint(e.target.value)}
                  placeholder={
                    sourceType === 'local'
                      ? 'D:\\Anime'
                      : sourceType === 'webdav'
                        ? 'https://nas.example.com:5006/anime'
                        : 'http://192.168.1.10:8096'
                  }
                  className="ui-input min-w-0 flex-1 px-3 py-2 text-xs"
                />
                {sourceType === 'local' && (
                  <button
                    type="button"
                    onClick={() => void handlePickLocalDir()}
                    className="ui-btn-secondary flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-xs"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    选择
                  </button>
                )}
              </div>
            </div>

            {sourceType !== 'local' && (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                    {sourceType === 'webdav' ? '账号（可选）' : '用户 ID（可留空自动识别）'}
                  </label>
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={sourceType === 'webdav' ? '例如：admin' : '留空将自动读取首个用户'}
                    className="ui-input w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                    {sourceType === 'webdav' ? '密码（本地加密保存）' : '访问密钥（本地加密保存）'}
                  </label>
                  <input
                    type="password"
                    required={sourceType === 'jellyfin'}
                    value={credential}
                    onChange={(e) => setCredential(e.target.value)}
                    placeholder="将在本机安全加密保存"
                    className="ui-input w-full px-3 py-2 text-xs"
                  />
                </div>
              </>
            )}

            <div className="flex justify-end gap-2 sm:col-span-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="ui-btn-secondary cursor-pointer rounded-xl px-4 py-2 text-xs"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="accent-btn flex cursor-pointer items-center gap-1.5 rounded-xl px-5 py-2 text-xs"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                保存媒体库
              </button>
            </div>
          </form>
        )}

        {/* 主体：左侧媒体库列表 + 右侧文件浏览器 */}
        <div className="flex min-h-0 flex-1 gap-5">
          {/* 左侧媒体库列表 */}
          <div className="flex w-60 shrink-0 flex-col gap-2 overflow-y-auto border-r border-[var(--glass-border)] pr-4">
            {sources.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--glass-border-strong)] px-3 py-10 text-center text-xs text-[var(--text-muted)]">
                还没有添加媒体库，点击右上角「添加媒体库」即可开始
              </div>
            ) : (
              sources.map((src) => {
                const selected = activeSource?.id === src.id
                return (
                  <div
                    key={src.id}
                    onClick={() => {
                      setSelectedSourceId(src.id)
                      setCurrentPath(undefined)
                      setPathHistory([])
                    }}
                    className={`group flex cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs transition ${
                      selected
                        ? 'accent-pill'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {sourceIcon(src.type)}
                      <div className="min-w-0">
                        <div className="truncate font-semibold">{src.name}</div>
                        <div className="mt-0.5 truncate text-[11px] opacity-75">
                          {sourceTypeLabel(src.type)}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        void handleDeleteSource(src)
                      }}
                      className="cursor-pointer rounded-lg p-1 opacity-0 transition group-hover:opacity-100 hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)]"
                      title="移除媒体库"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )
              })
            )}
          </div>

          {/* 右侧文件浏览 */}
          <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-hidden">
            {activeSource ? (
              <>
                <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--glass-border)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-xs">
                  <div className="flex min-w-0 items-center gap-2.5">
                    {(pathHistory.length > 0 || browseQuery.data?.parentPath !== null) && (
                      <button
                        type="button"
                        onClick={handleGoBack}
                        className="ui-btn-secondary flex shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-xs"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        上一级
                      </button>
                    )}
                    <span className="truncate text-xs text-[var(--text-secondary)]">
                      {browseQuery.data?.currentPath ?? activeSource.endpoint}
                    </span>
                  </div>
                  <span className="shrink-0 text-xs text-[var(--text-muted)]">
                    {browseQuery.data ? `共 ${browseQuery.data.items.length} 项` : ''}
                  </span>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto pr-1">
                  {browseQuery.isLoading ? (
                    <div className="flex h-44 items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
                      <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-color)]" />
                      正在读取文件夹内容...
                    </div>
                  ) : browseQuery.error ? (
                    <div className="ui-badge-danger rounded-xl p-4 text-xs">
                      {formatUserError(
                        browseQuery.error,
                        '请检查路径或网络连接',
                        '读取失败'
                      )}
                    </div>
                  ) : (browseQuery.data?.items.length ?? 0) === 0 ? (
                    <div className="flex h-44 items-center justify-center text-xs text-[var(--text-muted)]">
                      当前文件夹下没有子目录或可播放的视频文件
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {browseQuery.data?.items.map((item) =>
                        item.kind === 'folder' ? (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleEnterFolder(item)}
                            className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[var(--glass-border)] bg-[var(--surface-subtle)] px-4 py-3 text-left text-xs transition hover:border-[var(--accent-border)] hover:bg-[var(--surface-hover)]"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <Folder className="h-4 w-4 shrink-0 text-[var(--warning-text)]" />
                              <span className="truncate font-medium text-[var(--text-primary)]">
                                {item.name}
                              </span>
                            </div>
                            <span className="shrink-0 text-xs text-[var(--text-muted)]">
                              打开
                            </span>
                          </button>
                        ) : (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-[var(--glass-border)] bg-[var(--surface-subtle)] px-4 py-3 text-xs transition hover:border-[var(--accent-border)]"
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-3 overflow-hidden">
                              <Film className="h-4 w-4 shrink-0 text-[var(--accent-color)]" />
                              <div className="min-w-0 flex-1">
                                <div
                                  title={item.name}
                                  className="truncate font-medium text-[var(--text-primary)]"
                                >
                                  {item.name}
                                </div>
                                <div className="mt-1 flex min-w-0 items-center gap-2 overflow-hidden whitespace-nowrap text-[11px] text-[var(--text-muted)]">
                                  {item.extension && (
                                    <span className="shrink-0 rounded bg-[var(--surface-chip)] px-1.5 py-0.5 text-[10px]">
                                      {item.extension.replace('.', '').toUpperCase()}
                                    </span>
                                  )}
                                  {item.sizeBytes && (
                                    <span className="shrink-0">{formatBytes(item.sizeBytes)}</span>
                                  )}
                                  {item.guessedEpisode && (
                                    <span className="truncate font-medium text-[var(--accent-color)]">
                                      识别为第 {item.guessedEpisode} 集
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handlePlayBuiltIn(item)}
                                className="accent-btn flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs"
                                title="使用内置播放器观看（支持弹幕与自动连播）"
                              >
                                <Play className="h-3 w-3 shrink-0 fill-current" />
                                播放
                              </button>
                              <button
                                type="button"
                                onClick={() => void handlePlayMpv(item)}
                                className="ui-btn-secondary flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs"
                                title="使用外部播放器（MPV）打开"
                              >
                                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                                外部
                              </button>
                            </div>
                          </div>
                        )
                      )}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-[var(--text-muted)]">
                请先在左侧选择或添加一个本地文件夹、WebDAV 或 Jellyfin 媒体库
              </div>
            )}
          </div>
        </div>
      </div>
    </ModalOverlay>
  )
}
