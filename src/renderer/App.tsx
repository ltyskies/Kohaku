import { useEffect, type CSSProperties } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'framer-motion'
import { Sidebar } from '@renderer/components/Sidebar'
import { TitleBar } from '@renderer/components/TitleBar'
import { ToastHost } from '@renderer/components/ToastHost'
import { DashboardPage } from '@renderer/pages/Dashboard'
import { GalgamePage } from '@renderer/pages/Galgame'
import { AnimePage } from '@renderer/pages/Anime'
import { PlayerPage } from '@renderer/pages/Player'
import { SettingsPage } from '@renderer/pages/Settings'
import { useAppStore } from '@renderer/stores/useAppStore'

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

  useEffect(() => {
    void hydrate()
  }, [hydrate])

  // 全局 NSFW 安全模式快捷键 (Ctrl+Shift+H)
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

  const renderNonPlayerPage = () => {
    switch (activePage) {
      case 'dashboard':
        return <DashboardPage />
      case 'galgame':
        return <GalgamePage />
      case 'anime':
        return <AnimePage />
      case 'settings':
        return <SettingsPage />
      case 'player':
        return null
    }
  }

  return (
    <QueryClientProvider client={queryClient}>
      <div
        className="relative flex h-screen w-screen overflow-hidden"
        style={
          {
            '--sidebar-width': theme.sidebarCollapsed ? '72px' : '228px'
          } as CSSProperties
        }
      >
        {/* 动态壁纸与氛围层 */}
        {theme.bgImage && <div className="kohaku-wallpaper-layer" />}
        <div className="kohaku-ambient-gradient" />
        <div className="kohaku-wallpaper-overlay" />
        {theme.bgVignette && <div className="kohaku-vignette" />}

        {/* 主应用壳 */}
        <Sidebar />

        <div className="relative z-10 flex min-w-0 flex-1 flex-col">
          <TitleBar />

          <main
            className="flex-1 overflow-y-auto px-6 py-6"
            style={{ scrollbarGutter: 'stable' }}
          >
            {!hydrated ? (
              <div className="flex h-full items-center justify-center text-sm text-[var(--text-muted)]">
                正在加载 Kohaku 本地配置...
              </div>
            ) : (
              <>
                {/* 播放器常驻保活：切换其他页面时保持后台播放与当前进度，直到切换新视频、手动关闭视频或退出应用 */}
                <div className={activePage === 'player' ? 'block' : 'hidden'}>
                  <PlayerPage />
                </div>

                {activePage !== 'player' &&
                  (theme.reduceMotion ? (
                    renderNonPlayerPage()
                  ) : (
                    <AnimatePresence mode="wait">
                      <motion.div
                        key={activePage}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.16, ease: 'easeOut' }}
                      >
                        {renderNonPlayerPage()}
                      </motion.div>
                    </AnimatePresence>
                  ))}
              </>
            )}
          </main>
        </div>

        <ToastHost />
      </div>
    </QueryClientProvider>
  )
}
