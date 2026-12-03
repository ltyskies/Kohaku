import { app, net, protocol } from 'electron'
import { randomUUID } from 'crypto'
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'fs'
import { extname, join, normalize, resolve } from 'path'
import { pathToFileURL } from 'url'

export const LOCAL_ASSET_SCHEME = 'local-asset'

export type GameAssetKind = 'covers' | 'backgrounds'

export function getAssetsRootDir(): string {
  const dir = join(app.getPath('userData'), 'assets')
  mkdirSync(dir, { recursive: true })
  return dir
}

export function registerLocalAssetProtocol(): void {
  const assetsRoot = resolve(getAssetsRootDir())

  protocol.handle(LOCAL_ASSET_SCHEME, (request) => {
    try {
      const url = new URL(request.url)
      // local-asset://wallpapers/xxx.png -> host='wallpapers', pathname='/xxx.png'
      const rawRelative = decodeURIComponent(
        [url.host, url.pathname.replace(/^\/+/, '')].filter(Boolean).join('/')
      )
      const normalized = normalize(rawRelative)
      const targetPath = resolve(assetsRoot, normalized)

      // 防止目录穿越，仅允许访问 userData/assets 目录内部文件
      if (!targetPath.startsWith(assetsRoot)) {
        return new Response('Forbidden', { status: 403 })
      }
      if (!existsSync(targetPath)) {
        return new Response('Not Found', { status: 404 })
      }

      return net.fetch(pathToFileURL(targetPath).toString())
    } catch {
      return new Response('Bad Request', { status: 400 })
    }
  })
}

export function importWallpaperFile(sourcePath: string): {
  assetUrl: string
  fileName: string
} {
  return importAssetFile(sourcePath, 'wallpapers')
}

export function importGameAssetFile(
  sourcePath: string,
  kind: GameAssetKind
): { assetUrl: string; fileName: string } {
  return importAssetFile(sourcePath, kind)
}

function importAssetFile(
  sourcePath: string,
  subdir: 'wallpapers' | GameAssetKind
): { assetUrl: string; fileName: string } {
  const targetDir = join(getAssetsRootDir(), subdir)
  mkdirSync(targetDir, { recursive: true })

  const ext = extname(sourcePath).toLowerCase() || '.png'
  const fileName = `${randomUUID()}${ext}`
  const destPath = join(targetDir, fileName)
  copyFileSync(sourcePath, destPath)

  return {
    assetUrl: `${LOCAL_ASSET_SCHEME}://${subdir}/${fileName}`,
    fileName
  }
}

function inferImageExtension(contentType: string | null, remoteUrl: string): string {
  const ct = (contentType || '').toLowerCase()
  if (ct.includes('image/webp')) return '.webp'
  if (ct.includes('image/png')) return '.png'
  if (ct.includes('image/gif')) return '.gif'
  if (ct.includes('image/avif')) return '.avif'
  if (ct.includes('image/jpeg') || ct.includes('image/jpg')) return '.jpg'

  try {
    const pathname = new URL(remoteUrl).pathname
    const ext = extname(pathname).toLowerCase()
    if (['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif'].includes(ext)) {
      return ext === '.jpeg' ? '.jpg' : ext
    }
  } catch {
    // ignore URL parse error
  }
  return '.jpg'
}

export function saveGameAssetBuffer(
  buffer: Buffer,
  contentType: string | null,
  remoteUrl: string,
  kind: GameAssetKind
): { assetUrl: string; fileName: string } {
  const targetDir = join(getAssetsRootDir(), kind)
  mkdirSync(targetDir, { recursive: true })

  const ext = inferImageExtension(contentType, remoteUrl)
  const fileName = `${randomUUID()}${ext}`
  const destPath = join(targetDir, fileName)
  writeFileSync(destPath, buffer)

  return {
    assetUrl: `${LOCAL_ASSET_SCHEME}://${kind}/${fileName}`,
    fileName
  }
}
