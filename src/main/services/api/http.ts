import { app, session } from 'electron'
import { getSettingsBundle } from '@main/services/settings'

const API_PARTITION = 'kohaku-api'
let lastProxySignature = ''

async function getApiSession(): Promise<Electron.Session> {
  const ses = session.fromPartition(API_PARTITION)
  const { proxy } = getSettingsBundle()
  const signature = proxy.enabled
    ? `${proxy.protocol}://${proxy.host.trim()}:${proxy.port}`
    : 'direct'

  if (signature !== lastProxySignature) {
    if (proxy.enabled && proxy.host.trim() && proxy.port > 0) {
      await ses.setProxy({
        proxyRules: signature,
        proxyBypassRules: 'localhost,127.0.0.1'
      })
    } else {
      await ses.setProxy({ mode: 'system' })
    }
    lastProxySignature = signature
  }

  return ses
}

export function buildKohakuUserAgent(username?: string): string {
  const user = (username || '').trim() || 'kohaku-user'
  const version = app.getVersion() || '0.1.0'
  return `${user}/kohaku/${version} (https://github.com/kohaku-desktop/kohaku)`
}

export interface HttpFetchOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  headers?: Record<string, string>
  body?: string
  timeoutMs?: number
}

export async function fetchText(
  url: string,
  options: HttpFetchOptions = {}
): Promise<string> {
  const ses = await getApiSession()
  const timeoutMs = options.timeoutMs ?? 10000
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const res = await ses.fetch(url, {
      method: options.method ?? 'GET',
      headers: options.headers,
      body: options.body,
      signal: controller.signal
    })

    if (!res.ok) {
      const snippet = await res.text().catch(() => '')
      throw new Error(
        `HTTP ${res.status} ${res.statusText}${snippet ? `: ${snippet.slice(0, 120)}` : ''}`
      )
    }

    return await res.text()
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`请求超时 (${Math.round(timeoutMs / 1000)}s)`)
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchNoContent(
  url: string,
  options: HttpFetchOptions = {}
): Promise<void> {
  const ses = await getApiSession()
  const timeoutMs = options.timeoutMs ?? 10000
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const res = await ses.fetch(url, {
      method: options.method ?? 'POST',
      headers: options.headers,
      body: options.body,
      signal: controller.signal
    })

    if (!res.ok) {
      const snippet = await res.text().catch(() => '')
      throw new Error(
        `HTTP ${res.status} ${res.statusText}${snippet ? `: ${snippet.slice(0, 120)}` : ''}`
      )
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`请求超时 (${Math.round(timeoutMs / 1000)}s)`)
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchJson<T>(
  url: string,
  options: HttpFetchOptions = {}
): Promise<T> {
  const ses = await getApiSession()
  const timeoutMs = options.timeoutMs ?? 10000
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const res = await ses.fetch(url, {
      method: options.method ?? 'GET',
      headers: options.headers,
      body: options.body,
      signal: controller.signal
    })

    if (!res.ok) {
      const snippet = await res.text().catch(() => '')
      throw new Error(`HTTP ${res.status} ${res.statusText}${snippet ? `: ${snippet.slice(0, 120)}` : ''}`)
    }

    return (await res.json()) as T
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`请求超时 (${Math.round(timeoutMs / 1000)}s)`)
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchBuffer(
  url: string,
  options: { headers?: Record<string, string>; timeoutMs?: number } = {}
): Promise<{ buffer: Buffer; contentType: string | null }> {
  const ses = await getApiSession()
  const timeoutMs = options.timeoutMs ?? 15000
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const res = await ses.fetch(url, {
      method: 'GET',
      headers: options.headers,
      signal: controller.signal
    })

    if (!res.ok) {
      throw new Error(`下载资源失败: HTTP ${res.status}`)
    }

    const arrayBuffer = await res.arrayBuffer()
    return {
      buffer: Buffer.from(arrayBuffer),
      contentType: res.headers.get('content-type')
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`下载资源超时 (${Math.round(timeoutMs / 1000)}s)`)
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}
