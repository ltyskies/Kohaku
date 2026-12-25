import { net, protocol, safeStorage, session } from 'electron'
import * as cheerio from 'cheerio'
import { randomUUID } from 'crypto'
import { eq } from 'drizzle-orm'
import { existsSync, readdirSync, realpathSync, statSync } from 'fs'
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'path'
import { pathToFileURL } from 'url'
import { parseByteRange } from './byte-range'
import { getDb } from '@main/db/client'
import { appSettings } from '@main/db/schema'
import { formatHttpStatusMessage } from '@shared/utils/error-message'
import type {
  AddMediaSourceInput,
  MediaBrowseItem,
  MediaBrowseResult,
  MediaSourceConfig
} from '@shared/types'

export const LOCAL_MEDIA_SCHEME = 'local-media'

const MEDIA_SOURCES_KEY = 'media_sources'
const MEDIA_SECRETS_KEY = 'media_source_secrets'

const VIDEO_EXTENSIONS = new Set([
  '.mp4',
  '.mkv',
  '.webm',
  '.avi',
  '.flv',
  '.mov',
  '.m4v',
  '.ts',
  '.m3u8'
])

function readSettingJson<T>(key: string, fallback: T): T {
  const db = getDb()
  const row = db.select().from(appSettings).where(eq(appSettings.key, key)).get()
  if (!row) return fallback
  try {
    return JSON.parse(row.valueJson) as T
  } catch {
    return fallback
  }
}

function writeSettingJson(key: string, value: unknown): void {
  const db = getDb()
  const valueJson = JSON.stringify(value)
  db.insert(appSettings)
    .values({ key, valueJson })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { valueJson }
    })
    .run()
}

function saveMediaSecret(sourceId: string, plain: string): void {
  const trimmed = plain.trim()
  if (!trimmed) return
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('当前系统加密服务不可用，暂时无法保存账号密码')
  }
  const map = readSettingJson<Record<string, string>>(MEDIA_SECRETS_KEY, {})
  map[sourceId] = safeStorage.encryptString(trimmed).toString('base64')
  writeSettingJson(MEDIA_SECRETS_KEY, map)
}

function getMediaSecret(sourceId: string): string | null {
  const map = readSettingJson<Record<string, string>>(MEDIA_SECRETS_KEY, {})
  const enc = map[sourceId]
  if (!enc) return null
  if (!safeStorage.isEncryptionAvailable()) return null
  try {
    return safeStorage.decryptString(Buffer.from(enc, 'base64'))
  } catch {
    return null
  }
}

function deleteMediaSecret(sourceId: string): void {
  const map = readSettingJson<Record<string, string>>(MEDIA_SECRETS_KEY, {})
  if (sourceId in map) {
    delete map[sourceId]
    writeSettingJson(MEDIA_SECRETS_KEY, map)
  }
}

export function listMediaSources(): MediaSourceConfig[] {
  return readSettingJson<MediaSourceConfig[]>(MEDIA_SOURCES_KEY, [])
}

export function addMediaSource(input: AddMediaSourceInput): MediaSourceConfig {
  const name = input.name.trim()
  const endpoint = input.endpoint.trim().replace(/\/+$/, '')
  if (!name) throw new Error('媒体源名称不能为空')
  if (!endpoint) throw new Error('媒体源路径或地址不能为空')

  if (input.type === 'local') {
    const resolved = resolve(endpoint)
    if (!existsSync(resolved) || !statSync(resolved).isDirectory()) {
      throw new Error('所选本地目录不存在或不是有效文件夹')
    }
  } else {
    if (!/^https?:\/\//i.test(endpoint)) {
      throw new Error('服务器地址需要以 http:// 或 https:// 开头')
    }
  }

  const id = randomUUID()
  const hasCredential = Boolean(input.credential && input.credential.trim().length > 0)
  if (hasCredential && input.credential) {
    saveMediaSecret(id, input.credential)
  }

  const record: MediaSourceConfig = {
    id,
    name,
    type: input.type,
    endpoint: input.type === 'local' ? resolve(endpoint) : endpoint,
    username: input.username?.trim() || undefined,
    hasCredential,
    createdAt: Date.now()
  }

  const list = listMediaSources()
  writeSettingJson(MEDIA_SOURCES_KEY, [record, ...list])
  return record
}

export function deleteMediaSource(sourceId: string): void {
  const list = listMediaSources().filter((s) => s.id !== sourceId)
  writeSettingJson(MEDIA_SOURCES_KEY, list)
  deleteMediaSecret(sourceId)
}

function guessEpisodeNumber(name: string): number | null {
  const patterns = [
    /第\s*(\d{1,3}(?:\.\d)?)\s*[话集話]/i,
    /(?:EP|E|Episode)[\s._-]*(\d{1,3}(?:\.\d)?)/i,
    /[\[\(【\s-](\d{2,3})(?:v\d)?[\]\)】\s._-]/i
  ]
  for (const reg of patterns) {
    const m = name.match(reg)
    if (m && m[1]) {
      const n = Number(m[1])
      if (Number.isFinite(n) && n > 0 && n < 2000) return n
    }
  }
  return null
}

function isPathInsideRoot(targetPath: string, rootPath: string): boolean {
  const rel = relative(rootPath, targetPath)
  return rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel)
}

// 将媒体库 ID 放在主机名中，子清单和分片按相对 URL 解析时仍能定位到授权目录。
function localMediaUrl(source: MediaSourceConfig, filePath: string): string {
  const path = relative(source.endpoint, filePath).split(sep).map(encodeURIComponent).join('/')
  return `${LOCAL_MEDIA_SCHEME}://library-${source.id}/${path}`
}

const HLS_PART_EXTENSIONS = new Set(['.m4s', '.m4a', '.aac', '.vtt'])
const pickedLocalMediaTokens = new Map<string, string>()

export function authorizePickedLocalMedia(filePath: string): string {
  const resolved = resolve(filePath)
  const ext = extname(resolved).toLowerCase()
  if (!VIDEO_EXTENSIONS.has(ext) || !existsSync(resolved)) {
    throw new Error('所选文件不存在或不是受支持的视频格式')
  }
  const token = randomUUID()
  pickedLocalMediaTokens.set(token, resolved)
  return `${LOCAL_MEDIA_SCHEME}://file?token=${encodeURIComponent(token)}`
}

export function registerLocalMediaProtocol(): void {
  protocol.handle(LOCAL_MEDIA_SCHEME, async (request) => {
    try {
      const url = new URL(request.url)
      let targetPath = ''

      if (url.hostname === 'file') {
        const token = url.searchParams.get('token') || ''
        const authorizedPath = pickedLocalMediaTokens.get(token)
        if (!authorizedPath) {
          return new Response('Forbidden', { status: 403 })
        }
        targetPath = authorizedPath
      } else {
        const source = listMediaSources().find(
          (s) => s.type === 'local' && url.hostname === 'library-' + s.id
        )
        if (!source) {
          return new Response('Forbidden', { status: 403 })
        }

        const parts = url.pathname.slice(1).split('/').map(decodeURIComponent)
        if (parts.some((part) => !part || part === '..' || /[\\/:\x00]/.test(part))) {
          return new Response('Forbidden', { status: 403 })
        }
        targetPath = resolve(source.endpoint, ...parts)
        if (!isPathInsideRoot(targetPath, source.endpoint)) {
          return new Response('Forbidden', { status: 403 })
        }
        if (!existsSync(targetPath)) return new Response('Not Found', { status: 404 })
        targetPath = realpathSync.native(targetPath)
        if (!isPathInsideRoot(targetPath, realpathSync.native(source.endpoint))) {
          return new Response('Forbidden', { status: 403 })
        }
      }

      const ext = extname(targetPath).toLowerCase()
      const file = statSync(targetPath, { throwIfNoEntry: false })
      if (!file?.isFile() || (!VIDEO_EXTENSIONS.has(ext) && !HLS_PART_EXTENSIONS.has(ext))) {
        return new Response('Not Found', { status: 404 })
      }

      const rangeHeader = request.headers.get('range')
      const range = rangeHeader ? parseByteRange(rangeHeader, file.size) : null
      if (rangeHeader && !range) {
        return new Response(null, {
          status: 416,
          headers: { 'Content-Range': `bytes */${file.size}` }
        })
      }
      const response = await net.fetch(pathToFileURL(targetPath).toString(), {
        headers: range ? { Range: `bytes=${range.start}-${range.end}` } : {}
      })
      if (!response.ok) return response
      const headers = new Headers(response.headers)
      const rendererUrl = process.env['ELECTRON_RENDERER_URL']
      headers.set('Access-Control-Allow-Origin', rendererUrl ? new URL(rendererUrl).origin : 'file://')
      headers.set('Accept-Ranges', 'bytes')
      // Electron 的 file: 请求已裁剪内容，但仍返回 200，不带 Content-Range。
      if (range) {
        headers.set('Content-Range', `bytes ${range.start}-${range.end}/${file.size}`)
        headers.set('Content-Length', String(range.end - range.start + 1))
      }
      return new Response(response.body, { status: range ? 206 : response.status, headers })
    } catch {
      return new Response('Bad Request', { status: 400 })
    }
  })
}

function browseLocalSource(
  source: MediaSourceConfig,
  subPath?: string
): MediaBrowseResult {
  const root = resolve(source.endpoint)
  const current = subPath ? resolve(subPath) : root
  if (!isPathInsideRoot(current, root)) {
    throw new Error('访问路径超出已授权的本地媒体目录')
  }
  if (!existsSync(current)) {
    throw new Error('目标目录不存在')
  }
  if (!isPathInsideRoot(realpathSync.native(current), realpathSync.native(root))) {
    throw new Error('访问路径超出已授权的本地媒体目录')
  }

  const entries = readdirSync(current, { withFileTypes: true })
  const folders: MediaBrowseItem[] = []
  const videos: MediaBrowseItem[] = []

  for (const entry of entries) {
    const fullPath = join(current, entry.name)
    if (entry.isDirectory()) {
      folders.push({
        id: fullPath,
        name: entry.name,
        kind: 'folder',
        pathOrId: fullPath
      })
    } else if (entry.isFile()) {
      const ext = extname(entry.name).toLowerCase()
      if (!VIDEO_EXTENSIONS.has(ext)) continue
      let sizeBytes: number | undefined
      try {
        sizeBytes = statSync(fullPath).size
      } catch {
        // ignore stat errors
      }
      const playUrl = localMediaUrl(source, fullPath)
      videos.push({
        id: fullPath,
        name: entry.name,
        kind: 'video',
        pathOrId: fullPath,
        sizeBytes,
        extension: ext,
        playUrl,
        localFilePath: fullPath,
        guessedEpisode: guessEpisodeNumber(entry.name)
      })
    }
  }

  folders.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
  videos.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))

  const parentPath = relative(root, current) === '' ? null : dirname(current)

  return {
    sourceId: source.id,
    sourceType: 'local',
    currentPath: current,
    parentPath,
    items: [...folders, ...videos]
  }
}

async function browseWebDavSource(
  source: MediaSourceConfig,
  subPath?: string
): Promise<MediaBrowseResult> {
  const baseUrl = source.endpoint.replace(/\/+$/, '')
  const normalizedSub = (subPath || '').replace(/^\/+/, '').replace(/\/+$/, '')
  const targetUrl = normalizedSub ? `${baseUrl}/${normalizedSub}/` : `${baseUrl}/`

  const headers: Record<string, string> = {
    Depth: '1',
    'Content-Type': 'application/xml; charset=utf-8'
  }
  const secret = getMediaSecret(source.id)
  let authHeader: string | undefined
  if (source.username || secret) {
    const token = Buffer.from(`${source.username || ''}:${secret || ''}`).toString('base64')
    authHeader = `Basic ${token}`
    headers['Authorization'] = authHeader
  }

  const apiSession = session.fromPartition('persist:kohaku-api')
  const resp = await apiSession.fetch(targetUrl, {
    method: 'PROPFIND',
    headers
  })

  if (!resp.ok && resp.status !== 207) {
    if (resp.status === 401 || resp.status === 403) {
      throw new Error('网盘账号或密码不正确，无法连接')
    }
    if (resp.status === 404) {
      throw new Error('网盘目录不存在，请检查填写的地址')
    }
    throw new Error(formatHttpStatusMessage(resp.status))
  }

  const xmlText = await resp.text()
  const $ = cheerio.load(xmlText, { xmlMode: true })

  const targetPathname = new URL(targetUrl).pathname.replace(/\/+$/, '')
  const basePathname = new URL(`${baseUrl}/`).pathname.replace(/\/+$/, '')

  const folders: MediaBrowseItem[] = []
  const videos: MediaBrowseItem[] = []

  $('d\\:response, response, D\\:response').each((_idx, el) => {
    const hrefRaw = $(el).find('d\\:href, href, D\\:href').first().text().trim()
    if (!hrefRaw) return

    let hrefUrl: URL
    try {
      hrefUrl = new URL(hrefRaw, targetUrl)
    } catch {
      return
    }

    const itemPathname = hrefUrl.pathname.replace(/\/+$/, '')
    // 跳过当前目录自身
    if (decodeURIComponent(itemPathname) === decodeURIComponent(targetPathname)) {
      return
    }

    const isCollection =
      $(el).find('d\\:collection, collection, D\\:collection').length > 0 ||
      hrefRaw.endsWith('/')

    const displayName =
      $(el).find('d\\:displayname, displayname, D\\:displayname').first().text().trim() ||
      decodeURIComponent(itemPathname.split('/').filter(Boolean).pop() || '')
    if (!displayName) return

    // 计算相对 basePathname 的子路径
    const decodedItemPath = decodeURIComponent(itemPathname)
    const decodedBasePath = decodeURIComponent(basePathname)
    const relPath = decodedItemPath.startsWith(decodedBasePath)
      ? decodedItemPath.slice(decodedBasePath.length).replace(/^\/+/, '')
      : decodedItemPath.replace(/^\/+/, '')

    if (isCollection) {
      folders.push({
        id: hrefUrl.toString(),
        name: displayName,
        kind: 'folder',
        pathOrId: relPath
      })
    } else {
      const ext = extname(displayName).toLowerCase()
      if (!VIDEO_EXTENSIONS.has(ext)) return
      const sizeText = $(el)
        .find('d\\:getcontentlength, getcontentlength, D\\:getcontentlength')
        .first()
        .text()
        .trim()
      const sizeBytes = sizeText ? Number(sizeText) : undefined

      videos.push({
        id: hrefUrl.toString(),
        name: displayName,
        kind: 'video',
        pathOrId: relPath,
        sizeBytes: Number.isFinite(sizeBytes) ? sizeBytes : undefined,
        extension: ext,
        playUrl: hrefUrl.toString(),
        headers: authHeader ? { Authorization: authHeader } : undefined,
        guessedEpisode: guessEpisodeNumber(displayName)
      })
    }
  })

  folders.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
  videos.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))

  let parentPath: string | null = null
  if (normalizedSub) {
    const parts = normalizedSub.split('/').filter(Boolean)
    parts.pop()
    parentPath = parts.join('/')
  }

  return {
    sourceId: source.id,
    sourceType: 'webdav',
    currentPath: normalizedSub || '/',
    parentPath,
    items: [...folders, ...videos]
  }
}

interface JellyfinUser {
  Id: string
  Name?: string
}

interface JellyfinItem {
  Id: string
  Name: string
  IsFolder?: boolean
  Type?: string
  MediaType?: string
  ParentId?: string
  IndexNumber?: number
  MediaSources?: Array<{ Size?: number; Container?: string }>
}

async function browseJellyfinSource(
  source: MediaSourceConfig,
  parentId?: string
): Promise<MediaBrowseResult> {
  const baseUrl = source.endpoint.replace(/\/+$/, '')
  const apiKey = getMediaSecret(source.id)
  if (!apiKey) {
    throw new Error('请填写 Jellyfin 访问密钥')
  }

  const headers: Record<string, string> = {
    'X-Emby-Token': apiKey,
    Accept: 'application/json'
  }
  const apiSession = session.fromPartition('persist:kohaku-api')

  let userId = source.username?.trim() || ''
  if (!userId) {
    const usersResp = await apiSession.fetch(`${baseUrl}/Users`, { headers })
    if (!usersResp.ok) {
      throw new Error('无法读取 Jellyfin 账号信息，请检查访问密钥或在配置中填写用户编号')
    }
    const users = (await usersResp.json()) as JellyfinUser[]
    if (!Array.isArray(users) || users.length === 0) {
      throw new Error('Jellyfin 未返回任何用户')
    }
    userId = users[0].Id
  }

  const endpoint = parentId
    ? `${baseUrl}/Users/${encodeURIComponent(userId)}/Items?ParentId=${encodeURIComponent(parentId)}&SortBy=SortName&SortOrder=Ascending&Fields=MediaSources`
    : `${baseUrl}/Users/${encodeURIComponent(userId)}/Views`

  const resp = await apiSession.fetch(endpoint, { headers })
  if (!resp.ok) {
    if (resp.status === 401 || resp.status === 403) {
      throw new Error('Jellyfin 访问密钥无效或已过期，请重新填写')
    }
    throw new Error(formatHttpStatusMessage(resp.status))
  }

  const payload = (await resp.json()) as { Items?: JellyfinItem[] }
  const rawItems = Array.isArray(payload.Items) ? payload.Items : []

  const folders: MediaBrowseItem[] = []
  const videos: MediaBrowseItem[] = []

  for (const item of rawItems) {
    const isFolder =
      item.IsFolder === true ||
      item.Type === 'CollectionFolder' ||
      item.Type === 'Series' ||
      item.Type === 'Season' ||
      item.Type === 'Folder'

    if (isFolder) {
      folders.push({
        id: item.Id,
        name: item.Name,
        kind: 'folder',
        pathOrId: item.Id
      })
    } else if (item.MediaType === 'Video' || item.Type === 'Episode' || item.Type === 'Movie') {
      const container = item.MediaSources?.[0]?.Container
      const sizeBytes = item.MediaSources?.[0]?.Size
      const playUrl = `${baseUrl}/Videos/${encodeURIComponent(item.Id)}/stream?static=true&api_key=${encodeURIComponent(apiKey)}`
      videos.push({
        id: item.Id,
        name:
          item.IndexNumber !== undefined
            ? `第 ${item.IndexNumber} 集 - ${item.Name}`
            : item.Name,
        kind: 'video',
        pathOrId: item.Id,
        sizeBytes,
        extension: container ? `.${container.toLowerCase()}` : undefined,
        playUrl,
        headers: { 'X-Emby-Token': apiKey },
        guessedEpisode: item.IndexNumber ?? guessEpisodeNumber(item.Name)
      })
    }
  }

  return {
    sourceId: source.id,
    sourceType: 'jellyfin',
    currentPath: parentId || '根目录',
    parentPath: parentId ? '' : null,
    items: [...folders, ...videos]
  }
}

export async function browseMediaSource(
  sourceId: string,
  pathOrId?: string
): Promise<MediaBrowseResult> {
  const source = listMediaSources().find((s) => s.id === sourceId)
  if (!source) {
    throw new Error('媒体源不存在或已被删除')
  }

  if (source.type === 'local') {
    return browseLocalSource(source, pathOrId)
  }
  if (source.type === 'webdav') {
    return browseWebDavSource(source, pathOrId)
  }
  return browseJellyfinSource(source, pathOrId)
}
