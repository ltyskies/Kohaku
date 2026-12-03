import { BrowserWindow, session } from 'electron'
import { getSettingsBundle } from '@main/services/settings'
import type { SniffedStreamResult } from '@shared/types'

const SNIFF_TIMEOUT_MS = 15000

const MEDIA_URL_REGEX =
  /\.(m3u8|mp4|webm|flv)(\?|#|$)|\/hls\/|playlist\.m3u8|index\.m3u8/i

const EXCLUDED_URL_REGEX =
  /\.(png|jpe?g|gif|webp|svg|ico|css|woff2?|ttf|js)(\?|#|$)|google-analytics|doubleclick|googlesyndication/i

interface ActiveSniffJob {
  cancel: () => void
}

let activeJob: ActiveSniffJob | null = null

export function cancelActiveSniff(): void {
  if (activeJob) {
    const job = activeJob
    activeJob = null
    job.cancel()
  }
}

export async function sniffVideoStream(
  pageUrl: string,
  options?: { referer?: string; userAgent?: string; timeoutMs?: number }
): Promise<SniffedStreamResult> {
  // 确保同时只有一个隐藏嗅探窗口在运行，防止资源泄漏
  cancelActiveSniff()

  const timeoutMs = options?.timeoutMs ?? SNIFF_TIMEOUT_MS
  const partitionName = `kohaku-sniff-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const ses = session.fromPartition(partitionName, { cache: false })

  // 同步用户代理配置到临时会话
  const { proxy } = getSettingsBundle()
  if (proxy.enabled && proxy.host.trim() && proxy.port > 0) {
    await ses.setProxy({
      proxyRules: `${proxy.protocol}://${proxy.host.trim()}:${proxy.port}`,
      proxyBypassRules: 'localhost,127.0.0.1'
    })
  } else {
    await ses.setProxy({ mode: 'system' })
  }

  return new Promise<SniffedStreamResult>((resolve, reject) => {
    let settled = false
    let timer: ReturnType<typeof setTimeout> | null = null

    const win = new BrowserWindow({
      width: 1280,
      height: 720,
      show: false,
      webPreferences: {
        partition: partitionName,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        autoplayPolicy: 'no-user-gesture-required'
      }
    })

    win.webContents.setAudioMuted(true)

    // 拦截弹窗广告
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

    const cleanup = () => {
      if (timer) {
        clearTimeout(timer)
        timer = null
      }
      try {
        ses.webRequest.onBeforeSendHeaders(null)
        ses.webRequest.onHeadersReceived(null)
      } catch {
        // ignore
      }
      if (!win.isDestroyed()) {
        win.destroy()
      }
      void ses.clearStorageData().catch(() => {})
      if (activeJob?.cancel === cancelFn) {
        activeJob = null
      }
    }

    const finishSuccess = (result: SniffedStreamResult) => {
      if (settled) return
      settled = true
      cleanup()
      resolve(result)
    }

    const finishError = (err: Error) => {
      if (settled) return
      settled = true
      cleanup()
      reject(err)
    }

    const cancelFn = () => {
      finishError(new Error('视频流嗅探已取消'))
    }
    activeJob = { cancel: cancelFn }

    const requestHeadersCache = new Map<string, Record<string, string>>()

    ses.webRequest.onBeforeSendHeaders((details, callback) => {
      const url = details.url
      const reqHeaders = details.requestHeaders ?? {}

      if (
        /^https?:\/\//i.test(url) &&
        !EXCLUDED_URL_REGEX.test(url)
      ) {
        requestHeadersCache.set(url, { ...reqHeaders })

        if (MEDIA_URL_REGEX.test(url)) {
          const referer =
            reqHeaders['Referer'] ||
            reqHeaders['referer'] ||
            options?.referer ||
            pageUrl
          const userAgent =
            reqHeaders['User-Agent'] ||
            reqHeaders['user-agent'] ||
            options?.userAgent
          const cookie = reqHeaders['Cookie'] || reqHeaders['cookie']

          finishSuccess({
            url,
            headers: {
              referer,
              userAgent,
              cookie
            },
            isHls: /\.m3u8(\?|#|$)|mpegurl/i.test(url)
          })
          callback({ cancel: true })
          return
        }
      }

      callback({ requestHeaders: reqHeaders })
    })

    ses.webRequest.onHeadersReceived((details, callback) => {
      const url = details.url
      const resHeaders = details.responseHeaders ?? {}
      const ctKey = Object.keys(resHeaders).find((k) => k.toLowerCase() === 'content-type')
      const contentType = ctKey ? (resHeaders[ctKey]?.[0] ?? '') : ''

      if (
        /^https?:\/\//i.test(url) &&
        !EXCLUDED_URL_REGEX.test(url) &&
        (/application\/(vnd\.apple\.mpegurl|x-mpegurl)/i.test(contentType) ||
          /^video\//i.test(contentType))
      ) {
        const reqHeaders = requestHeadersCache.get(url) ?? {}
        finishSuccess({
          url,
          contentType,
          headers: {
            referer:
              reqHeaders['Referer'] ||
              reqHeaders['referer'] ||
              options?.referer ||
              pageUrl,
            userAgent:
              reqHeaders['User-Agent'] ||
              reqHeaders['user-agent'] ||
              options?.userAgent,
            cookie: reqHeaders['Cookie'] || reqHeaders['cookie']
          },
          isHls:
            /mpegurl/i.test(contentType) || /\.m3u8(\?|#|$)/i.test(url)
        })
      }

      callback({ responseHeaders: resHeaders })
    })

    win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
      // -3 是正常重定向/取消，忽略
      if (errorCode === -3) return
      if (validatedURL === pageUrl) {
        finishError(new Error(`嗅探页面加载失败 (${errorCode}): ${errorDescription}`))
      }
    })

    timer = setTimeout(() => {
      finishError(
        new Error(`嗅探超时（${Math.round(timeoutMs / 1000)}s），未拦截到有效视频流，请尝试切换其他线路或数据源`)
      )
    }, timeoutMs)

    void win
      .loadURL(pageUrl, {
        httpReferrer: options?.referer,
        userAgent: options?.userAgent
      })
      .catch((err) => {
        if (!settled) {
          finishError(
            err instanceof Error ? err : new Error('加载播放页失败')
          )
        }
      })
  })
}
