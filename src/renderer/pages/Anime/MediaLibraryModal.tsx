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
import { GlassCard } from '@renderer/components/GlassCard'
import { useAppStore } from '@renderer/stores/useAppStore'
import { usePlayerStore } from '@renderer/stores/usePlayerStore'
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

export function MediaLibraryModal({ onClose }: Props) {
  const queryClient = useQueryClient()
  const pushToast = useAppStore((s) => s.pushToast)
  const setActivePage = useAppStore((s) => s.setActivePage)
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
      pushToast(`已添加媒体源「${created.name}」`, 'success')
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : '添加媒体源失败',
        'error'
      )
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
      pushToast(`已移除媒体源「${src.name}」`, 'info')
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '删除失败', 'error')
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
    } else if (browseQuery.data?.parentPath !== null && browseQuery.data?.parentPath !== undefined) {
      setCurrentPath(browseQuery.data.parentPath || undefined)
    }
  }

  const handlePlayBuiltIn = (item: MediaBrowseItem) => {
    if (!item.playUrl) return
    const ext = (item.extension || '').toLowerCase()
    if (ext === '.mkv' || ext === '.avi' || ext === '.flv') {
      pushToast('MKV/AVI 格式建议点击右侧 MPV 按钮播放以获得完整字幕与音轨支持', 'info')
    }
    const cleanTitle = item.name.replace(/\.[^.]+$/, '')
    openInPlayer({
      title: cleanTitle,
      episodeTitle: item.guessedEpisode ? `第 ${item.guessedEpisode} 集` : undefined,
      url: item.playUrl,
      localFilePath: item.localFilePath,
      isHls: ext === '.m3u8',
      headers: item.headers ? { extra: item.headers } : undefined,
      episodeSort: item.guessedEpisode ?? undefined
    })
    setActivePage('player')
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
      pushToast(`已使用外部 MPV 打开「${item.name}」`, 'success')
    } catch (err) {
      pushToast(
        err instanceof Error ? `启动 MPV 失败：${err.message}` : '启动 MPV 失败',
        'error'
      )
    }
  }

  const sourceIcon = (type: MediaSourceType) => {
    if (type === 'local') return <HardDrive className="h-3.5 w-3.5 text-emerald-400" />
    if (type === 'webdav') return <Cloud className="h-3.5 w-3.5 text-sky-400" />
    return <Server className="h-3.5 w-3.5 text-violet-400" />
  }

  return (
    <div className="fixed inset-y-0 right-0 left-[var(--sidebar-width,228px)] z-50 flex items-center justify-center bg-black/60 p-6 backdrop-blur-sm transition-[left] duration-200">
      <GlassCard
        padding="lg"
        className="flex h-[82vh] w-full max-w-5xl flex-col gap-4 overflow-hidden"
      >
        {/* 顶栏 */}
        <div className="flex items-center justify-between border-b border-[var(--glass-border)] pb-3">
          <div>
            <h2 className="text-base font-semibold">本地 / WebDAV / Jellyfin 私有媒体源</h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              直连本地目录或自建媒体库，支持内置播放器叠加弹弹play 弹幕或一键切外部 MPV（凭证由 safeStorage 加密保存）
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="accent-btn flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              {showAddForm ? '取消添加' : '添加媒体源'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-white/10 hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 添加表单 */}
        {showAddForm && (
          <form
            onSubmit={(e) => void handleAddSource(e)}
            className="glass-subtle grid grid-cols-1 gap-3 p-4 sm:grid-cols-2"
          >
            <div className="sm:col-span-2 flex flex-wrap gap-2">
              {(
                [
                  { id: 'local', label: '本地文件夹' },
                  { id: 'webdav', label: 'WebDAV' },
                  { id: 'jellyfin', label: 'Jellyfin' }
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSourceType(t.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                    sourceType === t.id
                      ? 'accent-pill'
                      : 'border border-[var(--glass-border)] text-[var(--text-secondary)]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-[var(--text-muted)]">
                显示名称
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  sourceType === 'local'
                    ? '例如：D盘番剧收藏'
                    : sourceType === 'webdav'
                      ? '例如：NAS WebDAV'
                      : '例如：家庭 Jellyfin'
                }
                className="w-full rounded-lg border border-[var(--glass-border)] bg-black/20 px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-color)]"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-[var(--text-muted)]">
                {sourceType === 'local'
                  ? '本地文件夹路径'
                  : sourceType === 'webdav'
                    ? 'WebDAV 目录地址'
                    : 'Jellyfin 服务地址'}
              </label>
              <div className="flex gap-1.5">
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
                  className="min-w-0 flex-1 rounded-lg border border-[var(--glass-border)] bg-black/20 px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-color)]"
                />
                {sourceType === 'local' && (
                  <button
                    type="button"
                    onClick={() => void handlePickLocalDir()}
                    className="rounded-lg border border-[var(--glass-border)] px-2.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {sourceType !== 'local' && (
              <>
                <div>
                  <label className="mb-1 block text-[11px] text-[var(--text-muted)]">
                    {sourceType === 'webdav' ? '用户名（可选）' : 'UserId（留空自动获取首个用户）'}
                  </label>
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={sourceType === 'webdav' ? 'admin' : '可选'}
                    className="w-full rounded-lg border border-[var(--glass-border)] bg-black/20 px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-color)]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[var(--text-muted)]">
                    {sourceType === 'webdav' ? '密码（加密保存）' : 'API Key / Token（加密保存）'}
                  </label>
                  <input
                    type="password"
                    required={sourceType === 'jellyfin'}
                    value={credential}
                    onChange={(e) => setCredential(e.target.value)}
                    placeholder="将使用系统 safeStorage 加密保存"
                    className="w-full rounded-lg border border-[var(--glass-border)] bg-black/20 px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-color)]"
                  />
                </div>
              </>
            )}

            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="accent-btn flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs cursor-pointer"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                保存媒体源
              </button>
            </div>
          </form>
        )}

        {/* 主体：左侧媒体源列表 + 右侧文件浏览器 */}
        <div className="flex min-h-0 flex-1 gap-4">
          {/* 左侧 */}
          <div className="flex w-56 shrink-0 flex-col gap-1.5 overflow-y-auto border-r border-[var(--glass-border)] pr-3">
            {sources.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--text-muted)]">
                暂无私有媒体源，点击右上角添加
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
                    className={`group flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs transition cursor-pointer ${
                      selected
                        ? 'accent-pill'
                        : 'hover:bg-white/5 text-[var(--text-secondary)]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {sourceIcon(src.type)}
                      <div className="min-w-0">
                        <div className="truncate font-medium">{src.name}</div>
                        <div className="truncate text-[10px] opacity-65">
                          {src.type.toUpperCase()}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        void handleDeleteSource(src)
                      }}
                      className="opacity-0 transition group-hover:opacity-100 hover:text-rose-400 cursor-pointer"
                      title="移除媒体源"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )
              })
            )}
          </div>

          {/* 右侧文件列表 */}
          <div className="flex min-w-0 flex-1 flex-col gap-2.5 overflow-hidden">
            {activeSource ? (
              <>
                <div className="flex items-center justify-between gap-2 rounded-lg bg-black/15 px-3 py-2 text-xs">
                  <div className="flex min-w-0 items-center gap-2">
                    {(pathHistory.length > 0 || browseQuery.data?.parentPath !== null) && (
                      <button
                        type="button"
                        onClick={handleGoBack}
                        className="flex items-center gap-1 rounded-md border border-[var(--glass-border)] px-2 py-0.5 text-[11px] hover:border-[var(--accent-color)] cursor-pointer"
                      >
                        <ArrowLeft className="h-3 w-3" />
                        上一级
                      </button>
                    )}
                    <span className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                      {browseQuery.data?.currentPath ?? activeSource.endpoint}
                    </span>
                  </div>
                  <span className="shrink-0 text-[11px] text-[var(--text-muted)]">
                    {browseQuery.data ? `${browseQuery.data.items.length} 项` : ''}
                  </span>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto pr-1">
                  {browseQuery.isLoading ? (
                    <div className="flex h-40 items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      正在读取目录...
                    </div>
                  ) : browseQuery.error ? (
                    <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
                      读取失败：
                      {browseQuery.error instanceof Error
                        ? browseQuery.error.message
                        : '未知错误'}
                    </div>
                  ) : (browseQuery.data?.items.length ?? 0) === 0 ? (
                    <div className="flex h-40 items-center justify-center text-xs text-[var(--text-muted)]">
                      当前目录没有子文件夹或视频文件
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {browseQuery.data?.items.map((item) =>
                        item.kind === 'folder' ? (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleEnterFolder(item)}
                            className="glass-subtle flex items-center justify-between gap-3 px-3 py-2 text-left text-xs transition hover:border-[var(--accent-color)]/60 cursor-pointer"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <Folder className="h-4 w-4 shrink-0 text-amber-300" />
                              <span className="truncate font-medium text-[var(--text-primary)]">
                                {item.name}
                              </span>
                            </div>
                            <span className="text-[11px] text-[var(--text-muted)]">打开</span>
                          </button>
                        ) : (
                          <div
                            key={item.id}
                            className="glass-subtle flex items-center justify-between gap-3 px-3 py-2 text-xs"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <Film className="h-4 w-4 shrink-0 text-[var(--accent-color)]" />
                              <div className="min-w-0">
                                <div className="truncate font-medium text-[var(--text-primary)]">
                                  {item.name}
                                </div>
                                <div className="mt-0.5 flex items-center gap-2 text-[10px] text-[var(--text-muted)]">
                                  {item.extension && <span>{item.extension.toUpperCase()}</span>}
                                  {item.sizeBytes && <span>{formatBytes(item.sizeBytes)}</span>}
                                  {item.guessedEpisode && (
                                    <span className="text-[var(--accent-color)]">
                                      识别为第 {item.guessedEpisode} 集
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handlePlayBuiltIn(item)}
                                className="accent-btn flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] cursor-pointer"
                                title="内置播放器播放（可叠加弹幕）"
                              >
                                <Play className="h-3 w-3 fill-current" />
                                内置播放
                              </button>
                              <button
                                type="button"
                                onClick={() => void handlePlayMpv(item)}
                                className="flex items-center gap-1 rounded-md border border-[var(--glass-border)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)] hover:border-[var(--accent-color)] hover:text-[var(--text-primary)] cursor-pointer"
                                title="使用外部 MPV 播放"
                              >
                                <ExternalLink className="h-3 w-3" />
                                MPV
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
                请先在左侧选择或添加一个本地 / WebDAV / Jellyfin 媒体源
              </div>
            )}
          </div>
        </div>
      </GlassCard>
    </div>
  )
}
