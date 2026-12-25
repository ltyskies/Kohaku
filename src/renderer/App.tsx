import { useEffect, type CSSProperties } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'framer-motion'
import { DownloadManagerModal } from '@renderer/components/DownloadManagerModal'
import { Sidebar } from '@renderer/components/Sidebar'
import { TitleBar } from '@renderer/components/TitleBar'
import { ToastHost } from '@renderer/components/ToastHost'
import { DashboardPage } from '@renderer/pages/Dashboard'
import { GalgamePage } from '@renderer/pages/Galgame'
import { AnimePage } from '@renderer/pages/Anime'
import { PlayerPage } from '@renderer/pages/Player'
import { SettingsPage } from '@renderer/pages/Settings'
import { useAppStore } from '@renderer/stores/useAppStore'
import { useDownloadStore } from '@renderer/stores/useDownloadStore'
import { usePlayerStore } from '@renderer/stores/usePlayerStore'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1
    }
  }
})

export function App() {
  const hydrated = useAppStore((s) => s.hydrated)
  const hydrate = useAppStore((s) => s.hydrate)
  const activePage = useAppStore((s) => s.activePage)
  const theme = useAppStore((s) => s.theme)
  const toggleNsfwSafeMode = useAppStore((s) => s.toggleNsfwSafeMode)

  const mediaTarget = usePlayerStore((s) => s.mediaTarget)
  const isPlayerOpen = usePlayerStore((s) => s.isOpen)
  const initDownloads = useDownloadStore((s) => s.init)

  useEffect(() => {
    void hydrate()
  }, [hydrate])

  useEffect(() => {
    return initDownloads()
  }, [initDownloads])

  useEffect(() => {
    return window.api.galgame.onEarlyExit((title) => {
      useAppStore.getState().pushToast(`《${title}》启动后很快退出，未记录时长，请检查启动设置`, 'error')
    })
  }, [])

  // 全局隐私模糊模式快捷键 (Ctrl+Shift+H)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'h') {
        event.preventDefault()
        void toggleNsfwSafeMode()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [toggleNsfwSafeMode])

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard':
        return <DashboardPage />
      case 'galgame':
        return <GalgamePage />
      case 'anime':
        return <AnimePage />
      case 'settings':
        return <SettingsPage />
    }
  }

  return (
    <QueryClientProvider client={queryClient}>
      <div
        className="relative flex h-screen w-screen overflow-hidden"
        style={
          {
            '--sidebar-width': theme.sidebarCollapsed ? '72px' : '240px'
          } as CSSProperties
        }
      >
        {/* 动态壁纸与氛围层 */}
        {theme.bgImage && <div className="kohaku-wallpaper-layer" />}
        {theme.bgAmbient && <div className="kohaku-ambient-gradient" />}
        <div className="kohaku-wallpaper-overlay" />
        {theme.bgVignette && <div className="kohaku-vignette" />}

        {/* 主应用壳 */}
        <Sidebar />

        <div className="relative z-10 flex min-w-0 flex-1 flex-col">
          <TitleBar />

          <main
            className="flex-1 overflow-y-auto"
            style={{ padding: 'var(--page-padding)', scrollbarGutter: 'stable' }}
          >
            <div className="mx-auto w-full max-w-[1440px]">
              {!hydrated ? (
                <div className="flex h-[60vh] items-center justify-center text-sm text-[var(--text-muted)]">
                  正在加载本地配置...
                </div>
              ) : theme.reduceMotion ? (
                renderPage()
              ) : (
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activePage}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16, ease: 'easeOut' }}
                  >
                    {renderPage()}
                  </motion.div>
                </AnimatePresence>
              )}
            </div>
          </main>
        </div>

        {/* 沉浸式播放器浮层：点击在线番剧或本地视频后自动全窗口展开，收起小窗时后台保活，关闭时彻底卸载释放 */}
        {mediaTarget && (
          <div
            className={
              isPlayerOpen
                ? 'app-no-drag fixed inset-0 z-50 flex flex-col overflow-hidden bg-[var(--surface-base)]'
                : 'hidden'
            }
          >
            <PlayerPage />
          </div>
        )}

        <DownloadManagerModal />
        <ToastHost />
      </div>
    </QueryClientProvider>
  )
}
