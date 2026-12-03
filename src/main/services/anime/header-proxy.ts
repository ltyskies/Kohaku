import { session } from 'electron'
import type { StreamHeaders } from '@shared/types'

interface ActiveStreamRule {
  host: string
  headers: StreamHeaders
}

let activeRule: ActiveStreamRule | null = null
let hookRegistered = false

export function initStreamHeaderProxy(): void {
  if (hookRegistered) return
  hookRegistered = true

  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ['http://*/*', 'https://*/*'] },
    (details, callback) => {
      if (!activeRule) {
        callback({ requestHeaders: details.requestHeaders })
        return
      }

      try {
        const reqUrl = new URL(details.url)
        const hostMatches =
          reqUrl.hostname === activeRule.host ||
          reqUrl.hostname.endsWith(`.${activeRule.host}`) ||
          activeRule.host.endsWith(`.${reqUrl.hostname}`)

        if (hostMatches) {
          const nextHeaders = { ...details.requestHeaders }
          if (activeRule.headers.referer) {
            nextHeaders['Referer'] = activeRule.headers.referer
          }
          if (activeRule.headers.userAgent) {
            nextHeaders['User-Agent'] = activeRule.headers.userAgent
          }
          if (activeRule.headers.cookie) {
            nextHeaders['Cookie'] = activeRule.headers.cookie
          }
          if (activeRule.headers.extra) {
            for (const [k, v] of Object.entries(activeRule.headers.extra)) {
              if (k && v) nextHeaders[k] = v
            }
          }
          callback({ requestHeaders: nextHeaders })
          return
        }
      } catch {
        // ignore invalid URL
      }

      callback({ requestHeaders: details.requestHeaders })
    }
  )
}

export function setActiveStreamHeaders(
  streamUrl: string,
  headers: StreamHeaders
): void {
  initStreamHeaderProxy()
  try {
    const parsed = new URL(streamUrl)
    activeRule = {
      host: parsed.hostname,
      headers
    }
  } catch {
    activeRule = null
  }
}

export function clearActiveStreamHeaders(): void {
  activeRule = null
}
